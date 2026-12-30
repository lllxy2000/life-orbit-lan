import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {createTranscription} from '../asr.mjs'

const mockProvider={url:'wss://voice.invalid/v1/realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',serviceCode:'mock-model',voice:'mock'}
const token='test-'+'Z'.repeat(32)
const packet=Buffer.concat([Buffer.alloc(640,1),Buffer.alloc(640,2)])
const credentials={ok:true,json:async()=>({client_secret:{value:'temporary/value'}})}

function fakeClock(t){
  t.mock.timers.enable({apis:['setTimeout','Date']})
  t.mock.method(performance,'now',()=>Date.now())
  return ms=>{
    for(let elapsed=0;elapsed<ms;elapsed+=20) t.mock.timers.tick(Math.min(ms-elapsed,20))
  }
}
function session(t,request=async()=>credentials,language='zh'){
  const events=[],sent=[],calls=[]
  const socket=new EventEmitter()
  socket.readyState=1
  socket.bufferedAmount=0
  socket.send=message=>sent.push(JSON.parse(message))
  socket.close=code=>{socket.readyState=3;socket.emit('close',code)}
  const receive=(type,data={})=>socket.emit('message',Buffer.from(JSON.stringify({type,...data})),false)
  const finalize=(id,sequence,text)=>receive('input_audio_transcription.finalized',{
    item_id:id,sequence,record:{current:{text}}
  })
  const provider=createTranscription({provider:mockProvider,token,language,ready:()=>events.push('ready'),result:text=>events.push({text}),
    error:error=>events.push({error})},{
    request:(url,options)=>{calls.push({url,options});return request(url,options)},
    connect:(url,options)=>{calls.push({url,options});return socket}
  })
  t.after(provider.close)
  async function prepare(){
    await provider.start()
    receive('session.created')
    receive('session.updated',{ready:true})
  }
  function begin(){
    provider.input(packet)
    receive('input_media.started')
  }
  return {events,sent,calls,socket,receive,finalize,provider,prepare,begin}
}

test('独立申请语音凭证，不启用工具或视频，采音首帧到达后按 20 毫秒递增发送',async t=>{
  const tick=fakeClock(t)
  const {provider,calls,events,sent,receive}=session(t)
  await provider.start()
  await provider.start()
  assert.equal(calls.length,2)
  assert.equal(calls[0].url,'https://voice.invalid/v1/realtime/client_secrets')
  assert.equal(calls[0].options.redirect,'error')
  assert.equal(calls[0].options.headers.Authorization,'Bearer '+token)
  assert.deepEqual(JSON.parse(calls[0].options.body),{service_code:'mock-model'})
  assert.equal(calls[1].url,'wss://voice.invalid/v1/realtime?token=temporary%2Fvalue')
  assert.equal(calls[1].options.followRedirects,false)
  receive('session.created')
  assert.equal(sent[0].session.video_enabled,false)
  assert(!sent[0].session.tools)
  receive('session.updated',{ready:false})
  assert.equal(events.length,0)
  receive('session.ready')
  receive('session.ready')
  tick(8000)
  assert.deepEqual(events,['ready'])
  assert.equal(sent.length,1)
  provider.input(packet)
  assert.deepEqual(sent[1],{type:'input_media.start',first_audio_end_sample:320})
  tick(200)
  assert.equal(sent.length,2)
  receive('input_media.started')
  assert.equal(sent.length,3)
  tick(60)
  const stream=sent.slice(2)
  assert.deepEqual(stream.map(item=>item.start_sample),[0,320,640,960])
  for(const [index,item] of stream.entries()){
    assert.equal(item.type,'input_audio_buffer.append')
    assert.deepEqual(Buffer.from(item.audio,'base64'),Buffer.alloc(640,[1,2,0,0][index]))
    assert.deepEqual(Buffer.from(item.playback_reference,'base64'),Buffer.alloc(640))
  }
  provider.close()
  assert(!JSON.stringify(sent).includes(token))
})

