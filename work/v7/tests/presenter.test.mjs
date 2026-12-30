import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {setTimeout as pause} from 'node:timers/promises'
import {WebSocket} from 'ws'

const sample='test-'+'A'.repeat(32)
const replacement='test-'+'B'.repeat(32)
const platformPrefix='sess_localProbe_',modelPrefix='model_localProbe_'
const jpeg=Buffer.from('ffd8ffc0000b080001000101011100ffda0008010100003f0000ffd9','hex')
const simulation=`
import {registerHooks,syncBuiltinESMExports} from 'node:module'
import {EventEmitter} from 'node:events'
import {Socket} from 'node:net'
import crypto from 'node:crypto'
Socket.prototype.connect=function(){throw Error('禁止外部连接')}
if(process.env.MODE==='phase'){
  const roll=crypto.randomInt,clock=Date.now
  crypto.randomInt=(...args)=>args[0]===1&&args[1]===7?4:roll(...args)
  syncBuiltinESMExports()
  process.on('SIGUSR2',()=>{Date.now=()=>clock()+100*60000})
}
let limitedRequests=process.env.MODE==='retry'?2:0
let platformSequence=0,modelSequence=0
globalThis.fetch=async(url,options)=>{
  const auth=options.headers.Authorization
  if(url!=='https://voice.invalid/v1/realtime/client_secrets'||options.redirect!=='error'||
    !/^Bearer test-(A{32}|B{32})$/.test(auth)||JSON.parse(options.body).service_code!=='mock-model'||
    options.body.includes('test-')) throw Error('模拟鉴权失败')
  process.send('request')
  if(process.env.MODE==='fail'||limitedRequests>0){
    if(limitedRequests) limitedRequests--
    return {ok:false,status:429}
  }
  if(process.env.MODE==='slow') await new Promise(resolve=>setTimeout(resolve,180))
  const session_id='${platformPrefix}'+(++platformSequence)
  return {ok:true,json:async()=>({session_id,client_secret:{value:'test-session'}})}
}
globalThis.LocalSocket=class extends EventEmitter{
  static CONNECTING=0
  static OPEN=1
  readyState=1
  bufferedAmount=0
  constructor(url,options){
    super()
    if(url!=='wss://voice.invalid/v1/realtime?token=test-session'||options.followRedirects!==false)
      throw Error('模拟会话地址错误')
    process.send('open')
    this.receive('session.created',{session_id:'${modelPrefix}'+(++modelSequence)})
  }
  receive(type,data={}){
    queueMicrotask(()=>this.emit('message',Buffer.from(JSON.stringify({type,...data})),false))
  }
  send(raw){
    const message=JSON.parse(raw)
    if(message.type==='session.update'){
      this.asr??=!message.session.tools&&!message.session.video_enabled
      if(this.asr) process.send('asr-configured')
      else if(message.session.tools) process.send('configured')
      const accept=()=>this.receive('session.updated',{ready:true})
      if(process.env.MODE==='handshake'&&!this.asr) process.once('message',accept)
      else accept()
    }
    if(message.type==='input_media.start'){
      process.send(this.asr?'asr-start':'media-start')
      this.receive('input_media.started')
      if(!this.asr) this.receive('response.tool.call',{name:'read_board',call_id:'mock'})
    }
    if(message.type==='input_video_frame.append'){
      process.send('image')
      process.send({jpeg:message.jpeg})
    }
    if(message.type==='tool.result') process.send({board:message.result})
    if(message.type==='input_audio_buffer.append'){
      if(!this.asr&&!this.sentAudio){
        this.sentAudio=true
        process.send('presenter-audio')
      }
      const block=Buffer.from(message.audio,'base64')
      if(!block.some(Boolean)) return
      if(!this.asr){
        if(process.env.MODE==='question'&&block.every(byte=>byte===42)) return process.send('direct-audio')
        return process.send('microphone')
      }
      const text='私人指令'+block[0]
      this.receive('input_audio_transcription.finalized',{sequence:1,item_id:'mock',record:{current:{text}}})
    }
  }
  close(){
    this.readyState=3
    if(this.asr) process.send('asr-closed')
    process.send('closed')
    this.emit('close',1000)
  }
}
registerHooks({resolve(id,context,next){
  if(id==='ws'&&(context.parentURL.endsWith('/realtime.mjs')||context.parentURL.endsWith('/asr.mjs')))
    return {shortCircuit:true,url:'data:text/javascript,export const WebSocket=globalThis.LocalSocket'}
  return next(id,context)
}})
await import('./server.mjs')
`
async function until(check){
  const deadline=Date.now()+4000
  while(Date.now()<deadline){
    const result=check()
    if(result) return result
    await pause(10)
  }
  throw Error('等待本机模拟消息超时')
}

