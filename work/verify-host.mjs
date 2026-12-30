import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'

const browserPath=process.env.ORBIT_BROWSER
if(!browserPath) throw Error('请设置 ORBIT_BROWSER，指定 Chrome 或 Chromium 可执行文件的完整路径')
const folder=mkdtempSync(resolve('work/check-host-'))
const bundled=process.argv.includes('--bundle')
const mockApi=process.argv.includes('--mock-api')
const app='outputs/Life Orbit/Life Orbit.app/Contents/'
const env={HOME:folder,TMPDIR:folder+'/',PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'zh_CN.UTF-8'}
const serverEnv={...env,PORT:'0',ORBIT_VOICE_CONFIG:resolve(folder,'voice.json')}
if(mockApi){
  const sample='test-'+'A'.repeat(32)
  writeFileSync(serverEnv.ORBIT_VOICE_CONFIG,JSON.stringify({
    adapter:'realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',url:'wss://voice.invalid/v1/realtime',
    serviceCode:'mock-model',token:sample,voice:'mock',logSessions:true
  }),{mode:0o600})
}
const guard=`
import {Socket} from 'node:net'
import {createRequire,registerHooks} from 'node:module'
import {EventEmitter} from 'node:events'
Socket.prototype.connect=()=>{throw Error('测试禁止外连')}
globalThis.fetch=async(url,options)=>{
  if(url!=='https://voice.invalid/v1/realtime/client_secrets'||options.headers.Authorization!=='Bearer test-'+'A'.repeat(32)||
    JSON.parse(options.body).service_code!=='mock-model'||options.body.includes('test-')) throw Error('模拟鉴权失败')
  return {ok:true,json:async()=>({client_secret:{value:'test-session'}})}
}
const openingText='欢迎来到 Life Orbit，请选择职业和梦想。'
const sampleRate=16000,frameMs=40,frameSamples=sampleRate*frameMs/1000,frameCount=70
let workflowCount=0
let addressing=false,directPackets=0,audibleChunks=0,quietChunks=0,answered=false
const {WebSocketServer}=createRequire(process.argv[1])('ws')
const emit=WebSocketServer.prototype.emit
WebSocketServer.prototype.emit=function(event,...args){
  if(event==='connection')args[0].on('message',(packet,binary)=>{
    if(!binary){
      const command=JSON.parse(packet.toString())
      if(command.type==='address'){
        addressing=command.enable===true&&command.direct===true
        if(!addressing)process.send({directPackets})
      }
    }else if(packet.length===frameSamples*2+1&&packet[0]===0x58){
      if(!addressing)throw Error('未同意向小星发言时发送了音频')
      directPackets++
    }else if(addressing&&packet.length===frameSamples*2)throw Error('向小星发言时不应发送同桌语音包')
  })
  return emit.call(this,event,...args)
}
globalThis.LocalSocket=class extends EventEmitter{
  static OPEN=1
  readyState=1
  bufferedAmount=0
  constructor(url){
    super()
    if(url!=='wss://voice.invalid/v1/realtime?token=test-session')throw Error('模拟地址错误')
    this.receive('session.created',{capabilities:{workflow_registry:true}})
  }
  receive(type,fields={}){
    queueMicrotask(()=>this.emit('message',Buffer.from(JSON.stringify({type,epoch:1,...fields})),false))
  }
  narrate({request_id,workflow_id}){
    const index=++workflowCount
    process.send({workflow:index})
    this.receive('workflow.result',{request_id,result:{run_id:'r'+index,state:'running'}})
    if(workflow_id==='orbit_opening')return this.speak(index,openingText,frameCount)
    if(workflow_id!=='orbit_guidance')throw Error('真人回合和牌面应读取棋局提示')
    this.receive('response.tool.call',{name:'read_board',call_id:'guide-'+index})
  }
  speak(index,text,frames){
    this.cancelSpeech?.()
    const unit={response_id:'response-'+index,utterance_id:'utterance-'+index,sampling_rate:sampleRate}
    const pcm=Buffer.alloc(frameSamples*2)
    for(let i=0;i<frameSamples;i++)pcm.writeInt16LE(Math.round(8000*Math.sin(2*Math.PI*400*i/sampleRate)),i*2)
    const audio=pcm.toString('base64')
    let samples=0
    this.cancelSpeech=runId=>{
      if(runId&&runId!=='r'+index)return
      clearInterval(this.timer)
      this.cancelSpeech=null
      if(samples)this.receive('playback.clear',{response_ids:[unit.response_id]})
    }
    this.timer=setInterval(()=>{
      if(!samples)this.receive('response.utterance',{...unit,text,samples:null,streaming:true,tool_prelude:false,emotion:'None',emotion_strength:'medium'})
      this.receive('response.audio.delta',{...unit,sample_offset:samples,format:'pcm16',audio})
      samples+=frameSamples
      if(samples===frameSamples*frames){
        clearInterval(this.timer)
        this.cancelSpeech=null
        this.receive('response.audio.done',{...unit,samples})
        this.receive('response.done',{response_id:unit.response_id,committed_utterances:1})
      }
    },frameMs)
  }
  send(raw){
    const message=JSON.parse(raw)
    if(message.type==='session.update')this.receive('session.updated',{ready:true})
    if(message.type==='input_media.start')this.receive('input_media.started')
    if(message.type==='workflow.start')this.narrate(message)
    if(message.type==='tool.result'&&message.call_id==='guide-'+workflowCount){
      const text=message.result?.announcement
      if(!text)throw Error('棋局提示为空')
      if([3,4].includes(workflowCount)){
        if(!message.result.interactive||message.result.current_action!==text||!text.includes('，'))
          throw Error('结算或慈善未提供本人的互动问题')
      }
      process.send({announcement:text})
      this.speak(workflowCount,text,frameCount)
    }
    if(message.type==='workflow.cancel'){
      this.cancelSpeech?.(message.run_id)
      this.receive('workflow.result',{request_id:message.request_id,result:{run_id:message.run_id,state:'cancelled'}})
    }
    if(message.type==='input_video_frame.append'){
      const jpeg=Buffer.from(message.jpeg,'base64')
      if(jpeg.readUInt16BE(0)!==0xffd8||jpeg.readUInt16BE(jpeg.length-2)!==0xffd9)throw Error('无效的模拟 JPEG')
      if(!this.titleSent){
        this.titleSent=true
        process.send({titleBytes:jpeg.length})
      }else if(workflowCount===1)process.send({cameraBytes:jpeg.length})
    }
    if(message.type==='input_audio_buffer.append'){
      if(Buffer.from(message.audio,'base64').some(Boolean)){
        if(!addressing||!directPackets||![1,4].includes(workflowCount))throw Error('麦克风不应启用')
        audibleChunks++
        quietChunks=0
      }else if(addressing&&!answered&&audibleChunks>=8&&++quietChunks>=8){
        answered=true
        this.speak('direct','先选职业，再选梦想。',16)
      }
    }
  }
  close(){
    clearInterval(this.timer)
    this.readyState=3
    this.emit('close',1000)
  }
}
registerHooks({resolve(id,context,next){
  if(id==='./lan.mjs'&&context.parentURL.endsWith('/server.mjs')){
    const simulated='export function createLan({update}){return {start(){update({lan:true,state:"ready",url:"http://127.0.0.1/"})},stop(){}}}'
    return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(simulated)}
  }
  if(id==='ws'&&context.parentURL.endsWith('/realtime.mjs'))
    return {shortCircuit:true,url:'data:text/javascript,export const WebSocket=globalThis.LocalSocket'}
  return next(id,context)
}})
`
const server=spawn(bundled?app+'MacOS/node':process.execPath,[
  '--import','data:text/javascript,'+encodeURIComponent(guard),'--import',resolve('work/clock7.mjs'),
  bundled?app+'Resources/game/server.mjs':'work/v7/server.mjs'
],{env:serverEnv,stdio:['pipe','pipe','pipe','ipc']})
const titleFrames=[],cameraFrames=[],workflows=[],directSessions=[],announcements=[]
server.on('message',message=>{
  if(message.titleBytes)titleFrames.push(message.titleBytes)
  if(message.cameraBytes)cameraFrames.push(message.cameraBytes)
  if(message.workflow)workflows.push(message.workflow)
  if(message.announcement)announcements.push(message.announcement)
  if(Number.isInteger(message.directPackets))directSessions.push(message.directPackets)
})
const chrome=spawn(browserPath,[
  '--headless','--disable-extensions','--no-proxy-server','--use-mock-keychain','--password-store=basic','--use-fake-device-for-media-stream',
  '--disable-default-apps','--disable-background-networking','--disable-sync','--disable-component-update',
  '--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--remote-debugging-pipe','--mute-audio','--user-data-dir='+folder+'/profile'
],{env,stdio:['ignore','ignore','ignore','pipe','pipe']})

