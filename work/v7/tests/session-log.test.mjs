import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {chmodSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSessionLog} from '../session-log.mjs'
import {createRealtimePresenter} from '../realtime.mjs'
import {createTranscription} from '../asr.mjs'

const mockProvider={url:'wss://voice.invalid/v1/realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',serviceCode:'mock-model',voice:'mock'}
const token='test-'+'A'.repeat(32),temporary='test-credential-123'
const success=async()=>({ok:true,json:async()=>({id:'sess_platform_01',client_secret:{value:temporary}})})
function setup(t){
  const home=mkdtempSync(join(tmpdir(),'orbit-voice-logs-'))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const folder=join(home,'Logs'),file=join(folder,'小星会话-2026-12-25.csv')
  let now=new Date(2026,11,25,23,59,59,500),warnings=0
  const beginSession=createSessionLog({folder,now:()=>now,onError(){warnings++}})
  const advance=ms=>{now=new Date(now.getTime()+ms)}
  const rows=(path=file)=>readFileSync(path,'utf8').trimEnd().split(/\r?\n/).slice(1).map(line=>line.split(','))
  return {home,folder,file,beginSession,advance,rows,warnings:()=>warnings}
}

test('同时建立的会话可逆序结束，跨日仍归开始当天，重启保留原表且不重复写入',t=>{
  const {folder,file,beginSession,advance,rows}=setup(t)
  const first=beginSession(),second=beginSession()
  second.platform('sess_second')
  first.platform('sess_first')
  second.model('model-second')
  second.finish()
  second.finish('DUPLICATE')
  second.model('model-late')
  assert.deepEqual(rows().map(row=>row.slice(2)),[['sess_first','',''],['sess_second','model-second','']])
  assert.equal(rows()[0][1],'')
  assert.equal(statSync(folder).mode&0o777,0o700)
  assert.equal(statSync(file).mode&0o777,0o600)
  const again=createSessionLog({folder,now:()=>new Date(2026,11,25,23,59,59,700)})()
  again.platform('sess_restart')
  again.finish()
  advance(900)
  const next=beginSession()
  next.finish('CONNECT_TIMEOUT')
  first.model('model-first')
  first.finish('WS_1011')
  assert.equal(rows().length,3)
  assert.match(rows()[0][1],/^2026-12-26T/)
  assert.deepEqual(rows()[0].slice(2),['sess_first','model-first','WS_1011'])
  assert.equal(rows()[2][2],'sess_restart')
  assert.equal(rows(join(folder,'小星会话-2026-12-26.csv'))[0][4],'CONNECT_TIMEOUT')
  assert.equal(readdirSync(folder).length,2)
})

test('拒绝符号链接、非私有文件和格式不明的日志，写入失败不影响连接',t=>{
  const {home,folder,file,beginSession,warnings}=setup(t)
  mkdirSync(folder,{mode:0o700})
  const original=join(home,'private.txt')
  writeFileSync(original,'untouched')
  symlinkSync(original,file)
  const first=beginSession()
  first.model('model-safe')
  first.finish()
  assert.equal(readFileSync(original,'utf8'),'untouched')
  assert.equal(warnings(),1)
  rmSync(file)
  writeFileSync(file,'unrelated',{mode:0o600})
  beginSession().finish()
  assert.equal(warnings(),2)
  chmodSync(file,0o644)
  beginSession().finish()
  assert.equal(warnings(),3)
  assert.equal(readFileSync(file,'utf8'),'unrelated')
})

function voice(t,kind,beginSession,request=success){
  const socket=new EventEmitter()
  socket.readyState=1
  socket.bufferedAmount=0
  socket.send=()=>{}
  socket.close=code=>socket.emit('close',code)
  const options={provider:mockProvider,token,beginSession,audio:()=>{},emit:()=>{},result:()=>{},ready:()=>{},error:()=>{}}
  const network={request,connect:()=>socket}
  const provider=kind==='主持人'?createRealtimePresenter(options,network):createTranscription(options,network)
  const stop=()=>kind==='主持人'?provider.stop():provider.close()
  t.after(stop)
  return {start:()=>provider.start(),stop,socket,receive:(type,data)=>socket.emit('message',Buffer.from(JSON.stringify({type,...data})),false)}
}

for(const kind of ['主持人','单句识别']){
  test(kind+'只保留平台号、模型号、时间和错误码，不写入凭证、对话、媒体或服务原文',async t=>{
    const {beginSession,rows,file}=setup(t)
    const {start,receive,stop}=voice(t,kind,beginSession)
    await start()
    receive('session.created',{session_id:'model-0123',text:'私密问候',audio:'audio-data'})
    receive('response.created',{response_id:'resp_01',session_id:'model-different'})
    receive('error',{error:{code:'points_exhausted',message:token},message:'内部详情',url:'https://private.invalid'})
    stop()
    assert.deepEqual(rows()[0].slice(2),['sess_platform_01','model-0123','points_exhausted'])
    assert.equal(rows().length,1)
    assert(rows()[0][1])
    assert.doesNotMatch(readFileSync(file,'utf8'),/test-[A-Z]{32}|test-credential|问候|audio-data|私密|详情|private|resp_/)
  })
  test(kind+'平台未签发会话号时保留 HTTP 与业务码，网络失败只记代码',async t=>{
    const {beginSession,rows}=setup(t)
    await voice(t,kind,beginSession,async()=>({ok:false,status:429,json:async()=>({error:{code:'rate_limited',message:token}})})).start()
    await voice(t,kind,beginSession,async()=>{throw new Error(token,{cause:{code:'ECONNRESET'}})}).start()
    assert.deepEqual(rows().map(row=>row.slice(2)),[['','','HTTP_429|rate_limited'],['','','ECONNRESET']])
    assert(rows().every(row=>row[1]))
  })
  test(kind+'异常关闭无模型号，重复和迟到的事件不会覆盖其他连接',async t=>{
    const {beginSession,rows}=setup(t)
    const {start,receive,socket}=voice(t,kind,beginSession)
    await start()
    receive('session.created',{session_id:temporary})
    socket.emit('close',1011,Buffer.from('private'))
    receive('session.created',{session_id:'model-late'})
    assert.deepEqual(rows()[0].slice(2),['sess_platform_01','','WS_1011'])
  })
  test(kind+'连接尚未建立时主动取消，迟到的临时凭证不回填',async t=>{
    const {beginSession,rows}=setup(t)
    let resolve
    const pending=new Promise(done=>{resolve=done})
    const {start,stop}=voice(t,kind,beginSession,()=>pending)
    const ready=start()
    stop()
    resolve(await success())
    await ready
    assert.equal(rows().length,1)
    assert(rows()[0][1])
    assert.deepEqual(rows()[0].slice(2),['','',''])
  })
}

test('模型编号从后续事件补取，不把响应 ID、工作流编号、错误消息或公式写进表格',async t=>{
  const {beginSession,rows}=setup(t)
  const {start,receive,stop}=voice(t,'主持人',beginSession)
  await start()
  receive('session.created',{id:'resp_01',session_id:'=1+2'})
  receive('session.updated',{session_id:'model-serv-2',ready:false})
  receive('error',{request_id:'orbit_1',response_id:'resp_2',message:token})
  receive('error',{response_id:'resp_3',code:'request_bad',message:temporary})
  stop()
  assert.deepEqual(rows()[0].slice(2),['sess_platform_01','model-serv-2','PROVIDER_ERROR|request_bad'])
})