function checkSessions(home,expected,{active=false}={}){
  const folder=join(home,'Library','Logs','LifeOrbit')
  const files=readdirSync(folder).filter(name=>/^小星会话-\d{4}-\d\d-\d\d\.csv$/.test(name)).sort()
  const timestamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?[+-]\d\d:\d\d$/
  const rows=files.flatMap(file=>{
    const content=readFileSync(join(folder,file),'utf8')
    const privateData=[sample,replacement,'test-session','voice.invalid','mock-model','模拟房主','模拟访客','模拟同行者','私人指令','input_audio_transcription']
    assert(!privateData.some(value=>content.includes(value)),'会话文件不可包含密钥、临时凭证、玩家昵称或转写内容')
    const [header,...lines]=content.trimEnd().split(/\r?\n/)
    assert.equal(header,'\uFEFF开始时间,结束时间,平台会话ID,模型会话ID,错误码')
    return lines.map(line=>{
      const columns=line.split(',')
      assert.equal(columns.length,5)
      const [start]=columns
      assert.match(start,timestamp)
      assert(Number.isFinite(Date.parse(start)))
      assert.equal(file,'小星会话-'+start.slice(0,10)+'.csv')
      return columns
    })
  })
  assert.equal(rows.length,expected.length,'每次连接或失败仅记录一行')
  rows.forEach(([start,end,platform,model,errors],index)=>{
    if(active&&index===rows.length-1) assert.equal(end,'')
    else{
      assert.match(end,timestamp)
      assert(Date.parse(end)>=Date.parse(start))
    }
    const attempt=expected[index]
    if(typeof attempt==='number'){
      assert.equal(platform,platformPrefix+attempt)
      assert.equal(model,modelPrefix+attempt)
      assert.equal(errors,'')
    }else{
      assert.equal(platform,'')
      assert.equal(model,'')
      assert(errors.split('|').includes(attempt))
    }
  })
}

async function localGame(context,mode='pipe'){
  const home=mkdtempSync(join(tmpdir(),'orbit-presenter-'))
  const env={PORT:'0',HOME:home,QR_HELPER:'unused',MODE:mode,ORBIT_VOICE_CONFIG:join(home,'voice.json')}
  function writeConfig(token){
    writeFileSync(env.ORBIT_VOICE_CONFIG,JSON.stringify({
      adapter:'realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',url:'wss://voice.invalid/v1/realtime',
      serviceCode:'mock-model',token,voice:'mock',logSessions:true
    }),{mode:0o600})
  }
  if(mode==='file'||mode==='phase'||mode==='question') writeConfig(sample)
  const child=spawn(process.execPath,['--input-type=module','--eval',simulation],{
    cwd:new URL('../',import.meta.url),env,stdio:['pipe','pipe','pipe','ipc']
  })
  const events=[],clients=[]
  let leaked=false
  function inspect(bytes){
    const text=bytes.toString()
    leaked ||= [sample,replacement,'test-session','voice.invalid','mock-model',platformPrefix,modelPrefix].some(value=>text.includes(value))
  }
  child.stderr.on('data',inspect)
  child.stdout.on('data',inspect)
  child.on('message',event=>events.push(event))
  async function shutdown(){
    if(child.exitCode===null&&child.signalCode===null){
      const exited=once(child,'exit')
      child.stdin.end()
      await exited
    }
  }
  context.after(async()=>{
    for(const client of clients) client.terminate()
    await shutdown()
    rmSync(home,{force:true,recursive:true})
    assert.equal(leaked,false,'客户端及控制台不可包含语音配置、会话凭证或会话编号')
    assert(!events.includes('microphone'),'入座不可自动转发麦克风')
  })
  const lines=createInterface({input:child.stdout})
  const [line]=await once(lines,'line',{signal:AbortSignal.timeout(8000)})
  const {origin,hash}=new URL(line)
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const host=hash.slice('#host='.length)
  function load(value=sample){
    writeConfig(value)
    child.stdin.write('reload\n')
  }
  async function connect(path='/live'){
    const socket=new WebSocket(origin.replace('http','ws')+path,{origin})
    clients.push(socket)
    const inbox=[]
    socket.on('message',(bytes,binary)=>{
      inspect(bytes)
      assert(!binary,'私人语音和画面不可转发给其他玩家')
      inbox.push(JSON.parse(bytes.toString()))
    })
    await once(socket,'open')
    function expect(action,match){
      const start=action?inbox.length:0
      if(action) socket.send(JSON.stringify(action))
      return until(()=>inbox.slice(start).find(match))
    }
    return {socket,inbox,expect,state:async(action,match=()=>true)=>
      (await expect(action,data=>data.state&&match(data.state))).state}
  }
  return {connect,events,origin,enter:{type:'enter',name:'模拟房主',host},resume:{type:'resume',host},
    shutdown,checkSessions:(expected,options)=>checkSessions(home,expected,options),
    acceptSession:()=>child.send('accept'),
    finishGame:()=>child.kill('SIGUSR2'),
    load,count:event=>events.filter(item=>item===event).length}
}

