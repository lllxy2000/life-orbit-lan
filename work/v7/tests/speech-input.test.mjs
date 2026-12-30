import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as settle} from 'node:timers/promises'
import {transcribe} from '../speech-input.js'

function simulatedInput(context,permission){
  const timers=context.mock.timers
  timers.enable({apis:['setTimeout']})
  const sent=[],results=[],errors=[],states=[],requests=[]
  const track={stops:0,stop(){this.stops++}}
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]}
  let socket,port
  class LocalSocket{
    static OPEN=1
    readyState=0
    bufferedAmount=0
    constructor(url){socket=this;this.url=url}
    open(){this.readyState=1;this.onopen()}
    receive(data){this.onmessage({data:JSON.stringify(data)})}
    send(data){
      if(typeof data==='string') return sent.push(JSON.parse(data))
      this.bufferedAmount+=data.byteLength
      sent.push(new Int16Array(data)[0])
    }
    close(){this.readyState=3;this.onclose?.()}
  }
  class AudioContext{
    audioWorklet={addModule:async()=>{}}
    async resume(){}
    async close(){}
    createMediaStreamSource(){return {connect:node=>node,disconnect(){}}}
  }
  class AudioWorkletNode{
    constructor(){this.port=port={close(){}}}
    connect(){}
    disconnect(){}
  }
  const globals={WebSocket:LocalSocket,location:{protocol:'https:',host:'local.invalid'},
    AudioContext,AudioWorkletNode,window:{isSecureContext:true,AudioWorkletNode},
    navigator:{mediaDevices:{getUserMedia:async options=>{
      requests.push(options)
      if(permission) await permission
      return stream
    }}}}
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    context.after(()=>{
      if(original) Object.defineProperty(globalThis,key,original)
      else delete globalThis[key]
    })
  }
  const session=transcribe({purpose:'profile',auth:{key:'本地模拟'},
    status:(text,listening)=>states.push({text,listening}),
    result:text=>results.push(text),error:message=>errors.push(message)})
  context.after(session.close)
  const frame=sample=>port.onmessage?.({data:new Int16Array(640).fill(sample).buffer})
  const tick=ms=>timers.tick(ms)
  return {session,socket,frame,tick,sent,results,errors,states,requests,track}
}

test('连接慢 1200 毫秒，首句说完就停麦，等就绪后从首帧有序发送，最后才通知结束',async context=>{
  const {session,socket,frame,tick,sent,results,errors,states,requests,track}=simulatedInput(context)
  await settle()
  assert.equal(requests.length,1)
  assert.equal(requests[0].video,false)
  assert.equal(states.at(-1).listening,true)
  assert.equal(socket.url,'wss://local.invalid/asr')
  frame(410)
  tick(40)
  socket.open()
  const hello={key:'本地模拟',type:'transcribe',consent:true,purpose:'profile'}
  assert.deepEqual(sent,[hello])
  frame(420)
  tick(40)
  frame(430)
  session.finish()
  assert.equal(track.stops,1)
  socket.receive({text:'尚未结束'})
  assert.deepEqual(results,[])
  tick(1120)
  assert.deepEqual(sent,[hello])
  socket.receive({ready:true})
  socket.receive({ready:true})
  session.finish()
  assert.deepEqual(sent,[hello,410,420,430,{type:'finish'}])
  socket.receive({text:'选江屿'})
  socket.receive({text:'迟到的结果'})
  tick(30000)
  assert.deepEqual(results,['选江屿'])
  assert.deepEqual(errors,[])
  assert.equal(track.stops,1)
})

test('慢连接和发送拥堵期间十秒录音无丢帧，按写入水位恢复，最终只提交一次',async context=>{
  const {socket,frame,tick,sent,errors,track}=simulatedInput(context)
  socket.open()
  await settle()
  const samples=Array.from({length:250},(_,index)=>500+index)
  for(const [index,sample] of samples.entries()){
    if(index===30) socket.receive({ready:true})
    frame(sample)
    tick(40)
    assert(socket.bufferedAmount<=128000)
  }
  assert.equal(track.stops,1)
  assert.deepEqual(sent.slice(1),samples.slice(0,100))
  socket.bufferedAmount=0
  tick(40)
  assert.deepEqual(sent.slice(1),samples.slice(0,200))
  socket.bufferedAmount=0
  tick(40)
  assert.deepEqual(sent.slice(1),[...samples,{type:'finish'}])
  assert.deepEqual(errors,[])
})

test('慢连接就绪时仍在录音，补发与后续帧衔接，持续静音后自动结束',async context=>{
  const {socket,frame,tick,sent,track,errors}=simulatedInput(context)
  socket.open()
  await settle()
  const samples=Array.from({length:35},(_,index)=>600+index)
  for(const [index,sample] of samples.entries()){
    if(index===30) socket.receive({ready:true})
    frame(sample)
    tick(40)
  }
  for(let index=0;index<28;index++) frame(0)
  assert.deepEqual(sent.slice(1),[...samples,...Array(28).fill(0),{type:'finish'}])
  assert.equal(track.stops,1)
  assert.deepEqual(errors,[])
})

test('取消后清除缓存，迟到的就绪和转写均不生效',async context=>{
  const {session,socket,frame,tick,sent,results,errors,track}=simulatedInput(context)
  socket.open()
  await settle()
  frame(900)
  session.close()
  tick(1200)
  socket.receive({ready:true})
  socket.receive({text:'迟到'})
  tick(30000)
  assert.equal(sent.length,1)
  assert.equal(track.stops,1)
  assert.deepEqual(results,[])
  assert.deepEqual(errors,[])
})

test('服务端拒绝连接后，迟到授权的麦克风立即释放，不上传音频',async context=>{
  const permission=Promise.withResolvers()
  const {socket,track,sent,errors}=simulatedInput(context,permission.promise)
  socket.open()
  await settle()
  socket.receive({error:'未配置语音服务'})
  permission.resolve()
  await settle()
  assert.equal(track.stops,1)
  assert.equal(sent.length,1)
  assert.deepEqual(errors,['未配置语音服务'])
})

test('服务一直未就绪，已录完的指令也会超时清理',async context=>{
  const {session,socket,frame,tick,sent,errors}=simulatedInput(context)
  socket.open()
  await settle()
  frame(450)
  session.finish()
  tick(19000)
  socket.receive({ready:true})
  assert.equal(sent.length,1)
  assert.equal(errors.length,1)
  assert.match(errors[0],/超时/)
})

test('补发音频异常时停止采音、关闭连接且只报一次错',async context=>{
  const {socket,frame,tick,track,errors,results}=simulatedInput(context)
  socket.open()
  await settle()
  frame(800)
  socket.send=()=>{throw Error('模拟写入失败')}
  tick(1200)
  socket.receive({ready:true})
  socket.onerror()
  tick(30000)
  assert.equal(track.stops,1)
  assert.equal(socket.readyState,3)
  assert.equal(errors.length,1)
  assert.match(errors[0],/重试/)
  assert.deepEqual(results,[])
})
