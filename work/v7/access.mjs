import {randomBytes} from 'node:crypto'
import {constants} from 'node:fs'
import {link,lstat,mkdir,open,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {connectionCode} from './session-log.mjs'

const friends=new WeakMap()
const maxConfigBytes=4096,secretBytes=32,encodedLength=43
const friendErrors={
  403:'朋友授权无效、已过期、已撤销或已绑定其他设备，请联系授权人。',
  429:'已达到授权额度或请求频率上限。',
  503:'授权中心尚未就绪，请稍后重试。',
  502:'语音服务暂时不可用，请稍后重试。'
}

function valid(value){
  return typeof value==='string'&&value.length===encodedLength&&
    Buffer.from(value,'base64url').toString('base64url')===value
}

async function read(file,device=false){
  let handle
  try{handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)}
  catch(error){
    if(error.code==='ENOENT') return null
    throw error
  }
  try{
    const info=await handle.stat()
    if(!info.isFile()||info.size>maxConfigBytes) throw Error('授权文件无效')
    if(device&&(info.uid!==process.getuid()||(info.mode&0o077)||info.size!==encodedLength))
      throw Error('设备文件无效')
    return await handle.readFile('utf8')
  }finally{await handle.close()}
}

async function deviceSecret(folder){
  await mkdir(folder,{mode:0o700,recursive:true})
  const info=await lstat(folder)
  if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o022)) throw Error('设备目录不安全')
  const file=join(folder,'friend-device')
  let value=await read(file,true)
  if(value===null){
    const temp=join(folder,'.friend-device-'+randomBytes(16).toString('hex'))
    const handle=await open(temp,'wx',0o600)
    try{
      try{
        await handle.writeFile(randomBytes(secretBytes).toString('base64url'))
        await handle.sync()
      }finally{await handle.close()}
      try{await link(temp,file)}
      catch(error){if(error.code!=='EEXIST') throw error}
    }finally{await unlink(temp)}
    value=await read(file,true)
  }
  if(!valid(value)) throw Error('设备标识无效')
  return value
}

export async function friendAccess({file,folder}){
  if(!file) return null
  let origin,ticket
  try{
    const source=await read(file)
    if(source===null) return null
    const config=JSON.parse(source)
    origin=config.origin
    ticket=config.ticket
    const url=new URL(origin)
    if(url.protocol!=='https:'||url.origin!==origin||!valid(ticket)) throw Error()
  }catch{throw Error('朋友版授权配置无效，请联系授权人。')}
  let device
  try{device=await deviceSecret(folder)}
  catch{throw Error('无法安全读取或保存本机设备标识，请检查文件和目录权限。')}
  const access=Object.freeze(Object.create(null))
  friends.set(access,{origin,ticket,device})
  return access
}

export function configuredToken(token,purpose){
  if(friends.has(token)) return true
  if(typeof token!=='string') return false
  return /^[!-~]{1,4096}$/.test(token)
}

export function voiceConnectionError(error,service='语音服务'){
  const status=error?.status??Number(/^Unexpected server response: (\d{3})$/.exec(error?.message)?.[1])
  const code=error?.cause?.code||error?.code
  if(Number.isInteger(status)&&status>=400&&status<600){
    const reason={
      401:'授权未通过，请房主检查配置',
      402:'请房主检查服务余额或额度',
      403:'没有访问权限，请房主检查服务授权',
      408:'请求超时，请重试',
      429:'请求受限，请稍后重试或检查额度'
    }[status]||(status>=500?'暂时不可用，请稍后重试':'请求未通过，请房主检查配置')
    return service+reason+'（HTTP '+status+'）'
  }
  if(['ENOTFOUND','EAI_AGAIN'].includes(code)) return service+'域名解析失败，请检查网络'
  if(['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(code)||error?.message==='Opening handshake has timed out')
    return service+'连接超时，请重试'
  if(typeof code==='string'&&/^(?:ERR_TLS_|ERR_SSL_|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE)/.test(code))
    return service+'安全连接验证失败，请检查系统时间和网络'
  if(['ECONNRESET','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH'].includes(code)) return service+'连接中断，请检查网络后重试'
  return '无法连接'+service+'，请检查网络后重试'
}

export async function clientSecret(token,purpose,request,signal,log,provider){
  const friend=friends.get(token),asr=purpose==='asr'
  const url=friend?friend.origin+'/v1/session':provider.authUrl
  const body=friend?{device:friend.device,purpose}:provider.serviceCode?{service_code:provider.serviceCode}:{}
  let response
  try{
    response=await request(url,{method:'POST',redirect:'error',signal,
      headers:{Authorization:'Bearer '+(friend?friend.ticket:token),'Content-Type':'application/json'},
      body:JSON.stringify(body)})
  }catch(error){
    if(signal.aborted) return {}
    log?.error(connectionCode(error))
    return {error:friend?'无法连接授权中心，请检查网络或联系授权人。':voiceConnectionError(error,asr?'语音识别服务':'语音服务')}
  }
  if(signal.aborted) return {}
  if(!response.ok){
    if(log){
      log.error(connectionCode({status:response.status}))
      if(!friend){
        try{
          const code=(await response.json())?.error?.code
          if(code!==token) log.error(code)
        }catch{}
      }
    }
    if(friend) return {error:friendErrors[response.status]||'授权中心未能签发连接凭证。'}
    return {error:voiceConnectionError({status:response.status},asr?'语音识别服务':'语音服务')}
  }
  let secret
  try{
    const data=await response.json()
    secret=data?.client_secret?.value
    const platform=data?.session_id??data?.id
    if(platform!==token&&platform!==secret&&platform!==friend?.ticket&&platform!==friend?.device) log?.platform(platform)
  }catch{}
  if(typeof secret!=='string'||!secret||friend&&(secret.length>8192||secret===friend.ticket||secret===friend.device)){
    log?.error('INVALID_CREDENTIAL_RESPONSE')
    return {error:friend?'授权中心未返回有效的连接凭证。':asr?'语音识别未获得连接凭证。':'没有收到连接凭证'}
  }
  return {secret}
}