function assertStandby(game,connections=1){
  assert.equal(game.count('request'),connections+game.count('asr-configured'))
  assert.equal(game.count('open'),connections+game.count('asr-configured'))
  assert.equal(game.count('configured'),connections)
  assert.equal(game.count('media-start'),0)
  assert.equal(game.count('presenter-audio'),0)
  assert.equal(game.count('image'),0)
  assert(!game.events.some(event=>event.board))
}

const tutorial=(action,step='choose')=>({type:'tutorial',action,step})
async function startWithoutLesson(host,...guests){
  const waiting=await host.state({type:'start'},state=>state.tutorial)
  assert.deepEqual(Object.values(waiting.tutorial),Array(1+guests.length).fill('choose'))
  const skip=tutorial('skip-tutorial')
  for(const [index,guest] of guests.entries()){
    await guest.state(skip,state=>state.tutorial&&Object.values(state.tutorial).filter(status=>status==='skipped').length===index+1)
  }
  return host.state(skip,state=>state.phase==='playing')
}

test('启动读取配置即待命，入座后复用连接并匿名提供棋盘，断线恢复一次，关停后同房不复连',async context=>{
  const game=await localGame(context,'file')
  await until(()=>game.count('configured')===1)
  const first=await game.connect()
  const ready=await first.expect(game.resume,data=>data.home&&data.presenterState==='ready')
  assert(ready.useRealtime&&!ready.state&&!ready.key)
  await pause(70)
  assertStandby(game)
  game.checkSessions([1],{active:true})
  const state=await first.state(game.enter,data=>data.presenterState==='online')
  assert(state.configured&&state.useRealtime&&state.shareBoard)
  assert(!state.toPresenter&&!state.players[0].mic&&!state.players[0].listening)
  await until(()=>game.count('presenter-audio')===1)
  assert.equal(game.count('media-start'),1)
  assert.equal(game.count('open'),1)
  const {board}=await until(()=>game.events.find(item=>item.board))
  assert.equal(board.difficulty,3)
  assert.equal(board.players[0].flow,'普通')
  assert.equal(board.players[0].seat,1)
  assert.doesNotMatch(JSON.stringify(board),/模拟房主|salary|history|spouse|draws|test-[AB]{32}|voice\.invalid|mock-model/)
  first.socket.send(jpeg)
  first.socket.send(Buffer.alloc(1280,1))
  game.load()
  await pause(70)
  assert.equal(game.count('request'),1)
  assert.equal(game.count('image'),0)
  first.socket.close()
  await until(()=>game.count('closed')===1)
  const second=await game.connect()
  await second.state(game.resume,data=>data.presenterState==='online')
  assert.equal(game.count('request'),2)
  game.checkSessions([1,2],{active:true})
  await second.state({type:'presenter',enable:false},data=>data.presenterState==='offline'&&!data.shareBoard)
  game.checkSessions([1,2])
  second.socket.close()
  const third=await game.connect()
  const resumed=await third.state(game.resume)
  assert.equal(resumed.presenterState,'offline')
  game.load(replacement)
  await pause(70)
  assert.equal(game.count('request'),2)
  await third.state({type:'presenter',enable:true,board:false},data=>data.presenterState==='online'&&!data.shareBoard)
  await third.expect({type:'leave'},data=>data.ended)
  await until(()=>game.count('closed')===3)
  game.checkSessions([1,2,3])
  const fourth=await game.connect()
  await fourth.state(game.enter,data=>data.presenterState==='online'&&data.shareBoard)
  assert.equal(game.count('request'),4)
  game.checkSessions([1,2,3,4],{active:true})
  await game.shutdown()
  game.checkSessions([1,2,3,4])
})

