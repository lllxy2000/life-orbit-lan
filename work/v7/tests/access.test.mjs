import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {chmod,mkdir,mkdtemp,readFile,readdir,rm,stat,symlink,unlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {friendAccess} from '../access.mjs'
import {createTranscription} from '../asr.mjs'
import {createRealtimePresenter} from '../realtime.mjs'

const mockProvider={url:'wss://voice.invalid/v1/realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',serviceCode:'mock-model',voice:'mock'}
const origin='https://local.invalid:8443',ticket=Buffer.alloc(32,253).toString('base64url')
const secret='一次性连接凭证/?#&'
const reply=async()=>({ok:true,json:async()=>({client_secret:{value:secret},url:'wss://invalid.invalid'})})

async function setup(t){
  const root=await mkdtemp(join(tmpdir(),'orbit-access-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const file=join(root,'access.json'),folder=join(root,'local')
  const configure=(extra={})=>writeFile(file,JSON.stringify({origin,ticket,...extra}))
  const load=()=>friendAccess({file,folder})
  return {file,folder,configure,load,device:join(folder,'friend-device')}
}

function session(t,token,purpose,respond=reply){
  const requests=[],connections=[],errors=[]
  const transport={
    request(url,options){requests.push({url,...options});return respond()},
    connect(url,options){
      connections.push({url,...options})
      const socket=new EventEmitter()
      socket.readyState=1
      socket.close=()=>{socket.readyState=3;socket.emit('close',1000)}
      return socket
    }
  }
  const provider=purpose==='asr'?createTranscription({provider:mockProvider,
    token,ready:assert.fail,result:assert.fail,error:message=>errors.push(message)
  },transport):createRealtimePresenter({provider:mockProvider,
    token,audio:assert.fail,emit:message=>{if(message.state==='error') errors.push(message.reason)}
  },transport)
  const close=()=>purpose==='asr'?provider.close():provider.stop()
  t.after(close)
  return {start:()=>provider.start(),close,requests,connections,errors}
}

test('缺少内置配置不生成任何凭证，非 HTTPS 源、路径、账号和非规范票据均拒绝',async t=>{
  const {file,folder,configure,load}=await setup(t)
  assert.equal(await load(),null)
  for(const invalid of ['http://local.invalid','https://local.invalid/','https://example:password@local.invalid',
    origin+'/path',origin+'?key=1',origin+'#test',origin+'\\path','无效地址',null]){
    await configure({origin:invalid})
    await assert.rejects(load,/配置无效/)
  }
  for(const invalid of [null,{},'a',ticket+'=',ticket.slice(0,-1)+'!',ticket.slice(0,-1)+'B']){
    await configure({ticket:invalid})
    await assert.rejects(load,/配置无效/)
  }
  await writeFile(file,'{')
  await assert.rejects(load,/配置无效/)
  await assert.rejects(stat(folder),{code:'ENOENT'})
})

test('并发首次启动原子生成唯一设备标识，下一次启动仍复用，权限仅限本人',async t=>{
  const {folder,device,configure,load}=await setup(t)
  await configure()
  const tokens=await Promise.all(Array.from({length:8},load))
  tokens.push(await load())
  const stored=await readFile(device,'utf8')
  assert.match(stored,/^[A-Za-z0-9_-]{43}$/)
  assert.equal(Buffer.from(stored,'base64url').length,32)
  assert.equal((await stat(folder)).mode&0o777,0o700)
  assert.equal((await stat(device)).mode&0o777,0o600)
  assert.deepEqual(await readdir(folder),['friend-device'])
  for(const token of tokens){
    assert.equal(typeof token,'object')
    assert.equal(JSON.stringify(token),'{}')
    const attempt=session(t,token,'asr')
    await attempt.start()
    assert.equal(JSON.parse(attempt.requests[0].body).device,stored)
    attempt.close()
  }
})

test('已有设备文件损坏、可被他人读取或指向其他文件时拒绝使用，也不覆盖',async t=>{
  const {folder,file,device,configure,load}=await setup(t)
  await configure()
  await mkdir(folder,{mode:0o700})
  await writeFile(device,ticket,{mode:0o600})
  await chmod(device,0o644)
  await assert.rejects(load,/设备标识/)
  assert.equal(await readFile(device,'utf8'),ticket)
  await chmod(device,0o600)
  await writeFile(device,'!'.repeat(43))
  await assert.rejects(load,/设备标识/)
  await unlink(device)
  await symlink(file,device)
  await assert.rejects(load,/设备标识/)
  await unlink(device)
  await chmod(folder,0o777)
  await assert.rejects(load,/设备标识/)
})

test('朋友版同一标识按用途分别换取临时凭证，仅直连固定官方地址，不接受授权端改址',async t=>{
  const {device,configure,load}=await setup(t)
  await configure()
  const token=await load()
  for(const purpose of ['presenter','asr']){
    const attempt=session(t,token,purpose)
    await attempt.start()
    assert.deepEqual(attempt.errors,[])
    assert.equal(attempt.requests.length,1)
    const [request]=attempt.requests
    assert.equal(request.url,origin+'/v1/session')
    assert.equal(request.method,'POST')
    assert.equal(request.redirect,'error')
    assert.deepEqual(request.headers,{Authorization:'Bearer '+ticket,'Content-Type':'application/json'})
    assert.deepEqual(JSON.parse(request.body),{device:await readFile(device,'utf8'),purpose})
    assert.equal(attempt.connections.length,1)
    const [connection]=attempt.connections
    assert.equal(connection.url,'wss://voice.invalid/v1/realtime?token='+encodeURIComponent(secret))
    assert.equal(connection.followRedirects,false)
    attempt.close()
    assert(request.signal.aborted)
  }
})

test('处理授权失效、额度、服务异常和网络错误；提示不包含票据、设备标识与内部详情',async t=>{
  const {device,configure,load}=await setup(t)
  await configure()
  const token=await load(),stored=await readFile(device,'utf8')
  const detail='内部信息'+ticket+stored
  const failures=[
    [async()=>{throw Error(detail)},/网络/],
    [async()=>({ok:true,json:async()=>{throw Error(detail)}}),/有效的连接凭证/],
    [async()=>({ok:true,json:async()=>({client_secret:{value:ticket}})}),/有效的连接凭证/],
    ...[[403,/授权无效/],[429,/额度/],[503,/授权中心尚未就绪/],[502,/语音服务暂时不可用/]].map(
      ([status,pattern])=>[async()=>({ok:false,status,json:async()=>({message:detail})}),pattern])
  ]
  for(const purpose of ['presenter','asr']){
    for(const [respond,pattern] of failures){
      const attempt=session(t,token,purpose,respond)
      await attempt.start()
      assert.equal(attempt.connections.length,0)
      assert.equal(attempt.errors.length,1)
      assert.match(attempt.errors[0],pattern)
      for(const sensitive of [ticket,stored,'内部信息']) assert(!attempt.errors[0].includes(sensitive))
    }
  }
})

test('请求在途时取消不会触发后续连接，伪造对象不会发起请求',async t=>{
  const {configure,load}=await setup(t)
  await configure()
  const token=await load()
  for(const purpose of ['presenter','asr']){
    const pending=Promise.withResolvers()
    const attempt=session(t,token,purpose,()=>pending.promise)
    const started=attempt.start()
    attempt.close()
    assert(attempt.requests[0].signal.aborted)
    pending.resolve(await reply())
    await started
    assert.deepEqual(attempt.connections,[])
    assert.deepEqual(attempt.errors,[])
    const forged=session(t,{origin,ticket},purpose)
    await forged.start()
    assert.deepEqual(forged.requests,[])
  }
})

test('原版主持人及语音识别仍通过官方接口换取一次性连接凭证',async t=>{
  const token='test-'+'A'.repeat(32)
  for(const purpose of ['presenter','asr']){
    const attempt=session(t,token,purpose)
    await attempt.start()
    const [request]=attempt.requests
    assert.equal(request.url,'https://voice.invalid/v1/realtime/client_secrets')
    assert.equal(request.headers.Authorization,'Bearer '+token)
    assert.deepEqual(JSON.parse(request.body),{service_code:'mock-model'})
    assert.equal(attempt.connections.length,1)
  }
})

test('原版语音和识别区分授权、限流、服务故障及网络失败，不显示原始错误或网址',async t=>{
  const token='test-'+'A'.repeat(32)
  const details='内部信息 https://local.invalid/?secret='+token
  const failures=[
    ...[[401,/授权未通过/],[403,/权限/],[429,/受限/],[503,/暂时不可用/]].map(([status,reason])=>
      [async()=>({ok:false,status,json:async()=>({error:details})}),reason,status]),
    ...[['EAI_AGAIN',/域名解析/],['ETIMEDOUT',/超时/],['CERT_HAS_EXPIRED',/安全连接/],['ECONNRESET',/中断/]].map(([code,reason])=>
      [async()=>{throw new Error(details,{cause:{code}})},reason]),
    [async()=>({ok:false,status:details}),/无法连接/]
  ]
  for(const purpose of ['presenter','asr']){
    for(const [respond,reason,status] of failures){
      const attempt=session(t,token,purpose,respond)
      await attempt.start()
      assert.equal(attempt.connections.length,0)
      assert.equal(attempt.requests.length,1)
      assert.equal(attempt.errors.length,1)
      assert.match(attempt.errors[0],reason)
      if(status) assert(attempt.errors[0].includes('HTTP '+status))
      assert.doesNotMatch(attempt.errors[0],/test-[A-Z]{32}|内部信息|local.invalid/)
    }
  }
})