test('仅合并不重复的正式片段，拒绝片段、临时字幕、对话回复和重复历史均不执行',async t=>{
  const tick=fakeClock(t)
  const {prepare,begin,provider,events,receive,finalize,socket}=session(t)
  await prepare()
  begin()
  tick(200)
  receive('input_audio_transcription.updated',{text:'选择男角色'})
  receive('response.utterance',{text:'不属于用户的回答'})
  receive('input_audio_transcription.committed',{record:{current:{text:'重复内容'}}})
  receive('input_audio_transcription.finalized',{item_id:'discard',sequence:0,record:{
    current:{text:'不可用',rejected:true},segments:[{text:'拒绝回退'}]}})
  finalize('b',2,'职业')
  finalize('a',1,'选女角色，')
  finalize('b',2,'重复')
  assert.deepEqual(events,['ready'])
  provider.finish()
  tick(1080)
  receive('input_audio_transcription.finalized',{item_id:'c',sequence:3,record:{
    segments:[{text:'产品'},{text:'经理'}]}})
  tick(180)
  assert.deepEqual(events,['ready'])
  tick(500)
  assert.deepEqual(events,['ready',{text:'选女角色，职业产品经理'}])
  assert.equal(socket.readyState,3)
  finalize('d',4,'迟到')
  provider.finish()
  tick(20000)
  assert.equal(events.length,2)
})

test('英文指令按顺序合并正式片段，保留多词职业与标点',async t=>{
  const tick=fakeClock(t)
  const {prepare,begin,provider,events,receive,finalize,sent}=session(t,undefined,'en')
  await prepare()
  assert.match(sent[0].session.system_prompt,/English/)
  begin()
  receive('input_audio_transcription.finalized',{item_id:'b',sequence:2,record:{
    segments:[{text:' Manager'},{text:','},{text:'long'},{text:'hair'}]}})
  finalize('a',1,'career Product')
  provider.finish()
  tick(1600)
  assert.deepEqual(events,['ready',{text:'career Product Manager, long hair'}])
})

test('finish 后先排完所有输入帧，不同玩家的转写互相隔离',async t=>{
  const tick=fakeClock(t)
  const first=session(t),second=session(t)
  await Promise.all([first.prepare(),second.prepare()])
  first.begin()
  second.begin()
  for(let frame=1;frame<45;frame++) first.provider.input(packet)
  for(const item of [first,second]) item.provider.finish()
  first.finalize('a',1,'甲')
  second.finalize('a',1,'乙')
  tick(1400)
  assert.deepEqual(first.events,['ready'])
  assert.deepEqual(second.events,['ready',{text:'乙'}])
  tick(1800)
  assert.deepEqual(first.events,['ready',{text:'甲'}])
  assert.equal(first.sent.filter(message=>message.audio&&Buffer.from(message.audio,'base64')[0]).length,90)
})

test('未收到正式语音、超长或格式错误时只报一次错，不回传未核实文字',async t=>{
  const tick=fakeClock(t)
  for(const mode of ['empty','limit','invalid','late','cancel']){
    const {provider,prepare,events,receive,begin,socket}=session(t)
    await prepare()
    if(mode==='empty'){
      begin()
      receive('response.utterance',{text:'生成内容'})
      provider.finish()
    }
    if(mode==='invalid') provider.input(Buffer.alloc(1279))
    if(mode==='limit'){
      begin()
      for(let index=0;index<250;index++) provider.input(packet)
    }
    if(mode==='cancel') provider.close()
    tick(30000)
    assert.equal(socket.readyState,3)
    if(mode==='cancel') assert.deepEqual(events,['ready'])
    else{
      assert.equal(events.length,2)
      assert(events[1].error&&!events[1].text)
    }
  }
})

test('取消与超时都能丢弃迟到的凭证，错误不会泄漏凭证或服务端正文',async t=>{
  const tick=fakeClock(t)
  for(const cancel of [true,false]){
    const auth=Promise.withResolvers()
    const {provider,calls,events}=session(t,()=>auth.promise)
    const start=provider.start()
    if(cancel) provider.close()
    tick(20000)
    auth.resolve(credentials)
    await start
    assert.equal(calls.length,1)
    assert.equal(calls[0].options.signal.aborted,true)
    if(cancel) assert.deepEqual(events,[])
    else assert.match(events[0].error,/超时/)
  }
  for(const request of [async()=>({ok:false,status:429}),async()=>{throw Error(token)}]){
    const {provider,calls,events}=session(t,request)
    await provider.start()
    assert.equal(calls.length,1)
    assert.equal(events.length,1)
    assert(events[0].error&&!events[0].error.includes(token))
  }
})