test('首页握手完成前只显示连接中，同一页面收到就绪状态，换配置仅重连一次',async context=>{
  const game=await localGame(context,'handshake')
  const host=await game.connect()
  const offline=await host.expect(game.resume,data=>data.home)
  assert.equal(offline.presenterState,'offline')
  assert.equal(offline.useRealtime,false)
  game.load()
  await until(()=>game.count('configured')===1)
  const pending=await host.expect(game.resume,data=>data.home)
  assert.equal(pending.presenterState,'connecting')
  assert(pending.useRealtime)
  assertStandby(game)
  game.acceptSession()
  const ready=await host.expect(null,data=>data.home&&data.presenterState==='ready')
  assert(ready.useRealtime)
  assertStandby(game)
  game.load()
  game.load(replacement)
  await until(()=>game.count('configured')===2&&game.count('closed')===1)
  game.acceptSession()
  await until(()=>host.inbox.filter(data=>data.home&&data.presenterState==='ready').length===2)
  assertStandby(game,2)
  await host.state(game.enter,state=>state.presenterState==='online')
  await until(()=>game.count('media-start')===1)
  assert.equal(game.count('request'),2)
  assert.equal(game.count('open'),2)
})

test('入座后配置即连接，只有房主能调难度和共享棋盘，历史只回本人',async context=>{
  const game=await localGame(context)
  const host=await game.connect()
  const waiting=await host.state(game.enter)
  assert(!waiting.configured)
  assert.equal(waiting.difficulty,3)
  game.load()
  await host.state(null,state=>state.presenterState==='online')
  await host.state({type:'difficulty',difficulty:5},state=>state.difficulty===5)
  const join=new URL(host.inbox.find(item=>item.invite).invite.local).hash.slice('#join='.length)
  const guest=await game.connect()
  const joined=await guest.state({type:'enter',name:'模拟访客',join})
  assert.equal(joined.difficulty,5)
  assert(!('salary' in joined.players[0]))
  for(const action of [{type:'difficulty',difficulty:1},{type:'presenter',enable:false}]){
    const denied=await guest.expect(action,data=>data.error)
    assert.match(denied.error,/仅限房主/)
  }
  for(const difficulty of [0,6,2.5,'3',undefined])
    await host.expect({type:'difficulty',difficulty},data=>data.error)
  const play=await startWithoutLesson(host,guest)
  assert.equal(play.difficulty,5)
  await host.expect({type:'difficulty',difficulty:1},data=>data.error)
  guest.socket.send(jpeg)
  await pause(50)
  assert.equal(game.count('image'),0)
  host.socket.send(jpeg)
  await until(()=>game.count('image')===1)
  const {round}=play
  let {event}=await host.state({type:'roll',round},state=>state.event)
  if(event.draw) event=(await host.state({type:'draw',round,eventId:event.id},state=>state.event?.drawn)).event
  const history=await host.expect({type:'drawHistory',seat:1},data=>data.drawHistory)
  assert.deepEqual(Object.keys(history),['drawHistory'])
  assert.equal(history.drawHistory.items[0].title,event.title)
  assert(!guest.inbox.some(data=>data.drawHistory))
  const other=await guest.expect({type:'drawHistory',seat:0},data=>data.drawHistory)
  assert.deepEqual(other,{drawHistory:{items:[],before:null,total:0}})
  await guest.expect({type:'drawHistory',before:0},data=>data.error)
  assert.equal(host.inbox.filter(data=>data.drawHistory).length,1)
  for(const file of ['voice.json','credentials.mjs','realtime.mjs']){
    const response=await fetch(game.origin+'/'+file)
    assert.equal(response.status,404)
    assert.equal(await response.text(),'')
  }
})

