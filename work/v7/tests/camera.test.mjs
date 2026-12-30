import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {createCamera} from '../camera.js'

function browser(context){
  const messages=[],packets=[],notices=[],captures=[],labels=[],draws=[]
  const events={},dialogs=[],previews=[],timers=context.mock.timers
  timers.enable({apis:['setTimeout']})
  const simulated={
    image:new Blob([Uint8Array.of(255,216,1,2,255,217)],{type:'image/jpeg'}),
    open:async()=>stream
  }
  const track={readyState:'live',stops:0,stop(){this.stops++;this.readyState='ended'}}
  const stream={getTracks:()=>[track],getVideoTracks:()=>[track]}
  let mutation,modal
  class Element{
    constructor(name){
      this.name=name
      this.dataset={}
      this.nodes={}
    }
    append(node){node.isConnected=true}
    prepend(node){this.append(node)}
    remove(){this.isConnected=false}
    setAttribute(key,value){this[key]=value}
    replaceChildren(node){this.child=node}
    showModal(){this.open=true}
    close(){this.open=false}
    querySelector(key){
      return this.nodes[key]??=new Element(key)
    }
    pause(){this.paused=true}
    async play(){
      this.videoWidth=1280
      this.videoHeight=720
      this.paused=false
    }
    getContext(){
      return {drawImage:(...args)=>draws.push(args.slice(-2)),fillRect(){},fillText:text=>labels.push(text)}
    }
    toBlob(done){done(simulated.image)}
  }
  const listener=(name,callback)=>{events[name]=callback}
  const document={body:new Element('body'),addEventListener:listener,hidden:false,querySelector:()=>modal,
    createElement(name){
      const element=new Element(name)
      if(name==='dialog')dialogs.push(element)
      if(name==='aside')previews.push(element)
      return element
    }}
  const original=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{
    getUserMedia:options=>{captures.push(options);return simulated.open()}
  }}})
  globalThis.document=document
  globalThis.window={addEventListener:listener,isSecureContext:true}
  globalThis.MutationObserver=class{
    constructor(handler){mutation=handler}
    observe(){}
    disconnect(){mutation=null}
  }
  const camera=createCamera({send:request=>messages.push(request),transmit:bytes=>packets.push(bytes),
    notice:text=>notices.push(text),seatNumber:()=>3})
  const slot=new Element('slot')
  camera.mount(slot,true)
  const request=()=>slot.child.onclick()
  function allow(){
    request()
    return dialogs.at(-1).querySelector('[data-camera=allow]').onclick()
  }
  context.after(()=>{
    camera.stop()
    delete globalThis.document
    delete globalThis.window
    delete globalThis.MutationObserver
    if(original) Object.defineProperty(globalThis,'navigator',original)
    else delete globalThis.navigator
  })
  return {camera,request,allow,captures,draws,labels,simulated,messages,packets,track,stream,notices,
    events,slot,document,dialogs,previews,timers,openCast(){modal={classList:{contains:id=>id==='casting'}};mutation?.()}}
}

test('未授权及取消时不启动摄像头，明确同意后仅请求视频，等待主机确认',async context=>{
  const page=browser(context)
  const {slot,request,allow,captures,packets,messages,camera,dialogs,previews,track}=page
  camera.mount(slot,false)
  assert(slot.child.disabled)
  request()
  assert.equal(dialogs.length,0)
  camera.mount(slot,true)
  request()
  const dialog=dialogs.at(-1)
  assert.match(dialog.innerHTML,/语音服务/)
  assert.match(dialog.innerHTML,/游戏不保存影像/)
  dialog.querySelector('[data-camera=cancel]').onclick()
  assert.deepEqual(captures,[])
  assert.deepEqual(messages,[])
  await allow()
  assert.equal(captures[0].audio,false)
  assert.deepEqual(messages,[{type:'camera',enable:true}])
  assert(previews[0].isConnected)
  assert.equal(packets.length,0)
  camera.ack(false)
  assert.equal(track.stops,1)
  assert.equal(packets.length,0)
  assert(!previews[0].isConnected)
})

test('编码缩放、座位标签、私有前缀、五秒间隔、状态重绘与关闭',async context=>{
  const {camera,allow,packets,draws,labels,timers,slot,track,messages,previews}=browser(context)
  const opening=allow()
  camera.ack(true)
  assert.equal(packets.length,0)
  await opening
  await flush()
  assert.deepEqual(draws,[[320,180]])
  assert.deepEqual(labels,['3 号位'])
  assert.deepEqual([...packets[0]],[67,65,77,1,255,216,1,2,255,217])
  camera.mount(slot,true)
  camera.ack(true)
  assert.equal(slot.child.textContent,'关闭视频')
  assert.equal(previews.length,1)
  timers.tick(4999)
  await flush()
  assert.equal(packets.length,1)
  timers.tick(1)
  await flush()
  assert.equal(packets.length,2)
  previews[0].querySelector('button').onclick()
  camera.stop()
  camera.ack(true)
  timers.tick(20000)
  await flush()
  assert.equal(track.stops,1)
  assert.deepEqual(messages.map(message=>message.enable),[true,false])
  assert.equal(previews[0].querySelector('video').srcObject,null)
  assert.equal(packets.length,2)
})

test('等待授权及 JPEG 编码时取消，迟到结果不得恢复视频流',async context=>{
  const {camera,allow,simulated,track,stream,events,document,packets}=browser(context)
  const opened=Promise.withResolvers()
  simulated.open=()=>opened.promise
  const pending=allow()
  camera.ack(true)
  document.hidden=true
  events.visibilitychange()
  opened.resolve(stream)
  await pending
  assert.equal(track.stops,1)
  document.hidden=false
  track.readyState='live'
  const encoded=Promise.withResolvers()
  simulated.image={type:'image/jpeg',size:6,arrayBuffer:()=>encoded.promise}
  await allow()
  camera.ack(true)
  await flush()
  camera.mount(null,false)
  encoded.resolve(new ArrayBuffer(6))
  await flush()
  assert.equal(track.stops,2)
  assert.equal(packets.length,0)
})

for(const action of ['离页','断线','关闭对话','开选角','确认超时','摄像头断开','超限'])test(action+'停轨并取消后续请求',async context=>{
  const scenario=browser(context)
  const {camera,allow,simulated,track,timers,messages,events,packets,slot,openCast}=scenario
  await allow()
  switch(action){
    case '离页': events.pagehide();break
    case '断线': camera.stop();break
    case '关闭对话': camera.mount(slot,false);break
    case '开选角': openCast();break
    case '确认超时': timers.tick(20000);break
    case '摄像头断开': track.onended();break
    case '超限':
      simulated.image=new Blob([new Uint8Array(48*1024+1)],{type:'image/jpeg'})
      camera.ack(true)
      break
  }
  await flush()
  camera.ack(true)
  timers.tick(20000)
  await flush()
  assert.equal(track.stops,1)
  assert.deepEqual(messages.map(message=>message.enable),[true,false])
  assert.equal(packets.length,0)
})
