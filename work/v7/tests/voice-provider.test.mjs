import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chmodSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {WebSocketServer} from 'ws'
import {readVoiceConfig} from '../credentials.mjs'
import {createVoiceProvider} from '../voice-provider.mjs'

function setup(t){
  const directory=mkdtempSync(join(tmpdir(),'orbit-config-'))
  const file=join(directory,'voice.json')
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  return {file,load(value){
    writeFileSync(file,JSON.stringify(value),{mode:0o600})
    return readVoiceConfig(file)
  }}
}

test('无配置时关闭外部主持和语音识别，不读取旧配置',t=>{
  const {file}=setup(t)
  writeFileSync(join(file,'..','主持人.json'),'{}')
  const settings=readVoiceConfig(file)
  assert.equal(settings,null)
  const voice=createVoiceProvider(settings,{emit:assert.fail,audio:assert.fail})
  assert(!voice.presenter.configured&&!voice.presenter.active&&!voice.transcribe)
})

test('实时配置不绑定厂商，日志须明确开启，拒绝明文传输及含凭据的地址',t=>{
  const {file,load}=setup(t)
  const profile={adapter:'realtime',url:'wss://chat.invalid/session',authUrl:'https://auth.invalid/ticket',token:'mock-only'}
  const settings=load(profile)
  assert.equal(settings.logSessions,false)
  assert.equal(settings.url,profile.url)
  assert.equal(settings.authUrl,profile.authUrl)
  assert.equal(load({...profile,logSessions:'true'}).logSessions,false)
  assert.equal(load({...profile,logSessions:true}).logSessions,true)
  const voice=createVoiceProvider(settings,{emit:assert.fail,audio:assert.fail})
  assert(voice.presenter.configured&&!voice.presenter.active&&voice.transcribe)
  for(const changes of [
    {token:''},{token:'bad token'},{adapter:'unknown'},{authUrl:'http://auth.invalid'},
    {url:'ws://chat.invalid'},{url:'wss://user:mock-only@chat.invalid'},
    {url:'wss://chat.invalid?token=mock-only'},{url:'wss://chat.invalid/#test'},
    {url:'ws://127.0.0.1'},{adapter:'websocket',url:'ws://chat.invalid'}
  ]) assert.throws(()=>load({...profile,...changes}),{message:'语音配置不可用，请检查配置文件及访问权限。'})
  const link=file+'.link'
  symlinkSync(file,link)
  assert.throws(()=>readVoiceConfig(link),/配置不可用/)
  chmodSync(file,0o644)
  assert.throws(()=>readVoiceConfig(file),/配置不可用/)
})

test('本机 WebSocket 适配器手动连接，凭据只在握手中传递，支持对局、音频和字幕',{timeout:5000},async t=>{
  const {load}=setup(t)
  const server=new WebSocketServer({host:'127.0.0.1',port:0})
  t.after(()=>{for(const client of server.clients) client.terminate();server.close()})
  await once(server,'listening')
  const settings=load({adapter:'websocket',url:'ws://127.0.0.1:'+server.address().port,token:'mock-only'})
  const online=Promise.withResolvers(),audio=Promise.withResolvers(),subtitle=Promise.withResolvers()
  const voice=createVoiceProvider(settings,{audio:audio.resolve,emit(message){
    if(message.state==='online') online.resolve()
    if(message.type==='subtitle') subtitle.resolve(message.text)
  }})
  const {presenter}=voice
  t.after(()=>presenter.stop())
  assert(presenter.configured&&!presenter.active&&!voice.transcribe)
  const connected=once(server,'connection')
  presenter.start()
  const [socket,request]=await connected
  await online.promise
  assert.equal(request.headers.authorization,'Bearer mock-only')
  assert.equal(request.url,'/')
  const board=once(socket,'message')
  presenter.event({age:25})
  assert.deepEqual(JSON.parse((await board)[0]),{type:'game',data:{age:25}})
  const frame=Buffer.alloc(1280,1),pcm=frame.toString('base64')
  const packet=once(socket,'message')
  presenter.input(1,frame)
  assert.deepEqual(JSON.parse((await packet)[0]),{type:'audio',seat:1,pcm})
  socket.send(JSON.stringify({type:'audio',pcm}))
  socket.send(JSON.stringify({type:'subtitle',text:'模拟字幕'}))
  assert.deepEqual(await audio.promise,frame)
  assert.equal(await subtitle.promise,'模拟字幕')
})