test('连接中停止，迟到的凭证不得发起语音会话',async context=>{
  const game=await localGame(context,'slow')
  const host=await game.connect()
  game.load()
  await until(()=>game.count('request')===1)
  await host.state(game.enter,state=>state.presenterState==='connecting')
  await host.state({type:'presenter',enable:false},state=>state.presenterState==='offline')
  await pause(240)
  assert.equal(game.count('request'),1)
  assert.equal(game.count('open'),0)
})

test('服务限流只给房主显示错误，不循环重试且可以正常开局',async context=>{
  const game=await localGame(context,'fail')
  const host=await game.connect()
  game.load()
  await until(()=>game.count('request')===1)
  const home=await host.expect(game.resume,data=>data.home&&data.presenterState==='error')
  assert(home.useRealtime)
  const failed=await host.state(game.enter,state=>state.presenterState==='error')
  assert.match(failed.presenterError,/429/)
  assert(!failed.shareBoard)
  const join=new URL(host.inbox.find(item=>item.invite).invite.local).hash.slice('#join='.length)
  const guest=await game.connect()
  const joined=await guest.state({type:'enter',name:'模拟访客',join})
  assert.equal(joined.presenterError,'')
  await startWithoutLesson(host,guest)
  assert.equal(game.count('request'),1)
})

test('限流后可重新载入同一份配置，房主手动重连成功后不重复申请且不影响教学',async context=>{
  const game=await localGame(context,'retry')
  const host=await game.connect()
  await host.state(game.enter)
  game.load()
  const first=await host.state(null,state=>state.presenterState==='error')
  assert.match(first.presenterError,/429/)
  assert.equal(game.count('request'),1)
  game.checkSessions(['HTTP_429'])
  const offset=host.inbox.length
  game.load()
  const repeated=await until(()=>host.inbox.slice(offset).find(data=>data.state?.presenterState==='error'))
  assert.match(repeated.state.presenterError,/429/)
  assert.equal(game.count('request'),2)
  assert.equal(game.count('open'),0)
  await host.state({type:'start'},state=>state.tutorial)
  await host.state(tutorial('learn'),state=>state.tutorial?.[0]===1)
  const online=await host.state({type:'presenter',retry:true},state=>state.presenterState==='online')
  assert.equal(online.presenterError,'')
  assert.equal(online.tutorial[0],1)
  assert(!online.toPresenter&&!online.players[0].mic)
  game.load()
  await pause(70)
  assert.equal(game.count('request'),3)
  assert.equal(game.count('open'),1)
  assert.equal(game.count('media-start'),1)
  game.checkSessions(['HTTP_429','HTTP_429',1],{active:true})
  await game.shutdown()
  game.checkSessions(['HTTP_429','HTTP_429',1])
})

function picture(width){
  const bytes=Buffer.from(jpeg)
  bytes.writeUInt16BE(width,9)
  return bytes
}
const frame=width=>Buffer.concat([Buffer.from([0x43,0x41,0x4d,1]),picture(width)])
const images=game=>game.events.filter(event=>event.jpeg).map(event=>event.jpeg)
const camera=(client,enable)=>client.expect({type:'camera',enable},reply=>reply.camera===enable)

async function table(game){
  const host=await game.connect()
  await host.state(game.enter,state=>state.presenterState==='online')
  const join=new URL(host.inbox.find(item=>item.invite).invite.local).hash.slice('#join='.length)
  const guest=await game.connect()
  await guest.state({type:'enter',join,name:'模拟同行者'})
  const key=client=>client.inbox.find(item=>item.key).key
  return {host,guest,owner:{host:game.enter.host,key:key(host)},visitor:{join,key:key(guest)}}
}

