import {createServer} from 'node:http'
import {createInterface} from 'node:readline'
import {randomBytes} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {WebSocketServer,WebSocket} from 'ws'
import {toEnglish} from './english.js'
import {lines,guidance,sceneKey,reminder,ageCue,turnReaction} from './coach.mjs'
import {durations,defaultDuration} from './economy.mjs'
import {createSpeechChannel} from './asr-channel.mjs'
import {createLan} from './lan.mjs'
import {createWebPage,acceptsGzip} from './web-page.mjs'
import {readVoiceConfig} from './credentials.mjs'
import {createVoiceProvider} from './voice-provider.mjs'
import {friendAccess} from './access.mjs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const friendMode=!!process.env.ORBIT_FRIEND_ACCESS

let deckError=''
const {prepareTutorial,tutorialAction,startWhenReady,replay,act,tick,depart,view,player,maxPlayers,profile,careers,dreams,tracks,setDifficulty,drawHistory}=await import('./game.mjs').catch(error=>{
  if(!/^(?:[\u4e00-\u9fa5]+\.json|程序旁的「牌库」)/u.test(error.message)) throw error
  deckError=error.message
  return {}
})

const secret=()=>randomBytes(24).toString('base64url')
const hostKey=secret()
const files=new Map(Object.entries({'/':'index.html','/style.css':'style.css','/app.js':'app.js',
  ...Object.fromEntries(['language.js','english.js','english-ui.js','english-a.js','english-b.js','english-c.js','english-commands.js','english.css'].map(file=>['/'+file,file])),
  '/profile-commands.mjs':'profile-commands.mjs','/speech-input.js':'speech-input.js',
  '/camera.js':'camera.js','/camera.css':'camera.css',
  '/tutorial.js':'tutorial.js','/tutorial.css':'tutorial.css',
  '/coach.mjs':'coach.mjs','/coach.js':'coach.js','/coach.css':'coach.css',
  '/stage.js':'stage.js','/stage.css':'stage.css','/dictation.js':'dictation.js','/dictation.css':'dictation.css',
  '/journey.js':'journey.js','/journey.css':'journey.css','/economy.mjs':'economy.mjs',
  '/cast.js':'cast.js','/cast.css':'cast.css','/chapters.js':'chapters.js','/chapters.css':'chapters.css',
  '/deck.js':'deck.js','/deck.css':'deck.css','/table.css':'table.css','/horizon.svg':'horizon.svg','/table.js':'table.js','/board.js':'board.js','/board.css':'board.css','/voice.js':'voice.js','/cosmos.svg':'cosmos.svg',...Object.fromEntries([20,30,40,50].map(age=>['/age'+age+'.svg','age'+age+'.svg']))}).map(([path,name])=>
  [path,[readFileSync(new URL(name,import.meta.url)),{html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',svg:'image/svg+xml'}[name.split('.').pop()]]]))
const page=createWebPage(files)
const assets=[
  ['media',/^(plain|high|storm)\.webp$/],
  ['media/actors',/^(?:[0-9]|1[01])[012][ab]\.webp$/],
  ['media/tiles',/^(stair|summit|back|port|chance|mind)\.webp$/],
  ['media/scenes',/^(marriage|birth|adoption|divorce)\.mp4$/]
]
for(const [folder,allowed] of assets){
  const base=new URL(folder+'/',import.meta.url)
  for(const file of readdirSync(base,{withFileTypes:true})){
    if(!file.isFile()||!allowed.test(file.name)) continue
    const type=file.name.endsWith('.mp4')?'video/mp4':'image/webp'
    files.set('/'+folder+'/'+file.name,[readFileSync(new URL(file.name,base)),type])
  }
}
function videoRange(header,size){
  const match=/^bytes=(\d*)-(\d*)$/.exec(header)
  if(!match||!(match[1]||match[2])) return
  const first=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
  const last=match[1]&&match[2]?Math.min(Number(match[2]),size-1):size-1
  if(first<=last&&first<size) return [first,last]
}
const server=createServer(serve)
function serve(request,response,lanSocket){
  if(deckError){
    response.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    response.end('无法载入牌库\n\n'+deckError+'\n\n请修正后完全退出并重新启动「Life Orbit」。')
    return
  }
  const entry=files.get(request.url.startsWith('/?')?'/':request.url)
  if(!entry||!['GET','HEAD'].includes(request.method)){response.writeHead(404).end();return}
  const [content,type]=entry
  const media=request.url.startsWith('/media/')
  const headers={'Content-Type':media?type:type+'; charset=utf-8','Cache-Control':media?'private, max-age=86400':'no-store',
    'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(self), camera=(self)',
    'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; script-src 'self' blob: "+page.policy+"; worker-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:*"}
  if(lanSocket){
    headers['Permissions-Policy']='microphone=(), camera=()'
    headers['Content-Security-Policy']="default-src 'self'; frame-ancestors 'none'; base-uri 'none'; script-src 'self' "+page.policy+"; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' "+lanSocket
  }
  let body=content
  if(type==='text/html'){
    headers.Vary='Accept-Encoding, Origin'
    headers['Cache-Control']='no-store, no-transform'
    if(localURL&&request.headers.origin===localURL) headers['Access-Control-Allow-Origin']=localURL
    const compress=acceptsGzip(request.headers['accept-encoding'])
    if(compress) headers['Content-Encoding']='gzip'
    body=compress?page.compressed:page.raw
  }
  if(type==='video/mp4'){
    headers['Accept-Ranges']='bytes'
    if(request.headers.range&&request.method==='GET'){
      const range=videoRange(request.headers.range,content.length)
      if(!range){
        response.writeHead(416,{'Content-Range':'bytes */'+content.length}).end()
        return
      }
      const [first,last]=range
      body=content.subarray(first,last+1)
      headers['Content-Range']='bytes '+first+'-'+last+'/'+content.length
    }
  }
  headers['Content-Length']=body.length
  response.writeHead(headers['Content-Range']?206:200,headers)
  response.end(request.method==='HEAD'?undefined:body)
}
const sockets=new WebSocketServer({noServer:true,maxPayload:96*1024,perMessageDeflate:false})
let localURL,room,invite,hostAway=0,closing=false
const sessions=new Map(),homeClients=new Set()
function homeStatus(socket){
  send(socket,{home:true,friendMode,useRealtime,configured:presenter.configured,presenterState,presenterError:presenterError||logWarning})
}
const current=member=>room?.players.find(item=>item.seat===member.seat)
const send=(socket,payload)=>{
  if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify(payload))
}
let presenterState='offline',lastEvent='',shareBoard=false,lastImage=0,presenterError=''
let hostLanguage='zh'
function setHostLanguage(value){
  if(!['en','zh'].includes(value)||hostLanguage===value) return
  hostLanguage=value
  guideScene=lastEvent=''
  presenter.setLanguage?.(value)
}
function localized(value){
  return hostLanguage==='en'?toEnglish(value):value
}
function announcement(value){
  return hostLanguage==='en'?toEnglish(value,room.players.filter(player=>!player.bot).map(player=>player.name)):value
}
let useRealtime=false,voiceSettings=null,logWarning=''
const directTag=0x58,voiceFrameBytes=1280,posterTag=0x50
const guideIds=['opening',...Object.keys(lines)]
let guideScene='',previousScene,reminded=false,posterReceived=false
const cameraTag=Buffer.from([0x43,0x41,0x4d,1]),cameraLimit=48*1024,cameraInterval=4800
function disableCamera(member){
  if(!member.camera) return
  member.camera=false
  presenter.clearCamera?.(member.seat)
  send(member.socket,{camera:false})
}
const speech=createSpeechChannel({
  transcription:()=>transcribe,
  authorize(data,local){
    if(room?.tutorial) return
    if(data.purpose==='name'){
      if(local&&data.host===hostKey&&!room) return {owner:'host-name',valid:()=>!room&&!closing}
      if(room&&data.join===room.code){
        const table=room
        return {owner:secret(),valid:()=>room===table&&!room.tutorial&&room.phase==='waiting'&&room.players.length<maxPlayers}
      }
      return
    }
    const member=[...sessions.values()].find(person=>person.key===data.key)
    if(!member||!room||!member.socket) return
    const {seat,socket}=member,table=room
    if(seat===0?(!local||data.host!==hostKey):data.join!==room.code) return
    return {owner:'seat'+seat,valid:()=>room===table&&sessions.get(seat)===member&&member.socket===socket&&
      socket.readyState===WebSocket.OPEN&&!room.tutorial&&data.purpose==='profile'&&room.phase==='waiting'}
  }
})
function relayVoice(seat,buffer,guide){
  const index=guide?guideIds.indexOf(guide):-1
  if(guide&&index<0) return
  const packet=Buffer.concat([Buffer.from([index<0?seat:maxPlayers+1+index]),buffer])
  for(const member of sessions.values()){
    if(!member.lan&&member.seat!==seat&&member.socket?.readyState===WebSocket.OPEN&&member.socket.bufferedAmount<16000&&
      ((seat===maxPlayers&&useRealtime)||current(member)?.listening))
      member.socket.send(packet)
  }
}
const presenterCallbacks={
  audio:(buffer,guide)=>relayVoice(maxPlayers,buffer,guide),
  emit:message=>{
    if(message.type==='guideUnavailable'){
      if(room) publish()
      return
    }
    if(message.type==='status'){
      presenterState=message.state
      presenterError=message.reason||''
      if(['offline','error'].includes(message.state)){
        shareBoard=false
        for(const member of sessions.values()) disableCamera(member)
      }
      lastEvent=guideScene=''
      previousScene=null
      reminded=posterReceived=false
      if(!room){
        for(const client of homeClients) homeStatus(client)
        return
      }
      for(const member of sessions.values()) member.direct=member.toPresenter=false
      publish()
    }else for(const member of sessions.values()){
      if(!member.lan&&member.socket?.bufferedAmount<16000) send(member.socket,{presenter:message})
    }
  }
}
let {presenter,transcribe}=createVoiceProvider(null,presenterCallbacks)
async function loadPresenter(){
  if(deckError||closing) return
  let settings,reason=''
  try{
    settings=readVoiceConfig()
    if(friendMode){
      if(settings?.adapter!=='realtime') throw Error()
      settings.token=await friendAccess({file:process.env.ORBIT_FRIEND_ACCESS,
        folder:join(homedir(),'Library','Application Support','LifeOrbit','Friend')})
      if(!settings.token) throw Error()
    }
  }catch{
    settings=null
    reason=friendMode?'语音授权不可用，请检查授权配置。':'语音配置不可用，请检查配置文件及访问权限。'
  }
  if(closing||(!reason&&presenterState!=='error'&&JSON.stringify(settings)===JSON.stringify(voiceSettings))) return
  presenter.stop()
  voiceSettings=settings
  useRealtime=settings?.adapter==='realtime'
  presenterError=reason
  presenterState=reason?'error':'offline'
  logWarning=''
  const onError=()=>{logWarning='本次运行有小星会话记录写入失败，请检查本机日志目录权限或可用空间。'}
  ;({presenter,transcribe}=createVoiceProvider(settings,presenterCallbacks,onError))
  presenter.setLanguage?.(hostLanguage)
  if(room){
    if(!autoPresenter()) publish()
  }else if(useRealtime) presenter.start({standby:true})
  else for(const client of homeClients) homeStatus(client)
}
function startPresenter(){
  shareBoard=useRealtime&&room.presenterBoard!==false
  lastImage=0
  presenter.start()
}
function autoPresenter(){
  if(!useRealtime||room.presenterOff||!['offline','ready','connecting'].includes(presenterState)||
    sessions.get(0)?.socket?.readyState!==WebSocket.OPEN) return false
  const previous=presenterState
  startPresenter()
  return previous!==presenterState
}
function updateInvitation(status){
  invite=status
  send(sessions.get(0)?.socket,{invite})
}
const lan=createLan({
  serve,update:updateInvitation,
  upgrade(request,socket,head){
    if(!room||!invite?.lan||sockets.clients.size>=40) return socket.destroy()
    sockets.handleUpgrade(request,socket,head,client=>sockets.emit('connection',client,false,true))
  }
})
function startInvitation(data){
  if(data.lan===true) return lan.start(room.code)
  lan.stop()
  updateInvitation({state:'solo',local:localURL+'/#join='+room.code})
}
function playerSpeaking(){
  const now=Date.now()
  return [...sessions.values()].some(member=>member.toPresenter&&member.speakingUntil>now)
}
function addressHost(member,buffer){
  let energy=0
  for(let offset=0;offset<buffer.length;offset+=2) energy+=buffer.readInt16LE(offset)**2
  if(energy>buffer.length/2*(32768*0.008)**2) member.speakingUntil=Date.now()+450
  presenter.input(member.seat,buffer)
}
let lastTurn,handoff=''
function updateHandoff(){
  const {phase,round,active,event,players,startedAt}=room
  if(phase!=='playing'){
    lastTurn=null
    handoff=''
    return
  }
  if(lastTurn?.startedAt===startedAt&&round===lastTurn.round+1){
    handoff=turnReaction(lastTurn,players.find(player=>player.seat===lastTurn.seat))
  }else if(event||lastTurn?.startedAt!==startedAt||round!==lastTurn.round) handoff=''
  lastTurn={startedAt,seat:active,round,kind:event?.kind,title:event?.title,first:event?.options[0]?.name,
    candidate:!!event?.candidate,draw:event?.draw,waiting:!!event?.joint&&players.find(player=>player.seat===active)?.history.at(-1)?.title===event.title}
}
function guideTable(){
  if(!presenter.active||!presenter.autoGuide) return
  const actor=room.players.find(person=>person.seat===room.active)||room.players[0]
  const state=view(room,actor)
  state.handoff=handoff
  const next=sceneKey(state,actor.seat)
  const milestone=ageCue(state,previousScene)
  if(milestone){
    previousScene.age=state.age
    presenter.guide(milestone.id)
  }
  if(next===guideScene) return
  const prompt=state.tutorial?{id:''}:state.phase==='waiting'?{id:'opening'}:guidance(state,actor.seat,previousScene)
  guideScene=next
  previousScene={phase:state.phase,startedAt:state.startedAt,age:state.age,
    players:state.players.map(({seat,won,eliminated,flow})=>({seat,won,eliminated,flow}))}
  reminded=false
  if(milestone&&state.phase==='finished') return
  if(prompt.named) presenter.guide(prompt.id,announcement(prompt.text),prompt.interactive)
  else presenter.guide(playerSpeaking()?'':prompt.id)
}
function deadlineReminder(now){
  if(!presenter.active||!presenter.autoGuide||reminded||room.deadline<=now||room.deadline-now>10000) return
  const actor=room.players.find(person=>person.seat===room.active)
  if(!actor||actor.bot||playerSpeaking()) return
  const cue=reminder(view(room,actor),actor.seat)
  if(cue){
    reminded=true
    presenter.guide(cue.id,cue.named?announcement(cue.text):'')
  }
}
const sentProfiles=new WeakSet()
function publish(){
  speech.check()
  if(room.phase==='finished') for(const member of sessions.values()) disableCamera(member)
  const {phase,round,age,bell,active,dice,event,players,winners,difficulty}=room
  const roster=players.map(person=>[person.seat,person.left,person.career].join('.')).join(',')
  const eventId=[phase,round,event?.id,bell,difficulty,roster].join('-')
  if(presenter.active&&lastEvent!==eventId){
    lastEvent=eventId
    presenter.event({phase,round,age,bell,active,dice,difficulty,event:localized(event?.title),offers:event?.options.map(option=>localized(option.name)),
      language:hostLanguage,
      players:players.map(({seat,income,worth,left,bot,flow,energy,achieved,position})=>({seat,income,worth,left,bot:!!bot,flow:localized(flow),energy,achieved,position})),winners})
  }
  updateHandoff()
  guideTable()
  for(const member of sessions.values()){
    if(member.socket?.readyState!==WebSocket.OPEN) continue
    const state=view(room,current(member))
    const profiles=sentProfiles.has(member.socket)?{}:{careers,dreams}
    send(member.socket,{state:{...state,handoff,tracks,...profiles,presenterState,friendMode,useRealtime,shareBoard,autoGuide:!member.lan&&!!presenter.autoGuide,presenterError:member.seat===0?presenterError||logWarning:'',configured:presenter.configured,toPresenter:!!member.toPresenter},seat:member.seat,time:Date.now()})
    sentProfiles.add(member.socket)
  }
}
function closeRoom(){
  room=null
  speech.check()
  presenter.stop()
  lastEvent=''
  presenterState='offline'
  presenterError=''
  shareBoard=false
  hostAway=0
  for(const member of sessions.values()){
    send(member.socket,{ended:'房主已解散房间'})
    member.socket?.close(1000)
  }
  sessions.clear()
  lan.stop()
  invite=null
}
function remove(member){
  disableCamera(member)
  if(member.seat===0) return closeRoom()
  const item=current(member)
  sessions.delete(member.seat)
  send(member.socket,{ended:'你已退出房间'})
  member.socket?.close(1000)
  if(room.phase==='waiting'){
    room.players=room.players.filter(other=>other!==item)
    if(room.tutorial){
      delete room.tutorial[item.seat]
      startWhenReady(room)
    }
  }else if(room.phase==='playing'){
    depart(room,item)
  }else Object.assign(item,{left:true,online:false,listening:false,mic:false})
  publish()
}
function validateName(value){
  const name=typeof value==='string'?value.trim():''
  if(!name||name.length>12||/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name)) throw Error('请输入 1–12 字的游戏昵称')
  if(room?.players.some(item=>item.name===name)) throw Error('这个昵称已有人使用，换一个试试')
  return name
}
function identify(data,local,lanGuest){
  if(data.host){
    if(!local||data.host!==hostKey) throw Error('请在 Mac 主机窗口重新打开游戏')
    if(room) return sessions.get(0)
    if(data.type==='resume') return null
    const name=validateName(data.name)
    room={code:secret(),phase:'waiting',players:[player(name,0,3)],duration:defaultDuration,round:0,target:2,difficulty:3}
    const member={seat:0,key:secret()}
    sessions.set(0,member)
    startInvitation(data)
    return member
  }
  if(!room||lanGuest!==!!invite?.lan||data.join!==room.code) throw Error('邀请已失效，请向房主索取新链接')
  if(data.type==='resume'){
    const member=Array.from(sessions.values()).find(item=>item.seat!==0&&item.key===data.key)
    if(!member) throw Error('座位已失效，请重新加入')
    return member
  }
  if(room.phase!=='waiting'||room.tutorial) throw Error('本局已开始，请等待下一局')
  if(room.players.length>=maxPlayers) throw Error('房间已满，最多 6 人')
  const name=validateName(data.name)
  let seat=1
  while(sessions.has(seat)) seat++
  room.players.push(player(name,seat,room.difficulty))
  room.target=Math.max(room.target,room.players.length)
  const member={seat,key:secret(),lan:lanGuest}
  sessions.set(seat,member)
  return member
}
server.on('upgrade',(request,socket,head)=>{
  const origin=request.headers.origin
  if(deckError||!['/live','/asr'].includes(request.url)||sockets.clients.size>=40||!localURL||
    origin!==localURL||request.headers.host!==new URL(localURL).host){
    socket.destroy()
    return
  }
  if(request.url==='/asr') return speech.upgrade(request,socket,head,origin===localURL)
  sockets.handleUpgrade(request,socket,head,client=>sockets.emit('connection',client,origin===localURL))
})
sockets.on('connection',(socket,local,lanGuest=false)=>{
  let member
  let alive=true,windowStart=Date.now(),frames=0,commands=0
  const authTimeout=setTimeout(()=>{if(!member) socket.close(1008)},10000)
  const heartbeat=setInterval(()=>{
    if(!alive) return socket.terminate()
    alive=false
    socket.ping()
  },10000)
  socket.on('pong',()=>{alive=true})
  socket.on('error',()=>socket.terminate())
  socket.on('close',()=>{
    homeClients.delete(socket)
    clearTimeout(authTimeout)
    clearInterval(heartbeat)
    if(!member||sessions.get(member.seat)!==member||member.socket!==socket) return
    disableCamera(member)
    member.socket=null
    member.direct=member.toPresenter=false
    member.since=Date.now()
    if(member.seat===0){
      hostAway=member.since
      if(useRealtime) presenter.stop()
    }
    Object.assign(current(member),{online:false,listening:false,mic:false})
    if(room.phase==='playing') tick(room,member.since)
    publish()
  })
  socket.on('message',(buffer,binary)=>{
    if(Date.now()-windowStart>=1000){windowStart=Date.now();frames=commands=0}
    if(member&&(member.socket!==socket||sessions.get(member.seat)!==member)) return
    if(!binary&&buffer.length>4096) return socket.close(1009)
    if(binary){
      if(lanGuest) return socket.close(1008)
      if(buffer[0]===posterTag&&buffer[1]===255&&buffer[2]===216&&buffer.length!==voiceFrameBytes){
        if(member?.seat===0&&useRealtime&&presenter.active&&presenter.autoGuide&&!posterReceived){
          posterReceived=true
          presenter.video(0,buffer.subarray(1))
        }
        return
      }
      if(buffer.subarray(0,cameraTag.length).equals(cameraTag)){
        if(!member?.camera||!useRealtime||!presenter.active||room.phase==='finished'||
          buffer.length>cameraLimit+cameraTag.length||Date.now()-member.lastCamera<cameraInterval) return
        member.lastCamera=Date.now()
        return presenter.camera(member.seat,buffer.subarray(cameraTag.length))
      }
      if(member?.seat===0&&room.phase==='playing'&&useRealtime&&shareBoard&&presenter.active&&buffer[0]===255&&buffer[1]===216){
        if(Date.now()-lastImage<950) return
        lastImage=Date.now()
        return presenter.video(0,buffer)
      }
      if(!member||++frames>40) return
      if(buffer.length===voiceFrameBytes+1&&buffer[0]===directTag){
        if(member.direct&&member.toPresenter&&useRealtime&&presenter.active) addressHost(member,buffer.subarray(1))
        return
      }
      if(!current(member).mic||buffer.length!==voiceFrameBytes) return
      relayVoice(member.seat,buffer)
      if(member.toPresenter&&!member.direct&&presenter.active) addressHost(member,buffer)
      return
    }
    if(++commands>16) return socket.close(1008)
    try{
      const data=JSON.parse(buffer.toString())
      if(!data||typeof data.type!=='string') throw Error('消息格式无效')
      if(!member){
        if(!['enter','resume'].includes(data.type)) throw Error('请先进入房间')
        member=identify(data,local,lanGuest)
        if(local&&data.host===hostKey) setHostLanguage(data.language)
        if(!member){
          clearTimeout(authTimeout)
          if(useRealtime&&presenterState==='offline') presenter.start({standby:true})
          homeClients.add(socket)
          return homeStatus(socket)
        }
        homeClients.delete(socket)
        const previous=member.socket
        disableCamera(member)
        member.socket=socket
        member.direct=member.toPresenter=false
        if(previous){send(previous,{replaced:true});previous.close(1000)}
        if(member.seat===0) hostAway=0
        Object.assign(current(member),{online:true,listening:false,mic:false})
        if(room.tutorial) startWhenReady(room)
        else if(room.phase==='playing') tick(room,Date.now())
        send(socket,{key:member.key,invite:member.seat===0?invite:undefined})
        if(member.seat!==0||!autoPresenter()) publish()
        return
      }
      const item=current(member)
      if(lanGuest&&['camera','address','voice'].includes(data.type)) throw Error('局域网访客请使用手动操作')
      if(['start','target','duration','difficulty','replay','retry','presenter','language'].includes(data.type)&&member.seat!==0) throw Error('仅限房主操作')
      if(room.tutorial&&['target','duration','difficulty','profile','retry','start'].includes(data.type))
        throw Error('请等大家完成或跳过教学')
      switch(data.type){
        case 'language':
          setHostLanguage(data.language)
          break
        case 'drawHistory': return send(socket,{drawHistory:drawHistory(room,item,data.before)})
        case 'difficulty':
          if(room.phase!=='waiting') throw Error('已经启程，不能调整难度')
          setDifficulty(room,data.difficulty)
          break
        case 'target':
          if(room.phase!=='waiting'||!Number.isInteger(data.target)||data.target<Math.max(room.players.length,2)||data.target>maxPlayers) throw Error('请按实际人数选择总席位')
          room.target=data.target
          break
        case 'duration':
          if(room.phase!=='waiting'||!durations.includes(data.duration)) throw Error('请选择有效的游戏时长')
          room.duration=data.duration
          break
        case 'profile':
          if(room.phase!=='waiting') throw Error('已经启程，不能更改人生起点')
          profile(item,data.career,data.dream,data.gender,data.look)
          break
        case 'start': prepareTutorial(room);break
        case 'tutorial': tutorialAction(room,item,data.action,data.step);break
        case 'replay': replay(room);break
        case 'rest': case 'claim': case 'participate':
        case 'roll': case 'draw': case 'choose': case 'trade': case 'propose': case 'accept': case 'cancel':
          if(room.phase!=='playing') throw Error('不在对局中')
          if(tick(room,Date.now())) publish()
          act(room,item,data)
          break
        case 'leave': return remove(member)
        case 'retry':
          if(room.phase!=='waiting'||sessions.size>1) throw Error('其他真人已入座，无法切换开房方式')
          room.code=secret()
          return startInvitation(data)
        case 'presenter':
          if(data.retry===true){
            if(!useRealtime||room.presenterOff||!['error','online','offline'].includes(presenterState))
              throw Error('小星暂时不能重连')
            presenter.stop()
            startPresenter()
          }else if(data.enable===true){
            if(!['offline','error'].includes(presenterState)) return
            room.presenterOff=false
            room.presenterBoard=data.board===true
            startPresenter()
          }else{
            room.presenterOff=true
            presenter.stop()
          }
          break
        case 'camera': {
          if(data.enable===true&&useRealtime&&presenter.active&&room.phase!=='finished'){
            member.camera=true
            member.lastCamera??=0
            return send(socket,{camera:true})
          }
          if(member.camera) return disableCamera(member)
          return send(socket,{camera:false})
        }
        case 'address':
          member.direct=useRealtime&&data.direct===true&&data.enable===true&&presenter.active&&!item.mic
          member.toPresenter=member.direct||(item.mic&&presenter.active&&data.enable===true&&!data.direct)
          member.speakingUntil=0
          if(member.toPresenter) presenter.interrupt?.()
          break
        case 'voice':
          item.listening=data.listening===true
          item.mic=item.listening&&data.mic===true
          if(member.direct||!item.mic) member.direct=member.toPresenter=false
          break
        default: throw Error('操作无效')
      }
      publish()
    }catch(error){send(socket,{error:error.message,entry:!member})}
  })
})
setInterval(()=>{
  if(!room) return
  const now=Date.now()
  if(hostAway&&now-hostAway>180000) return closeRoom()
  if(room.phase==='playing'&&tick(room,now)) publish()
  if(room.phase==='playing') deadlineReminder(now)
  if(room.phase==='waiting') for(const member of sessions.values()){
    if(member.seat!==0&&!member.socket&&now-member.since>60000) remove(member)
  }
},500).unref()
function shutdown(){
  if(closing) return
  closing=true
  speech.close()
  closeRoom()
  for(const socket of sockets.clients) socket.terminate()
  server.close()
  setTimeout(()=>process.exit(0),1800).unref()
}
process.on('SIGTERM',shutdown)
process.on('SIGINT',shutdown)
if(process.env.QR_HELPER){
  createInterface({input:process.stdin,terminal:false}).on('line',line=>{
    if(line==='reload'&&!friendMode) loadPresenter()
  })
  process.stdin.on('end',shutdown)
}
server.listen(Number(process.env.PORT||0),'127.0.0.1',async()=>{
  localURL='http://127.0.0.1:'+server.address().port
  if(!deckError) await loadPresenter()
  console.log(localURL+'/#host='+hostKey)
})
