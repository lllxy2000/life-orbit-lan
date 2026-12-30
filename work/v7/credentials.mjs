import {closeSync,constants,fstatSync,openSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const defaultConfig=join(homedir(),'Library','Application Support','LifeOrbit','voice.json')
const maxConfigBytes=16384
function endpoint(value,protocol,local=false){
  if(typeof value!=='string'||/[?#\\\s]/.test(value)) throw Error()
  const url=new URL(value)
  if(url.username||url.password||!url.hostname) throw Error()
  if(url.protocol!==protocol&&!(local&&url.protocol==='ws:'&&url.hostname==='127.0.0.1')) throw Error()
  return url.href
}
function field(value){
  if(value===undefined) return ''
  if(typeof value!=='string'||!/^[^\x00-\x1f\x7f]{1,128}$/.test(value)) throw Error()
  return value
}
export function readVoiceConfig(file=process.env.ORBIT_VOICE_CONFIG||defaultConfig){
  let descriptor
  try{
    descriptor=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    const info=fstatSync(descriptor)
    if(!info.isFile()||info.size>maxConfigBytes||info.nlink!==1||
      (process.getuid&&(info.uid!==process.getuid()||(info.mode&0o077)))) throw Error()
    const data=JSON.parse(readFileSync(descriptor,'utf8'))
    const {adapter,token=''}=data
    if(typeof token!=='string'||!/^[!-~]{0,4096}$/.test(token)) throw Error()
    const url=endpoint(data.url,'wss:',adapter==='websocket')
    if(adapter==='websocket') return {adapter,url,token}
    if(adapter!=='realtime'||(!token&&!process.env.ORBIT_FRIEND_ACCESS)) throw Error()
    const authUrl=process.env.ORBIT_FRIEND_ACCESS?'':endpoint(data.authUrl,'https:')
    return {adapter,url,authUrl,token,serviceCode:field(data.serviceCode),voice:field(data.voice),logSessions:data.logSessions===true}
  }catch(error){
    if(descriptor===undefined&&error.code==='ENOENT') return null
    throw Error('语音配置不可用，请检查配置文件及访问权限。')
  }finally{if(descriptor!==undefined) closeSync(descriptor)}
}