test('房主跳过后等同桌学完，教学进度仅本人可改，断线重连不丢进度，最后一人完成才补电脑并启动时钟',async context=>{
  const game=await localGame(context,'file')
  const {host,guest,visitor}=await table(game)
  await host.state({type:'target',target:3},state=>state.target===3)
  const waiting=await host.state({type:'start'},state=>state.tutorial)
  assert.deepEqual(waiting.tutorial,{0:'choose',1:'choose'})
  assert.equal(waiting.startedAt,0)
  await guest.state(tutorial('learn'),state=>state.tutorial?.[1]===1)
  const skipped=await host.state({...tutorial('skip-tutorial'),seat:1},state=>state.tutorial?.[0]==='skipped')
  assert.deepEqual(skipped.tutorial,{0:'skipped',1:1})
  assert.equal(skipped.phase,'waiting')
  assert.equal(skipped.players.length,2)
  assert.equal(skipped.deadline,0)
  await host.expect(tutorial('skip-tutorial'),data=>data.error)
  await guest.state(tutorial('tutorial-next',1),state=>state.tutorial?.[1]===2)
  await guest.expect(tutorial('tutorial-next',1),data=>data.error)
  await guest.expect(tutorial('finish-tutorial',2),data=>data.error)
  guest.socket.close()
  const disconnected=await host.state(null,state=>state.players[1]?.online===false)
  assert.equal(disconnected.phase,'waiting')
  assert.deepEqual(disconnected.tutorial,{0:'skipped',1:2})
  await host.expect({type:'start'},data=>data.error)
  const resumed=await game.connect()
  const restored=await resumed.state({type:'resume',...visitor})
  assert.deepEqual(restored.tutorial,disconnected.tutorial)
  assert.equal(restored.startedAt,0)
  for(const step of [2,3]){
    await resumed.state(tutorial('tutorial-next',step),state=>state.tutorial?.[1]===step+1)
  }
  const started=await resumed.state(tutorial('finish-tutorial',4),state=>state.phase==='playing')
  assert.equal(started.tutorial,undefined)
  assert.deepEqual(started.players.map(person=>person.bot),[false,false,true])
  assert(started.startedAt>0&&started.nextBell>started.startedAt)
  const synced=await host.state(null,state=>state.phase==='playing')
  assert.equal(synced.startedAt,started.startedAt)
  assert.equal(synced.round,1)
  await resumed.expect(tutorial('finish-tutorial',4),data=>data.error)
  assert.equal(game.count('request'),1)
})

test('默认一局 40 分钟，只有房主能在准备时选择五档时长或兼容的旧时长',async context=>{
  const game=await localGame(context,'file')
  const {host,guest}=await table(game)
  assert.equal((await host.state(null)).duration,40)
  assert.equal((await guest.state(null)).duration,40)
  const denied=await guest.expect({type:'duration',duration:24},reply=>reply.error)
  assert.match(denied.error,/仅限房主/)
  for(const duration of [16,24,40,60,90,105,115]){
    const waiting=await host.state({type:'duration',duration})
    assert.equal(waiting.duration,duration)
    await guest.state(null,state=>state.duration===duration)
  }
  for(const duration of [0,25,'40',undefined]){
    const invalid=await host.expect({type:'duration',duration},reply=>reply.error)
    assert.match(invalid.error,/时长/)
  }
  const play=await startWithoutLesson(host,guest)
  assert.equal(play.endsAt-play.startedAt,115*60000)
  await host.expect({type:'duration',duration:16},reply=>reply.error)
})

test('单独问小星不加入同桌，只有同意到停止之间的语音被转给主持人',async context=>{
  const game=await localGame(context,'question')
  const {host,guest}=await table(game)
  await guest.state({type:'voice',listening:true,mic:false},state=>state.players[1].listening)
  const frame=marker=>Buffer.concat([Buffer.from([0x58]),Buffer.alloc(1280,marker)])
  host.socket.send(frame(41))
  const open=await host.state({type:'address',direct:true,enable:true},state=>state.toPresenter)
  assert(!open.players[0].mic&&!open.players[0].listening)
  host.socket.send(frame(42))
  await until(()=>game.count('direct-audio')===2)
  await host.state({type:'address',enable:false},state=>!state.toPresenter)
  host.socket.send(frame(43))
  await pause(120)
  assert.equal(game.count('direct-audio'),2)
  assert(!guest.inbox.some(message=>message.state?.toPresenter))
  assert.equal(game.count('request'),1)
})

