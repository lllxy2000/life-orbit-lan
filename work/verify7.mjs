import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
const browserPath=process.env.ORBIT_BROWSER
if(!browserPath) throw Error('请设置 ORBIT_BROWSER，指定 Chrome 或 Chromium 可执行文件的完整路径')
const dir=mkdtempSync(resolve('work/check-ui-'))
const app='outputs/Life Orbit/Life Orbit.app/Contents/'
const bundled=process.argv.includes('--bundle')
const env={HOME:dir,TMPDIR:dir+'/',PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'zh_CN.UTF-8'}
const voiceConfig=resolve(dir,'voice.json')
const sample='test-'+'A'.repeat(32)
writeFileSync(voiceConfig,JSON.stringify({
  adapter:'realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',url:'wss://voice.invalid/v1/realtime',
  serviceCode:'mock-model',token:sample,voice:'mock',logSessions:true
}),{mode:0o600})
const guard=`
import {Socket} from 'node:net'
import {registerHooks} from 'node:module'
import {EventEmitter} from 'node:events'
Socket.prototype.connect=()=>{throw Error('测试禁止外连')}
globalThis.fetch=async(url,options)=>{
  if(url!=='https://voice.invalid/v1/realtime/client_secrets'||options.headers.Authorization!=='Bearer test-'+'A'.repeat(32)||
    JSON.parse(options.body).service_code!=='mock-model'||options.body.includes('test-')) throw Error('模拟鉴权失败')
  return {ok:true,json:async()=>({client_secret:{value:'local-test'}})}
}
const phrases=['林晚','选林晚，长发，职业产品经理','选江屿']
globalThis.LocalSocket=class extends EventEmitter{
  static OPEN=1
  readyState=1
  bufferedAmount=0
  samples=0
  audible=0
  constructor(url){
    super()
    if(url!=='wss://voice.invalid/v1/realtime?token=local-test')throw Error('模拟地址错误')
    this.receive('session.created')
  }
  receive(type,extra={}){
    queueMicrotask(()=>this.emit('message',Buffer.from(JSON.stringify({type,...extra})),false))
  }
  send(raw){
    const message=JSON.parse(raw)
    if(message.type==='session.update'){
      if(this.transcribing) setTimeout(()=>this.receive('session.updated',{ready:true}),1200)
      else this.receive('session.updated',{ready:true})
    }else if(message.type==='input_media.start'){
      this.receive('input_media.started')
    }else if(message.type==='input_audio_buffer.append'){
      const bytes=Buffer.from(message.audio,'base64')
      if(bytes.length!==640||message.start_sample!==this.samples) throw Error('模拟语音帧不连续')
      this.samples+=320
      let signal=false
      for(let i=0;i<bytes.length;i+=2)if(Math.abs(bytes.readInt16LE(i))>400) signal=true
      if(signal){
        if(!this.transcribing) throw Error('语音指令不应进入主持人通道')
        this.audible++
      }
      if(!signal&&this.audible>=8&&!this.returned){
        this.returned=true
        const text=phrases.shift()
        if(!text) throw Error('收到多余的识别请求')
        this.receive('input_audio_transcription.finalized',{
          item_id:'fragment-1',sequence:1,record:{current:{text,rejected:false}}
        })
      }
    }
  }
  close(){
    this.readyState=3
    this.emit('close',1000)
  }
}
registerHooks({resolve(id,context,next){
  if(id==='ws'&&context.parentURL.endsWith('/asr.mjs'))
    return {shortCircuit:true,url:'data:text/javascript,export class WebSocket extends globalThis.LocalSocket {transcribing=true}'}
  if(id==='ws'&&context.parentURL.endsWith('/realtime.mjs'))
    return {shortCircuit:true,url:'data:text/javascript,export const WebSocket=globalThis.LocalSocket'}
  return next(id,context)
}})
`
const server=spawn(bundled?app+'MacOS/node':process.execPath,[
  '--import','data:text/javascript,'+encodeURIComponent(guard),'--import',resolve('work/clock7.mjs'),
  bundled?app+'Resources/game/server.mjs':'work/v7/server.mjs'
],{env:{...env,PORT:'0',ORBIT_VOICE_CONFIG:voiceConfig}})
server.stderr.on('data',data=>console.error(String(data)))
const url=String((await once(server.stdout,'data',{signal:AbortSignal.timeout(8000)}))[0]).trim()
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/#host=/)
const chrome=spawn(browserPath,[
  '--headless','--disable-extensions','--no-proxy-server','--use-mock-keychain','--password-store=basic',
  '--disable-default-apps','--disable-background-networking','--disable-sync','--disable-component-update',
  '--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--use-fake-device-for-media-stream','--remote-debugging-pipe','--mute-audio','--user-data-dir='+dir+'/profile'
],{env,stdio:['ignore','ignore','ignore','pipe','pipe']})
function simulateMicrophone(){
  window.dictations=[]
  window.firstSpeechEnded=0
  window.firstAsrReady=0
  window.WebSocket=class extends WebSocket{
    constructor(...args){
      super(...args)
      if(new URL(this.url).pathname==='/asr') this.addEventListener('message',event=>{
        if(!window.firstAsrReady&&JSON.parse(event.data).ready===true) window.firstAsrReady=performance.now()
      })
    }
  }
  navigator.mediaDevices.getUserMedia=async constraints=>{
    if(!constraints.audio||constraints.video) throw Error('测试仅允许模拟音轨')
    const audio=new AudioContext()
    const output=audio.createMediaStreamDestination()
    const wave=audio.createOscillator(),gain=audio.createGain()
    wave.frequency.value=440
    gain.gain.value=.25
    wave.connect(gain).connect(output)
    await audio.resume()
    if(!window.dictations.length) wave.onended=()=>{window.firstSpeechEnded=performance.now()}
    wave.start(audio.currentTime+.12)
    wave.stop(audio.currentTime+.72)
    const track=output.stream.getAudioTracks()[0]
    window.dictations.push({audio,track})
    const release=track.stop.bind(track)
    track.stop=()=>{release();audio.close()}
    return output.stream
  }
}
const errors=[]
const callbacks=new Map()
let serial=0,buffer=''
chrome.stdio[4].setEncoding('utf8')
chrome.stdio[4].on('data',chunk=>{
  buffer+=chunk
  const items=buffer.split('\0')
  buffer=items.pop()
  for(const line of items){
    const msg=JSON.parse(line)
    if(msg.id){
      callbacks.get(msg.id)(msg.result||msg.error)
      callbacks.delete(msg.id)
    }
    if(msg.method==='Network.requestWillBeSent'&&!/^(?:http:\/\/127\.0\.0\.1:|data:|blob:)/.test(msg.params.request.url)) errors.push('意外网络请求')
    if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text)
  }
})
function call(method,params={},sessionId){
  return new Promise(resolve=>{
    callbacks.set(++serial,resolve)
    chrome.stdio[3].write(JSON.stringify({id:serial,method,params,sessionId})+'\0')
  })
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function page(address,name,width,height){
  const {targetId}=await call('Target.createTarget',{url:'about:blank'})
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true})
  const run=async expression=>{
    const result=await call('Runtime.evaluate',{expression,awaitPromise:true,userGesture:true,returnByValue:true},sessionId)
    if(result.exceptionDetails) throw Error(result.exceptionDetails.exception.description)
    return result.result.value
  }
  const capture=async file=>{
    await delay(200)
    const {data}=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true},sessionId)
    writeFileSync('work/test7-'+file+'.png',Buffer.from(data,'base64'))
    assert(await run('document.documentElement.scrollWidth<=innerWidth'))
  }
  await call('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<500,deviceScaleFactor:1},sessionId)
  await call('Runtime.enable',{},sessionId)
  await call('Page.enable',{},sessionId)
  await call('Network.enable',{},sessionId)
  await call('Network.setBlockedURLs',{urls:['https://*','wss://*']},sessionId)
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+simulateMicrophone.toString()+')()'},sessionId)
  await call('Page.navigate',{url:address},sessionId)
  await delay(550)
  const resize=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<500,deviceScaleFactor:1},sessionId)
  const click=async(action,id)=>{await run(`document.querySelector('[data-do="${action}"]${id==null?'':'[data-id="'+id+'"]'}').click()`);await delay(125)}
  return {run,capture,resize,click}
}
const timer=setTimeout(()=>{chrome.kill();server.kill();process.exit(1)},135000)
try{
 const {run,capture,resize,click}=await page(url,'小夏',1366,840)
 await delay(380)
 const homeReady=`!!document.querySelector('#home-api[data-state=ready]')?.textContent.includes('语音服务')`
 for(let check=0;check<80&&!await run(homeReady);check++) await delay(100)
 assert(await run(homeReady),'登录前应显示语音服务已就绪')
 assert.equal(await run('window.dictations.length'),0,'首页连接不能打开麦克风')
 assert.equal(await run('document.title'),'Life Orbit')
 assert.equal(await run("document.querySelector('h1').textContent"),'Life Orbit')
 await capture('home')
 await resize(375,812)
 await capture('home-mobile')
 await resize(1366,840)
 await click('begin')
 const dictate=(action,scope='')=>run(`document.querySelector('${scope} [data-dictate="${action}"]').click()`)
 async function verifyVoiceDisconnected(){
   assert.equal(await run(`document.querySelector('[data-do=listen]')?.textContent.trim()`),'加入同桌语音')
   assert.equal(await run(`document.querySelectorAll('[data-do=mic]').length`),0)
 }
 async function recognized(expected,count,label){
   for(let check=0;check<140;check++){
     if(await run(`window.dictations.length===${count}&&window.dictations.every(({track})=>track.readyState==='ended')&&(${expected})`))return
     await delay(100)
   }
   throw Error(label+' 语音验证超时 '+await run(`[...document.querySelectorAll('.dictation-status,#toast')].map(item=>item.textContent).join(' ')`))
 }
 await dictate('start')
 assert.equal(await run('window.dictations.length'),0)
 await capture('consent')
 await dictate('allow')
 await recognized(`document.querySelector("#name").value==="林晚"`,1,'昵称')
 assert(await run('window.firstSpeechEnded>0&&window.firstSpeechEnded<window.firstAsrReady'),'首句模拟语音应在识别接口就绪前说完')
 assert.equal(await run('document.querySelector("#name").value'),'林晚')
 await click('enter')
 await click('offline')
 await delay(300)
 await verifyVoiceDisconnected()
 await click('shuffle')
 await click('gender',1)
 const select=async (key,id)=>{
   const field=`document.querySelector('[data-profile="${key}"]')`
   const current=await run(field+'.dataset.id')
   await run(field+'.click()')
   const option=`document.querySelector('.catalog-grid [data-id="${id}"]')`
   assert.equal(await run('document.querySelectorAll(".catalog-grid button").length'),key==='career'?120:144)
   assert.equal(await run('document.querySelectorAll(".catalog-tabs button").length'),12)
   const group=await run(option+'.dataset.group')
   await click('category',group)
   assert.equal(await run(field+'.dataset.id'),current)
   assert(await run(option+'.offsetWidth>0'))
   assert(await run(`[...document.querySelectorAll('.catalog-grid button:not([hidden])')].every(choice=>choice.dataset.group==='${group}')`))
   if(key==='career'&&id===116) await capture('career-catalog')
   if(key==='dream'&&id===124){
     await capture('dream-catalog')
     await resize(390,844)
     await click('category',-1)
     assert(await run('document.querySelectorAll(".catalog-grid button[data-large]:not([hidden])").length===33&&!document.querySelector(".catalog-grid button:not([data-large]):not([hidden])")'))
     assert(await run(option+'.offsetWidth>0'))
     assert(await run('document.querySelector(".catalog-grid").scrollWidth<=document.querySelector(".catalog-grid").clientWidth'))
     await capture('dream-catalog-mobile')
     await resize(1366,840)
   }
   await run(option+'.click()')
   await delay(220)
   assert.equal(await run(field+'.dataset.id'),String(id))
   assert(await run('!document.getElementById("modal").open'))
 }
 const product=116
 await select('career',0)
 await dictate('start','#profile-commands')
 await recognized(`document.querySelector('[data-profile="career"]').textContent.includes('产品经理')&&document.querySelector('.audition img').src.endsWith('02a.webp')`,2,'主角与职业')
 await verifyVoiceDisconnected()
 await capture('voice')
 await select('career',product)
 await select('dream',120)
 assert(await run(`document.querySelector('[data-profile="dream"]').textContent.includes("环球旅行")&&document.querySelector('[data-profile="dream"]').textContent.includes("800,000")`))
 await select('dream',124)
 assert(await run(`document.querySelector('[data-profile="dream"]').textContent.includes("3,000,000")&&document.querySelector('.identity-page').textContent.includes("供餐基金")`))
 assert.equal(await run('document.querySelectorAll(".difficulty-picker button").length'),5)
 for(const level of [5,1,4,2,3]){
   await click('difficulty',level)
   assert.equal(await run('document.querySelector(".difficulty-picker [aria-pressed=true]").dataset.id'),String(level))
 }
 assert(await run('document.querySelector(".briefing").textContent.includes("7,501")'))
 await click('book')
 assert(await run('["10,000","7,500","2,500","40,000","20,000"].every(amount=>document.querySelector(".statement").textContent.includes(amount))'))
 await capture('statement')
 await resize(390,844)
 await capture('statement-mobile')
 await resize(1366,840)
 await click('close')
 await select('dream',119)
 const selectedDuration='document.querySelector("[data-do=duration][aria-pressed=true]")?.dataset.id'
 assert.deepEqual(await run('[...document.querySelectorAll("[data-do=duration]")].map(button=>parseInt(button.textContent,10))'),[16,24,40,60,90])
 assert.equal(await run(selectedDuration),'2')
 await click('duration',1)
 assert.equal(await run(selectedDuration),'1')
 await run("document.querySelector('[data-size=\"3\"]').click()")
 await delay(200)
 await click('cast')
 assert.equal(await run("document.querySelectorAll('button.person').length"),12)
 await dictate('start','#cast-commands')
 await recognized(`document.getElementById('actor-name').textContent==='江屿'`,3,'选角')
 await verifyVoiceDisconnected()
 await capture('voice-cast')
 await run("for(const selector of ['.person','.tint:nth-child(2)','.length:nth-child(2)'])document.querySelector(selector).click()")
 await delay(500)
 await capture('cast')
 await resize(390,844)
 await capture('cast-mobile')
 await run('document.querySelector("#confirm-cast").click()')
 await delay(280)
 assert(await run('document.querySelector(".audition img").src.endsWith("01a.webp")'))
 await capture('lobby-mobile')
 await resize(1366,850)
 await capture('lobby')
 await click('start')
 await capture('tutorial-choice')
 await click('learn')
 await capture('tutorial-balance')
 await click('tutorial-next')
 await capture('tutorial-board')
 await click('tutorial-prev')
 assert(await run('document.querySelector(".tutorial-ledger")!==null'))
 await click('tutorial-next')
 await click('tutorial-next')
 await capture('tutorial-dice')
 await click('tutorial-next')
 await capture('tutorial-energy')
 await click('finish-tutorial')
 await delay(880)
 await capture('board')
 await resize(1280,720)
 await capture('laptop')
 await resize(390,844)
 await capture('mobile')
 await click('map')
 assert(await run("!!document.querySelector('#large-map .orbit-drawing')"))
 await capture('map')
 await resize(1366,850)
 await capture('map-desktop')
 await resize(390,844)
 await click('close')
 await click('roll')
 await delay(2680)
 assert(await run("document.querySelector('.type-tag').innerText.includes('结算日')"))
 assert(!await run("document.querySelector('.settlement').innerText.includes('掷骰补精力')"))
 await capture('settlement-mobile')
 assert(!await run("document.querySelector('#phrase,[data-purpose=phrase]')!==null"))
 assert(await run("document.querySelector('[data-do=choose][data-id=\"0\"]')?.disabled===false"))
 await verifyVoiceDisconnected()
 await click('choose',0)
 await delay(650)
 assert(await run("document.querySelector('.type-tag').innerText.includes('慈善')"))
 assert.equal(await run('window.dictations.length'),3,'点击结算不应调用语音识别')
 assert.equal(await run("document.querySelectorAll('.choice').length"),3)
 assert(await run("document.querySelectorAll('.choice')[1].innerText.includes('精力')"))
 await capture('charity-mobile')
 await resize(1366,850)
 await capture('charity')
 await click('choose',1)
 await click('album')
 assert(await run("document.querySelector('.memory-text').innerText.includes('社区募捐')"))
 await click('close')
 await click('draws')
 assert.equal(await run("document.querySelectorAll('.draw-entry').length"),2)
 await click('close')
 for(let check=0;check<80&&!await run("!!document.querySelector('[data-do=roll]')");check++) await delay(250)
 await click('roll')
 await delay(1200)
 assert(await run("document.querySelector('.draw-call').textContent.includes('伴侣')"))
 await click('draw')
 await delay(1700)
 assert(await run("!!document.querySelector('.encounter')"))
 await capture('companion')
 await resize(390,844)
 await capture('companion-mobile')
 await click('choose',2)
 await click('draws')
 assert.equal(await run("document.querySelectorAll('.draw-entry').length"),3)
 await run("document.querySelector('.draw-entry summary').click()")
 assert(await run("document.querySelector('.draw-entry').textContent.includes('暂不参加')"))
 await capture('history-mobile')
 await click('close')
 await resize(1366,850)
 for(let i=0;i<7;i++){server.kill('SIGUSR2');await delay(650)}
 await click('replay')
 await select('career',3)
 await select('dream',1)
 await click('start')
 await click('skip-tutorial')
 await delay(500)
 await resize(390,844)
 await click('roll')
 await delay(1100)
 await capture('fee-mobile')
 await resize(1366,850)
 assert(await run("document.querySelector('.type-tag').innerText.includes('机会')"))
 await capture('fee')
 await click('choose',0)
 await capture('pack')
 await resize(390,844)
 await capture('pack-mobile')
 await resize(1366,850)
 assert(await run("!!document.querySelector('button[data-do=draw]')"))
 await click('draw')
 await capture('shuffle')
 await capture('flip')
 await delay(1130)
 await capture('deal')
 await click('partners')
 await click('partner')
 await capture('invite')
 await click('propose')
 await delay(450)
 await click('book')
 await capture('ledger')
 await click('close')
 await click('album')
 await capture('album')
 await click('close')
 for(let i=0;i<7;i++){
   server.kill('SIGUSR2')
   await delay(650)
 }
 assert(await run("!!document.querySelector('.ending')"))
 await capture('ending')
 await click('replay')
 assert(await run('!!document.querySelector(".lobby")'))
 assert(await run('document.querySelector(".audition img").src.endsWith("01a.webp")'))
 await select('career',product)
 await click('start')
 await click('skip-tutorial')
 await click('roll')
 await delay(1000)
 assert.equal(await run("document.querySelectorAll('.fee-options .choice')[1].querySelector('b').textContent"),'投资')
 assert(!await run("document.querySelector('.fee-options').innerText.includes('股票交易')"))
 await click('choose',1)
 await click('draw')
 await delay(1800)
 assert.equal(await run("document.querySelectorAll('[data-do=quote]').length"),0)
 assert(await run("document.querySelector('.stock-position').innerText.includes('我持有 0 手')"))
 await click('more')
 assert(await run("document.querySelector('[data-do=trade]').textContent.includes('3,600')"))
 await capture('stock')
 await resize(390,844)
 await capture('stock-mobile')
 await run("const input=document.querySelector('#lots');input.value='9999';input.dispatchEvent(new Event('input',{bubbles:true}))")
 assert(await run("document.querySelector('[data-do=trade]').disabled"))
 await click('all-lots')
 await click('less')
 assert.equal(await run("document.querySelector('#lots').value"),'4')
 await click('trade')
 await click('book')
 assert(await run("document.querySelector('.statement').textContent.includes('400 股')"))
 assert(await run("document.querySelector('.portfolio').textContent.includes('星桥智造')"))
 await capture('stock-book')
 await click('close')
 assert.deepEqual(errors,[])
 console.log('本地浏览器完整流程通过')
}finally{
 clearTimeout(timer)
 const stopped=once(chrome,'close')
 chrome.kill()
 server.kill()
 await stopped
 rmSync(dir,{recursive:true,maxRetries:5})
 if(errors.length)console.error(errors)
}