const pending=new Map(),errors=[]
let serial=0,buffer='',sessionId
chrome.stdio[4].setEncoding('utf8')
chrome.stdio[4].on('data',chunk=>{
  const messages=(buffer+chunk).split('\0')
  buffer=messages.pop()
  for(const line of messages){
    const message=JSON.parse(line)
    if(message.id){
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    }
    if(message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description)
    if(message.method==='Network.requestWillBeSent'&&!/^(?:http:\/\/127\.0\.0\.1:|data:|blob:)/.test(message.params.request.url)) errors.push('意外网络请求')
    if(message.method==='Network.requestWillBeSent'&&message.params.request.url.includes('/narration/'))errors.push('不应请求本地播报文件')
  }
})
function call(method,params={}){
  return new Promise((accept,reject)=>{
    const id=++serial
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('浏览器未响应 '+method))},10000)
    pending.set(id,message=>{
      clearTimeout(timer)
      if(message.error) reject(Error(message.error.message))
      else accept(message.result)
    })
    chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
async function run(expression,userGesture=false){
  const response=await call('Runtime.evaluate',{expression,awaitPromise:true,userGesture,returnByValue:true})
  if(response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description||'页面脚本异常')
  return response.result.value
}
async function waitFor(expression,label){
  const end=Date.now()+12000
  while(Date.now()<end){
    if(await run(expression)) return
    await delay(45)
  }
  throw Error(label+'超时 '+await run('document.querySelector("#coach-line")?.textContent'))
}
const resize=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<500,deviceScaleFactor:1})
async function capture(name,path){
  await delay(90)
  assert(await run('document.documentElement.scrollWidth<=innerWidth'),name+' 页面出现横向滚动')
  const {data}=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
  writeFileSync(path||'work/host7-'+(mockApi?'api-':'')+name+'.png',Buffer.from(data,'base64'))
}
async function click(action,id){
  const selector='[data-do="'+action+'"]'+(id?'[data-id="'+id+'"]':'')
  const element='document.querySelector('+JSON.stringify(selector)+')'
  await waitFor(element+'?.disabled===false',action)
  await run(element+'.click()',true)
}
function probe(){
  window.spoken=[]
  window.micRequests=0
  window.localSpeech=0
  if(window.speechSynthesis)window.speechSynthesis.speak=()=>{window.localSpeech++}
  navigator.mediaDevices.getUserMedia=async()=>{window.micRequests++;throw Error('禁止开麦')}
  const prototype=AudioBufferSourceNode.prototype
  const start=prototype.start
  prototype.start=function(...args){
    const result=start.apply(this,args)
    if(this.buffer?.sampleRate===16000&&this.buffer.length===640){
      const samples=this.buffer.getChannelData(0)
      const record={seconds:this.buffer.duration,audible:samples.some(value=>Math.abs(value)>.005),running:this.context.state==='running',ended:false}
      window.spoken.push(record)
      this.addEventListener('ended',()=>{record.ended=true},{once:true})
    }
    return result
  }
}
function simulatedCamera(){
  const camera=window.cameraTest={requests:0,frames:[],deny:true}
  const question=window.directTest={allow:false}
  navigator.mediaDevices.getUserMedia=async options=>{
    if(options.audio!==false||!options.video){
      window.micRequests++
      if(!question.allow||!options.audio||(options.video!==false&&options.video!==undefined))throw Error('禁止开麦')
      question.allow=false
      const audio=new AudioContext()
      const output=audio.createMediaStreamDestination()
      const wave=audio.createOscillator(),gain=audio.createGain()
      gain.gain.value=.25
      wave.connect(gain).connect(output)
      await audio.resume()
      wave.onended=()=>{question.finished=true}
      wave.start(audio.currentTime+.12)
      wave.stop(audio.currentTime+.72)
      const track=question.track=output.stream.getAudioTracks()[0]
      const release=track.stop.bind(track)
      track.stop=()=>{release();audio.close()}
      return output.stream
    }
    camera.requests++
    if(camera.deny)throw new DOMException('模拟拒绝','NotAllowedError')
    const canvas=document.createElement('canvas')
    canvas.width=640
    canvas.height=480
    const brush=canvas.getContext('2d')
    const stream=canvas.captureStream(5)
    camera.track=stream.getVideoTracks()[0]
    const timer=setInterval(()=>{
      if(camera.track.readyState==='ended')return clearInterval(timer)
      brush.fillStyle='#212a4d'
      brush.fillRect(0,0,640,480)
      brush.fillStyle='#f2bf82'
      brush.beginPath()
      brush.arc(320,240,135,0,2*Math.PI)
      brush.fill()
      brush.fillStyle='#9fa5f6'
      brush.fillRect(360,230,135,135)
    },100)
    return stream
  }
  const send=WebSocket.prototype.send
  WebSocket.prototype.send=function(payload){
    if(payload instanceof Uint8Array&&[67,65,77,1].every((byte,index)=>byte===payload[index])){
      const jpeg=new Blob([payload.subarray(4)],{type:'image/jpeg'})
      createImageBitmap(jpeg).then(image=>{
        camera.frames.push({width:image.width,height:image.height,bytes:jpeg.size})
        image.close()
      })
    }
    return send.call(this,payload)
  }
}
async function checkVideo(){
  for(let i=0;i<80&&!titleFrames.length;i++)await delay(50)
  assert.equal(titleFrames.length,1,'摄像头开启前应收到游戏标题图')
  const act=action=>run('document.querySelector("[data-camera='+action+']").click()',true)
  await click('camera')
  assert(await run('!!document.querySelector("dialog.camera-consent[open]")'))
  assert.equal(await run('cameraTest.requests'),0)
  await act('cancel')
  assert.equal(await run('cameraTest.requests'),0)
  await click('camera')
  await act('allow')
  await waitFor('cameraTest.requests===1&&!document.querySelector(".camera-preview")','拒绝模拟摄像头')
  assert.equal(cameraFrames.length,0)
  await waitFor('!document.getElementById("toast").textContent','等待权限提示关闭')
  await run('cameraTest.deny=false')
  await click('camera')
  await act('allow')
  await waitFor('document.querySelector(".camera-preview video")?.videoWidth===640&&cameraTest.frames.length===1','模拟视频预览及发送')
  const frame=await run('cameraTest.frames[0]')
  assert.equal(frame.width,320)
  assert.equal(frame.height,240)
  assert(frame.bytes>0&&frame.bytes<=48*1024)
  await resize(1366,850)
  await capture('摄像头预览','work/test7-camera.png')
  await resize(390,844)
  await capture('手机摄像头预览','work/test7-camera-mobile.png')
  for(let i=0;i<40&&!cameraFrames.length;i++)await delay(50)
  assert.deepEqual(cameraFrames,[frame.bytes])
  await act('stop')
  await waitFor('cameraTest.track.readyState==="ended"&&!document.querySelector(".camera-preview")','关闭视频及释放轨道')
  assert.equal(await run('micRequests'),0)
  assert.equal(await run('cameraTest.requests'),2)
  console.log('模拟摄像头取消、拒绝、预览、转发、关停验证通过',frame)
}
async function checkDirectQuestion(){
  const outsideTable='!!document.querySelector(".lan-badge")&&!document.querySelector("[data-do=listen],[data-do=mic],[data-do=audience]")'
  const prompt='!!document.querySelector("#modal[open] [data-do=direct]")'
  assert(await run('document.querySelector(".talk-ball[data-do=address]")?.getAttribute("aria-pressed")==="false"'))
  const address='document.querySelector("[data-do=address]")?.title'
  assert(await run(outsideTable))
  await click('address')
  assert(await run(prompt))
  assert.equal(await run('micRequests'),0)
  await click('close')
  assert(!await run(prompt))
  assert.equal(await run('micRequests'),0)
  await click('address')
  assert(await run(prompt))
  const before=await run('spoken.length')
  await run('directTest.allow=true')
  await click('direct')
  await waitFor(address+'==="停止发言"&&document.querySelector("[data-do=address]").ariaPressed==="true"&&directTest.track?.readyState==="live"','向小星发言')
  assert(await run(outsideTable))
  await waitFor('directTest.finished&&document.querySelector("#caption")?.textContent==="先选职业，再选梦想。"&&spoken.length>='+String(before+3),'小星回答字幕及音频')
  assert(await run('spoken.slice('+before+').every(record=>record.audible&&record.running)'))
  await click('address')
  await waitFor(address+'==="问小星"&&directTest.track.readyState==="ended"','停止向小星发言并释放麦克风')
  await waitFor('!document.querySelector("#caption").textContent&&spoken.every(record=>record.ended)','小星回答播放结束')
  assert.equal(await run('micRequests'),1)
  assert(await run(outsideTable))
  assert.equal(directSessions.length,1)
  assert(directSessions[0]>=4,'应收到带 0x58 前缀的独立语音包')
  assert.deepEqual(workflows,[1],'问小星不应重新触发开场')
  console.log('未加入同桌语音时，取消、单独向小星发言、回答字幕与音频、关麦验证通过')
}
async function checkAudienceSwitch(){
  const toHost='document.querySelector(".talk-ball[data-do=address][aria-pressed=true]")?.title==="停止发言"'
  const toTable='document.querySelector(".talk-ball[data-do=table-mic][aria-pressed=true]")?.title==="停止发言"'
  await run('directTest.allow=true')
  await click('address')
  await waitFor(toHost+'&&directTest.track.readyState==="live"','重新向小星发言')
  await click('table-mic')
  assert(await run('directTest.track.readyState==="ended"&&!!document.querySelector("#modal[open] [data-do=agree-table]")'))
  assert.equal(await run('micRequests'),2)
  await run('directTest.allow=true')
  await click('agree-table')
  await waitFor(toTable+'&&directTest.track.readyState==="live"','首次同意向同桌发言')
  await run('directTest.previous=directTest.track;directTest.allow=true')
  await click('address')
  await waitFor(toHost+'&&directTest.previous.readyState==="ended"&&directTest.track.readyState==="live"','切到小星并释放同桌麦克风')
  await run('directTest.previous=directTest.track;directTest.allow=true')
  await click('table-mic')
  await waitFor(toTable+'&&directTest.previous.readyState==="ended"&&directTest.track.readyState==="live"','切到同桌并释放小星麦克风')
  await click('table-mic')
  await waitFor('directTest.track.readyState==="ended"','点击语音球关麦')
  await click('listen')
  console.log('小星和同桌分别同意、来回切换、释放旧麦克风、再次关麦通过')
}
async function checkBirthday(){
  await run('directTest.allow=true;directTest.finished=false')
  await click('address')
  assert(!await run('document.querySelector("#modal[open] [data-do=direct]")'))
  await waitFor('directTest.track.readyState==="live"&&document.querySelector("[data-do=address]").title==="停止发言"','模拟玩家说话')
  const before=await run('spoken.length')
  server.kill('SIGUSR2')
  await waitFor(cue+'==="age25"&&'+playing,'五年报时')
  assert.equal(await run(line),'时间过得真快呀，一转眼我们就到了25岁。')
  await waitFor('spoken.length>='+String(before+70)+'&&directTest.track.readyState==="live"','开麦时完整播放报时')
  const called=playing+'&&'+line+'.includes("请本机试玩掷骰")'
  const offer='!!document.querySelector("[data-do=pass]")'
  await waitFor('('+called+')||'+offer,'报时后的同桌决策或点名')
  if(await run(offer)) await click('pass')
  await waitFor(called,'报时后继续点名')
  assert.equal(announcements.filter(text=>text.includes('25岁')).length,1)
  assert.match(announcements.at(-1),/请本机试玩掷骰/)
  await click('address')
  await waitFor('directTest.track.readyState==="ended"','结束模拟发言')
}
const playing='document.querySelector(".coach")?.dataset.speaking==="true"'
const cue='document.querySelector(".coach")?.dataset.cue'
const line='document.querySelector("#coach-line")?.textContent.trim()'
const skipVisible='!!document.querySelector("[data-do=skip-intro]")?.getClientRects().length'
const enabled='document.querySelector("[data-do=coach-sound]")?.getAttribute("aria-pressed")'
const opened=once(server.stdout,'data',{signal:AbortSignal.timeout(8000)})
async function stop(child){
  if(child.exitCode!==null||child.signalCode!==null)return
  const closed=once(child,'close')
  child.kill()
  await closed
}
try{
  const url=String((await opened)[0]).trim()
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/#host=/)
  const {targetId}=await call('Target.createTarget',{url:'about:blank'})
  sessionId=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId
  await resize(1366,850)
  await call('Page.enable')
  await call('Runtime.enable')
  await call('Network.enable')
  await call('Network.setBlockedURLs',{urls:['https://*','wss://*']})
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+probe.toString()+')()'})
  if(mockApi)await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+simulatedCamera.toString()+')()'})
  await call('Page.navigate',{url})
  if(mockApi)await waitFor('!!document.querySelector("#home-api[data-state=ready]")','首页模拟连接')
  await click('begin')
  await run('document.getElementById("name").value="本机试玩"')
  await click('enter')
  await click('offline')
  await waitFor(line,'入座字幕')
  if(mockApi){
    await waitFor('!!document.querySelector(".api-state[data-state=online]")','模拟主持人对话连接')
    await waitFor(playing+'&&'+skipVisible+'&&spoken.length>=3','入座语音')
    assert.equal(await run(enabled),'true')
  }else{
    assert(await run('!!document.querySelector(".talk-ball[data-do=table-mic]")&&!document.querySelector(".api-state")'))
    assert(!await run('!!document.querySelector("[data-do=coach-sound]")?.getClientRects().length'))
    assert(!await run(playing))
  }
  const intro=await run(cue)
  if(mockApi)assert(intro)
  await click('difficulty',2)
  await waitFor('document.querySelector(".difficulty-picker [aria-pressed=true]")?.dataset.id==="2"','换档刷新')
  assert.equal(await run(cue),intro)
  if(mockApi)assert(await run(playing))
  await capture('intro')
  await resize(390,844)
  await capture('intro-mobile')
  await run('scrollTo(0,300);scrollTo(0,0)')
  if(mockApi){
    await click('skip-intro')
    await waitFor('!('+playing+')&&!('+skipVisible+')&&spoken.every(record=>record.ended)','停止开场播报')
  }
  const count=await run('spoken.length')
  await click('difficulty',3)
  await waitFor('document.querySelector(".difficulty-picker [aria-pressed=true]")?.dataset.id==="3"','跳过后换档')
  await delay(600)
  assert.equal(await run('spoken.length'),count)
  if(mockApi){
    assert(!await run(skipVisible))
    assert.equal(await run(enabled),'true')
    assert.deepEqual(workflows,[1],'换档或跳过不应重启开场工作流')
    await checkVideo()
    await click('retry')
    await click('lan')
    await waitFor('!!document.querySelector(".lan-badge")&&!!document.querySelector("[data-do=address]")&&!document.querySelector("[data-do=audience]")','切到局域网只保留房主问小星')
    await checkDirectQuestion()
    await click('retry')
    await click('offline')
    await waitFor('!!document.querySelector("[data-do=address]")&&!!document.querySelector("[data-do=table-mic]")&&!!document.querySelector("[data-do=listen]")','离开局域网恢复同桌选项')
    await checkAudienceSwitch()
    await click('duration',4)
    await waitFor('document.querySelector(".duration").textContent.includes("全局 90 分钟")','模拟长局时钟')
  }
  await resize(1366,850)
  const beforeTurn=await run('spoken.length')
  await click('start')
  await click('skip-tutorial')
  await waitFor('!!document.querySelector("[data-do=roll]")&&/骰|轮到/.test('+line+')','首次行动字幕')
  if(mockApi)await waitFor(playing+'&&spoken.length>='+String(beforeTurn+3),'首次行动语音')
  const turn=await run(cue)
  assert(turn&&turn!==intro)
  assert.match(await run(line),/骰|轮到/)
  await capture('turn')
  await resize(390,844)
  await capture('turn-mobile')
  if(mockApi){
    assert.deepEqual(workflows,[1,2])
    assert.match(announcements[0],/请本机试玩掷出第一颗骰子。/)
    await waitFor('!('+playing+')&&spoken.every(record=>record.ended)','首次行动播报结束')
  }
  const turnFrames=await run('spoken.length')
  await click('roll')
  await waitFor('document.querySelector(".type-tag")?.textContent.includes("结算日")&&'+cue+'!=='+JSON.stringify(turn),'结算日引导')
  if(mockApi)await waitFor(playing+'&&spoken.length>='+String(turnFrames+3),'结算日语音')
  assert.match(await run(line),/结算|现金流/)
  assert.doesNotMatch(await run(line),/口令/)
  assert(await run('!document.querySelector("#phrase,[data-purpose=phrase]")'))
  await waitFor('getComputedStyle(document.querySelector(".card-stage")).opacity==="1"','结算卡进场')
  await capture('payday-mobile')
  await resize(1366,850)
  await capture('payday')
  if(mockApi){
    assert.deepEqual(workflows,[1,2,3])
    assert.match(announcements[1],/^本机试玩，.*(?:结算|现金流)/)
    assert.doesNotMatch(announcements[1],/口令/)
    await click('coach-sound')
    await waitFor('!('+playing+')&&spoken.every(record=>record.ended)','关闭本人播报')
    assert.equal(await run(enabled),'false')
  }
  const before=await run('spoken.length')
  await click('choose')
  await waitFor('document.querySelector(".type-tag")?.textContent.includes("慈善")','慈善牌')
  assert.match(await run(line),/捐款|慈善/)
  if(mockApi){
    for(let i=0;i<100&&workflows.length<4;i++)await delay(50)
    assert.deepEqual(workflows,[1,2,3,4],'本人静音不应暂停下一场景的工作流')
    await delay(650)
    assert.equal(await run('spoken.length'),before)
    assert(!await run(playing))
    await click('coach-sound')
    assert.equal(await run(enabled),'true')
    await waitFor(playing+'&&spoken.length>='+String(before+3),'恢复播报')
    assert.deepEqual(workflows,[1,2,3,4],'恢复播报不应重开工作流')
    assert(await run('!!document.querySelector(".api-state[data-state=online]")'))
    await checkBirthday()
  }else{
    assert(!await run(playing))
    assert.deepEqual(workflows,[])
  }
  assert.equal(await run('micRequests'),mockApi?6:0)
  assert.equal(await run('localSpeech'),0)
  const records=await run('spoken')
  if(mockApi)assert(records.length>=12&&records.every(record=>record.seconds===.04&&record.audible&&record.running))
  else assert.equal(records.length,0)
  assert.deepEqual(errors,[])
  if(mockApi)console.log('模拟语音服务介绍、跳过、换档、回合、结算、静音均通过。有效音频帧数',records.length)
  else console.log('无密钥时字幕、换档、回合、结算均通过，未播放语音')
}finally{
  await Promise.all([stop(chrome),stop(server)])
  rmSync(folder,{recursive:true,maxRetries:5})
}