test('视频须各自开启，限频和尺寸按席位检查，画面不广播给同桌',async context=>{
  const game=await localGame(context,'file')
  const {host,guest,visitor}=await table(game)
  const third=await game.connect()
  await third.state({type:'enter',join:visitor.join,name:'第三席'})
  await host.state({type:'voice',listening:true,mic:false})
  await guest.state({type:'voice',listening:true,mic:false})
  guest.socket.send(frame(9))
  await host.expect({type:'camera',enable:true,seat:1},reply=>reply.camera===true)
  guest.socket.send(frame(10))
  host.socket.send(frame(321))
  await camera(third,true)
  third.socket.send(Buffer.alloc(48*1024+5,1).fill(Buffer.from([0x43,0x41,0x4d,1]),0,4))
  await pause(100)
  assert.deepEqual(images(game),[])
  assert(!guest.inbox.some(reply=>'camera' in reply))
  await camera(guest,true)
  guest.socket.send(frame(41))
  guest.socket.send(frame(42))
  await until(()=>images(game).length)
  third.socket.send(frame(43))
  assert.deepEqual(images(game),[picture(41).toString('base64')])
  await camera(guest,false)
  await until(()=>images(game).length===2)
  assert.deepEqual(images(game),[41,43].map(width=>picture(width).toString('base64')))
  const play=await startWithoutLesson(host,guest,third)
  assert(play.players.every(player=>!player.mic))
  host.socket.send(picture(640))
  await until(()=>images(game).length===3)
  assert.deepEqual(images(game),[41,43,640].map(width=>picture(width).toString('base64')))
  for(const client of [host,guest,third]){
    const replies=JSON.stringify(client.inbox)
    for(const data of images(game)) assert(!replies.includes(data))
  }
})

test('两位玩家独立提交视频。断线撤销待发帧，重连、关闭主持人和结束后不自动恢复',async context=>{
  const game=await localGame(context,'phase')
  const {host,guest,visitor}=await table(game)
  await camera(host,true)
  await camera(guest,true)
  host.socket.send(frame(24))
  await until(()=>images(game).length===1)
  guest.socket.send(frame(25))
  guest.socket.close()
  await host.state(null,state=>state.players[1]?.online===false)
  const resumed=await game.connect()
  await resumed.state({type:'resume',...visitor})
  resumed.socket.send(frame(26))
  await pause(1100)
  assert.deepEqual(images(game),[picture(24).toString('base64')])
  await camera(resumed,true)
  await host.state({type:'presenter',enable:false},state=>state.presenterState==='offline')
  await resumed.expect(null,reply=>reply.camera===false)
  assert(host.inbox.some(reply=>reply.camera===false))
  await host.state({type:'presenter',enable:true,board:false},state=>state.presenterState==='online')
  await camera(resumed,true)
  await startWithoutLesson(host,resumed)
  game.finishGame()
  await resumed.state(null,state=>state.phase==='finished')
  assert.equal(resumed.inbox.filter(reply=>reply.camera===false).length,2)
  await resumed.expect({type:'camera',enable:true},reply=>reply.camera===false)
  await host.state({type:'replay'},state=>state.phase==='waiting')
  resumed.socket.send(frame(27))
  await pause(100)
  assert.equal(images(game).length,1)
})

async function speech(game,purpose,auth,denied=false){
  const stream=await game.connect('/asr')
  const message=await stream.expect({type:'transcribe',consent:true,purpose,...auth},reply=>reply.ready||reply.error)
  if(denied) assert(message.error&&!message.ready)
  else assert.deepEqual(message,{ready:true})
  return stream
}
async function dictate(stream,marker){
  stream.socket.send(Buffer.alloc(1280,marker))
  const result=await stream.expect({type:'finish'},reply=>reply.text||reply.error)
  assert.deepEqual(result,{text:'私人指令'+marker})
}

test('昵称识别仅允许同意后的本机房主或持有效邀请的访客，撤销后关闭识别链路',async context=>{
  const game=await localGame(context,'file')
  await until(()=>game.count('configured')===1)
  const credentials={host:game.enter.host}
  for(const auth of [{},{host:'无效'},{join:'无效'},{...credentials,consent:false},{...credentials,consent:'true'}]){
    await speech(game,'name',auth,true)
  }
  assert.equal(game.count('request'),1)
  const name=await speech(game,'name',credentials)
  await dictate(name,11)
  assert.equal(game.count('asr-start'),1)
  assertStandby(game)
  const {host,visitor}=await table(game)
  await speech(game,'name',credentials,true)
  await speech(game,'name',{join:'无效'},true)
  const visitorName=await speech(game,'name',{join:visitor.join})
  visitorName.socket.close()
  await until(()=>game.count('asr-closed')===2)
  assert.equal(game.count('request'),3)
  await host.expect({type:'leave'},reply=>reply.ended)
  await speech(game,'name',{join:visitor.join},true)
  assert.equal(game.count('asr-configured'),2)
  assert.equal(game.count('asr-start'),1)
})

test('两席均未加入同桌语音也能私下选角，冒用凭证、重复识别和未授权请求不启动服务',async context=>{
  const game=await localGame(context,'file')
  const {host,guest,owner,visitor}=await table(game)
  for(const auth of [{host:owner.host},{join:visitor.join},{...owner,key:visitor.key},
    {...visitor,key:owner.key},{...visitor,consent:false},{...visitor,join:'无效'}]){
    await speech(game,'profile',auth,true)
  }
  await speech(game,'phrase',owner,true)
  await speech(game,'unsupported',visitor,true)
  assert.equal(game.count('request'),1)
  const voiceOff=()=>guest.inbox.filter(data=>data.state).at(-1).state.players.every(player=>!player.listening&&!player.mic)
  assert(voiceOff())
  const first=await speech(game,'profile',owner)
  const second=await speech(game,'profile',visitor)
  await speech(game,'profile',visitor,true)
  await Promise.all([dictate(first,21),dictate(second,22)])
  assert.equal(game.count('request'),3)
  assert.equal(game.count('asr-start'),2)
  assert(voiceOff())
  await until(()=>game.count('asr-closed')===2)
  await host.state({type:'presenter',enable:false},state=>state.presenterState==='offline')
  game.checkSessions([1,2,3])
  assert.doesNotMatch(JSON.stringify([host.inbox,guest.inbox,game.events]),/私人指令/)
  for(const file of ['asr.mjs','asr-channel.mjs']){
    const response=await fetch(game.origin+'/'+file)
    assert.equal(response.status,404)
  }
})

test('断线和入局撤销选角与昵称识别，结算日只需点击且拒绝旧口令识别',async context=>{
  const game=await localGame(context,'phase')
  const {host,guest,owner,visitor}=await table(game)
  const abandoned=await speech(game,'profile',visitor)
  guest.socket.close()
  await abandoned.expect(null,data=>data.error)
  await speech(game,'profile',visitor,true)
  const resumed=await game.connect()
  await resumed.state({type:'resume',...visitor})
  const profile=await speech(game,'profile',visitor)
  const name=await speech(game,'name',{join:visitor.join})
  const {round}=await startWithoutLesson(host,resumed)
  await profile.expect(null,data=>data.error)
  await name.expect(null,data=>data.error)
  await speech(game,'profile',owner,true)
  await speech(game,'name',{join:visitor.join},true)
  await until(()=>game.count('asr-closed')===3)
  const requests=game.count('request')
  const {event}=await host.state({type:'roll',round},state=>state.event?.kind==='结算日')
  assert(!('phrase' in event))
  const eventId=event.id
  await speech(game,'phrase',{...visitor,eventId},true)
  await speech(game,'phrase',{...owner,eventId:eventId+1},true)
  await speech(game,'phrase',{...owner,eventId},true)
  const settled=await host.state({type:'choose',round,eventId,index:0},state=>state.round!==round)
  assert.equal(settled.active,1)
  assert.equal(settled.event,null)
  await resumed.state(null,state=>state.round===settled.round&&state.active===1)
  await speech(game,'phrase',{...owner,eventId},true)
  assert.equal(game.count('request'),requests)
  assert.doesNotMatch(JSON.stringify([host.inbox,resumed.inbox]),/私人指令/)
})
