import {table,orient,travelTime,locationTitle} from './table.js'
import {installLanguage,language} from './language.js'
import {parseEnglishProfile} from './english-commands.js'
import {parseProfile} from './profile-commands.mjs'
import {createCamera} from './camera.js'
import {openCast,likeness,cast,tones,haircuts} from './cast.js'
import {playChapter,stopChapter} from './chapters.js'
import {deck,seal} from './deck.js'
import {board,miniMap} from './board.js'
import {stage} from './stage.js'
import {durationPicker,levelPicker,streams,portfolio,exchange,tradeTicket,introduction,encounter,statement,drawPage,profileCatalog,dreamBudget} from './journey.js'
import {durations} from './economy.mjs'
import {dictationButton,selectionField,dictating,installDictation,resetDictation,stopDictation} from './dictation.js'
import {createCoach} from './coach.js'
import {createVoice,speechMicrophone} from './voice.js'
import {lines} from './coach.mjs'
import {tutorialPage} from './tutorial.js'

const el=id=>document.getElementById(id)
const view=el('view'),nav=el('nav'),modal=el('modal')
const params=new URLSearchParams(location.hash.slice(1))
function readSession(name){
  try{return sessionStorage.getItem(name)}catch{return null}
}
function saveSession(name,value){
  try{
    if(value) sessionStorage.setItem(name,value)
    else sessionStorage.removeItem(name)
  }catch{}
}
const join=params.get('join')||''
const lanGuest=location.protocol==='http:'&&location.hostname!=='127.0.0.1'
const host=location.hostname==='127.0.0.1'&&!params.has('join')?(params.get('host')||readSession('host')||''):''
if(host){saveSession('host',host);history.replaceState(null,'','/')}
const storageKey=host?'mySeat':'guest-'+join
let key=readSession(storageKey),room,seat,invite,socket,offset=0,reconnect,toastTimer
let friendEdition=false,ready=false,voiceState={listening:false,mic:false,busy:false}
const icons={
 wifi:'M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 20h.01',
 cards:'M8 5h12v16H8zM4 17 2 4l12-2M14 9l3 4-3 4-3-4Z',
 expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 random:'M3 6h3c5 0 7 12 12 12h3l-3-3m0 6 3-3M3 18h3q2 0 4-3m4-6q2-3 4-3h3l-3-3m0 6 3-3',
 dice:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM7 7h.3m9.4 0h.3m-5 5h.3M7 17h.3m9.4 0h.3',
 arrow:'M4 12h16m-6-6 6 6-6 6', people:'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M16 3a4 4 0 0 1 0 7m2 4q4 1 4 6',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
 mic:'M15 5a3 3 0 0 0-6 0v7a3 3 0 0 0 6 0ZM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3',
 listen:'M3 16v-4a9 9 0 0 1 18 0v4M3 14h4v7H5a2 2 0 0 1-2-2ZM21 14h-4v7h2a2 2 0 0 0 2-2Z',
 shield:'M12 2 3 6v6c0 5 5 8 9 10 4-2 9-5 9-10V6L12 2Z M8 12l3 3 5-6',
 rules:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 close:'M6 6l12 12M18 6 6 18',copy:'M9 9h12v12H9zM5 15H3V3h12v2',
 exit:'M10 4H4v16h6m0-8h11m-5-5 5 5-5 5',check:'m4 13 5 5L20 6',
 chart:'M4 20V4m0 16h17M7 14l5-5 3 3 6-7',wallet:'M20 9V6H5a2 2 0 0 1 0-4h13v4M3 4v14a2 2 0 0 0 2 2h15v-4m1 0h-5a3 3 0 0 1 0-6h5Z',
 star:'m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z',wave:'M2 12h2m3-5v10m5-15v20m5-15v10m3-5h2'
}
function icon(name){
  return '<svg class="icon" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'
}
const money=value=>'¥'+value.toLocaleString('zh-CN')
const signed=value=>(value>=0?'+':'−')+money(Math.abs(value))
const clean=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const mine=()=>room.players.find(person=>person.seat===seat)
function button(action,text,style='',disabled=false){
  return `<button type="button" data-do="${action}" class="${style}" ${disabled?'disabled':''}>${text}</button>`
}
function notice(text){
  el('toast').textContent=text
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>el('toast').textContent='',3500)
}
const weddingDurationMs=6500
let weddingTimer
function weddingNews(wedding){
  clearTimeout(weddingTimer)
  const news=el('wedding-news')
  news.hidden=!wedding
  if(!wedding) return
  news.innerHTML='<i aria-hidden="true"></i><span><small>全桌喜讯</small><strong>'+named(wedding.seat)+' 结婚了！</strong></span>'
  weddingTimer=setTimeout(()=>news.hidden=true,weddingDurationMs)
}
function dialog(title,body){
  el('dialog-body').innerHTML=`<div class="row"><h2 id="modal-title">${title}</h2><button data-do="close" aria-label="关闭">${icon('close')}</button></div>${body}`
  modal.showModal()
}
const chapters=['初见世界','成家与远行','重心与转折','把时间留给谁']
const decade=age=>Math.min(50,Math.floor(age/10)*10)
const chapter=age=>chapters[(decade(age)-20)/10]
const photo=age=>'/age'+decade(age)+'.svg'
const numeral=value=>String(value).padStart(2,'0')
const careerName=p=>clean(room.careers[p.career].name)
const dreamName=p=>clean(room.dreams[p.dream].name)
const personAt=id=>room.players.find(item=>item.seat===id)
const playerLabel=player=>!player?'同行者':player.bot?clean(player.name)+' · 电脑':'<bdi translate="no">'+clean(player.name)+'</bdi>'
const named=id=>playerLabel(personAt(id))
const palette=['#ffd281','#84bdff','#f495bf','#bd9aff','#ff927a','#aeb9ff']
const seatLabel=person=>`<span class="avatar face" id="avatar${person.seat}" style="--seat:${palette[person.seat]}">${likeness(person.look)}</span>`
const totalBells=24
let audition
function clearChoiceHint(field){
  if(!field) return
  field.querySelector('.dictation-status').textContent=''
  field.querySelector('.spoken-options').replaceChildren()
}
function showCast(){
  if(room?.phase!=='waiting'||audition) return
  camera.stop()
  openCast(mine().look,(gender,look,pending)=>{
    clearChoiceHint(el('profile-commands'))
    if(room?.phase==='waiting') send({type:'profile',gender,look,career:mine().career,dream:mine().dream,...pending})
  },{
    opened(controls){
      audition=controls
      if(!lanGuest) controls.field.innerHTML=selectionField('cast-voice')
    },
    closed(panel){
      if(audition?.panel===panel) audition=null
    }
  })
}
function describeChoice(changes){
  const summary=[]
  if(changes.look){
    const {actor,skin,hair}=changes.look
    summary.push(cast.find(person=>person[5]===actor)[0],tones[skin][0],haircuts[hair])
  }
  if(changes.career!==undefined) summary.push(room.careers[changes.career]?.name||'随机职业')
  if(changes.dream!==undefined) summary.push(room.dreams[changes.dream]?.name||'随机梦想')
  return summary.join(' · ')
}
function spokenProfile(text,field){
  if(!ready||room?.phase!=='waiting'||!field.isConnected) return
  const editing=field.id==='cast-voice'
  if(editing&&!audition?.panel.open) return
  const selected={...mine(),...(editing?audition.selection():{})}
  const parse=language()==='en'?parseEnglishProfile:parseProfile
  const response=parse(text,{cast,tones,haircuts,careers:room.careers,dreams:room.dreams,...selected})
  const status=field.querySelector('.dictation-status')
  const options=field.querySelector('.spoken-options')
  if(response.error){
    status.textContent='听到“'+text+'”。'+response.error
    return
  }
  function apply(changes,action){
    if(!ready||room?.phase!=='waiting'||!field.isConnected) return
    options.replaceChildren()
    if(action==='cancel'){
      if(editing) audition.cancel()
      else status.textContent='已在准备页。'
      return
    }
    if(action==='open'&&!editing) showCast()
    if(editing||action==='open'){
      if(!audition?.panel.open) return
      audition.preview(changes)
      const hint=audition.field.querySelector('.dictation-status')
      hint.textContent=Object.keys(changes).length?'预览 · '+describeChoice(changes)+'，确认后生效。':'可以说出角色的名字。'
      if(action==='confirm') audition.confirm()
      return
    }
    if(!Object.keys(changes).length){
      status.textContent='当前选择已生效。'
      return
    }
    const {career,dream,look,gender}=mine()
    status.textContent='已选择 · '+describeChoice(changes)
    send({type:'profile',career,dream,look,gender,...changes})
  }
  if(response.alternatives){
    status.textContent='有几项符合，请点选或再说一次完整名称。'
    for(const option of response.alternatives){
      const choice=document.createElement('button')
      choice.type='button'
      choice.className='soft'
      choice.textContent=option.label
      choice.onclick=()=>apply(option.changes)
      options.append(choice)
    }
    return
  }
  apply(response.changes,response.action)
}
installDictation({authorize:()=>({host,join,key,language:language()}),onProfile:spokenProfile})
function rules(){
  dialog('从二十岁到六十岁',`<div class="guide"><h3>启程</h3><p>性别、职业和梦想入座时随机抽取，开局前可以重抽或手选。房主选择 2–6 个座位和五档时长，默认 40 分钟，每 5 年用时 5 分钟。沉浸档可延长到 105 或 115 分钟，空位交给电脑。难度由房主开局前锁定，依次影响起始现金、本人基础开支、新项目月收益和逆流中疾病、意外、家庭牌的基础费用。标准档按牌面原值计算。每响 3 声钟长大 5 岁，第 24 声钟到 60 岁。</p>
    <h3>轮流掷骰</h3><p>从普通层小圈的起点出发，按骰子点数前进，落在哪格就处理哪件事。一般操作限时 45 秒。自己掷骰前可选「本轮不参加」，原地休息恢复 2 点精力，前两次免费，以后每次支付月总收入的 10%，不足一元向上取整。每经过一个结算日，结算一次月现金流。同一掷骰经过多次会合并，临时收支只算一次。点击「确认结算」即可，路过不能补精力。正好停在结算日，可选择另付月总收入的 10%，掷一颗骰按点数恢复 1–6 点，最多 10 点，不额外走格。超时将放弃正现金流和额外进账，负现金流及临时支出仍会扣除。</p>
    <h3>机会与合伙</h3><p>落到机会格可能遇到保障，或选择方向考察项目。副业、投资、房产、企业的考察费以牌面为准。月入 +5% 表示该项目原月入 1,000 元会变成 1,050 元，只影响本次标明的项目，已有收入与股票分红不变。缴费后随机翻牌，可以放弃，考察费不退。副业或企业可邀同桌玩家共同出资，所有人同意才成立。均分出资和月收益，整元余数按座号先后分配。每人独自承担全部精力要求。翻牌人主动放弃后，符合条件的同桌有 15 秒独自接手，先确认者获得整个项目，不再收考察费。</p>
    <h3>股票与行情</h3><p>机会格选「投资」，随机抽到股票或其他金融项目。股票和行情牌会指定一只股票，全桌按相同价格各自买卖一笔或放弃，每手 100 股。考察费仅由发起人支付。所有在线真人都确认后才继续，掉线保留 30 秒重连，60 岁整局结束。行情格免费翻牌，全桌股价同步变化，关联行业按牌面涨跌，其他股票小幅波动。项目月入变化只作用于翻牌人对应的非股票项目。可按新价格交易、观望或复盘。分红计入被动月入，股价影响身家，卖出才换回现金。财务报表可查持仓与盈亏。所有证券和价格均为游戏模拟。</p>
    <h3>照顾自己和家人</h3><p>觉察与行情免费抽卡。按牌面比例捐出部分月收入可获得银翅膀，下次行动可用一枚掷三颗骰子。也可以亲自做志愿服务，按牌面消耗个人精力、获得相应回报，志愿服务不发银翅膀。补给格可付费或休息。未婚时先抽一张伴侣牌，看过对方的工作和收支后决定是否登记。结婚后合并家庭账，养育孩子会增加支出并消耗精力。个人精力降至 −2 即淘汰。</p>
    <h3>抽到保障怎么办</h3><p>机会格可能出现保障牌。翻牌免费，只能购买当前这张，也可放弃。已持有的保障不会重复抽到。右下角「保障」可查看持有的项目、用途和使用次数。翻开逆流牌后，需主动点「我的保障」使用对应项目。选了常规处理或超时，本次不能补用。在入口用对保障就留在原层，已在逆流层则仅免当次损失。</p>
    <h3>小圈、逆流与大圈</h3><p>主业是本人和伴侣的工资，副业是副业项目分成，被动收入来自金融、房产、企业和股票分红。三项之和减去总支出就是月现金流。逆流入口通往棋盘背面，需处理失业、疾病或婚变等逆境。失业时支付一个月总支出，个人工资归零。被动月收入严格超过月支出才能升入平流层，降到相等或更低会回到普通层。逆流中先走到重启格，恢复原工作，回到进入前的位置，再检查能否进入平流层。平流层的指南针指向梦想格。</p>
    <h3>实现梦想</h3><p>开局前可按主题选择梦想，查看圆梦所需现金。60 岁前进入平流层，保持财务自由，在任一梦想格一次付清所选梦想的费用即可获胜。项目估值不能抵扣。获胜或淘汰后可观战，所有真人结束旅程时提前复盘。</p></div>${button('close','回到游戏','primary full')}`)
}
const rulesButton=()=>button('rules',icon('rules')+'玩法','soft')
function apiStatus(message){
  const status=el('home-api')
  if(!status) return
  friendEdition=!!message.friendMode
  status.dataset.state=message.presenterState
  const label={connecting:'小星正在连接',ready:'小星已就绪',offline:'入座时重新连接',error:'连接失败'}
  if(friendEdition){
    status.textContent=message.presenterError||('共享语音 · '+(label[message.presenterState]||'连接中')+'　·　麦克风关闭')
    return
  }
  status.textContent=message.useRealtime?'语音服务 · '+(message.presenterError||label[message.presenterState]||'连接中')+'　·　麦克风关闭':message.presenterError||(message.configured?'语音服务已配置 · 入座后开启':'小星未配置 · 仅字幕引导')
}
function nameForm(){
  return `<form id="enter">
    ${host?'':'<small id="join-error" role="alert"></small>'}
    <small class="privacy">请使用游戏昵称。小星开启时，每轮会将当前玩家的昵称发给语音服务用于点名。</small>
    <label for="name">${host?'同桌玩家将看到这个昵称':'你的昵称'}</label>
    <div class="dictation-field"><input id="name" placeholder="输入昵称" maxlength="12" required autocomplete="off" enterkeyhint="go">${lanGuest?'':dictationButton('name')}</div>
    <button class="primary full" type="submit" data-do="enter">${host?'选择开房方式':'加入房间'}${icon('arrow')}</button>
    ${host?'':lanGuest?'<small class="privacy">昵称与对局通过未加密的局域网传输，请使用可信 Wi-Fi。现场交流，手机和电脑均无需开麦。房主启用小星时会共享游戏棋盘。</small>':'<small class="privacy">麦克风和摄像头默认关闭。请只在自己的设备上打开本机链接。</small>'}
  </form>`
}
function home(){
  document.body.dataset.phase='home'
  nav.innerHTML=rulesButton()
  view.innerHTML=`<section class="opening${join?' guest':''}">
    <div class="prologue"><div class="kicker">${lanGuest?'同一 Wi-Fi　/　局域网邀约':join?'好友邀约　/　20 — 60 岁':'人生沙盘　/　20 — 60 岁'}</div>
    <h1 lang="en">Life Orbit</h1>
    ${join?nameForm():`<p>二十岁那年，你在桥头拍了一张照片。<br>四十年后，你想在背面写下什么？</p>
    ${host?button('begin','开房'+icon('arrow'),'primary launch')+
      '<small class="link-caption">同一 Wi-Fi 下，好友用浏览器加入</small><small id="home-api" role="status" class="status"></small>':
      '<p>邀请链接不完整，请让房主点「复制邀请链接」，再用浏览器打开完整链接。</p>'}`}
    </div><footer><span>${icon('people')} 2–6 人</span><i></i><span>${icon('clock')} 24 声钟</span><i></i><span>${icon('wifi')} 同一 Wi-Fi</span></footer>
    </section>`
}
function signIn(){
  dialog('你的名字',nameForm())
  el('name').focus()
}
function send(data){
  if(socket?.readyState!==WebSocket.OPEN||!ready) return notice('正在连接主机，请稍候')
  socket.send(JSON.stringify(data))
}
const camera=createCamera({
  send:data=>{if(ready&&socket?.readyState===WebSocket.OPEN) send(data)},
  transmit:packet=>{
    if(!ready||socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>65536) return false
    socket.send(packet)
    return true
  },
  notice,seatNumber:()=>seat+1
})
const guideIds=['opening',...Object.keys(lines)]
const coach=createCoach({context:()=>sound,notice,clear(){
  voice.clearGuide()
  if(guideCaption) setSubtitle()
}})
const activityTimers=new Map()
const voice=createVoice({
  send:packet=>{if(!dictating()&&ready&&socket?.readyState===WebSocket.OPEN&&socket.bufferedAmount<16000) socket.send(packet)},
  onError:notice,
  onChange:state=>{
    const changed=state.mic!==voiceState.mic||state.listening!==voiceState.listening
    voiceState=state
    if(room&&ready&&changed) send({type:'voice',mic:state.mic,listening:state.listening})
    if(room){
      renderNav()
      updateAddress()
    }
  },
  onSpeak:id=>{
    coach.talking(id===6?600:380)
    const speaker=id===-1?seat:id
    el('avatar'+speaker)?.classList.add('talking')
    clearTimeout(activityTimers.get(speaker))
    activityTimers.set(speaker,setTimeout(()=>el('avatar'+speaker)?.classList.remove('talking'),390))
  }
})
function renderNav(){
  const {mic,listening,busy}=voiceState
  const audio=lanGuest||invite?.lan?'<div class="audio lan-badge">'+icon('wifi')+'局域网</div>':
    `<div class="audio">${button('listen',icon('listen')+(listening?'退出同桌语音':'加入同桌语音'),listening?'on':'soft',busy)}
    ${listening?button('mic',icon(mic?'wave':'mic')+(mic?'关麦':'开麦'),mic?'live':'soft',busy):''}</div>`
  nav.innerHTML=`${room.phase==='playing'?timeBar():''}${audio}
    ${!room.configured&&!room.friendMode&&host?button('present',icon('wave')+'主持人','soft presenter-help'):''}${rulesButton()}<button aria-label="${host?'解散房间':'退出房间'}" title="${host?'解散房间':'退出房间'}" data-do="leave">${icon('exit')}</button>`
  tick()
}
let subtitle='',presenterImage='',subtitleTimer,guideCaption=false,direct
const voiceApprovals=new Set()
const permissionWaitMs=25000,roomAckMs=5000
function voiceControl(hostMode){
  const active=hostMode?!!direct:voiceState.mic
  const busy=hostMode?direct&&!direct.sent:voiceState.busy
  const name=hostMode?'小星':'同桌'
  const idle=hostMode?'问小星':'聊同桌'
  const label=busy?'取消开麦':active?'停止发言':idle
  const listeners=room.players.filter(person=>person.seat!==seat&&person.online&&!person.bot&&person.listening).length
  const detail=!hostMode&&active?(listeners?listeners+' 人收听':'暂无人收听'):''
  return `<button type="button" class="talk-ball" data-do="${hostMode?'address':'table-mic'}" aria-label="${name} · ${label} ${detail}" aria-pressed="${active}" title="${label}">
    <i>${icon(active?'wave':hostMode?'mic':'people')}</i><span>${busy?'取消':active?name+' · 关麦':idle}${detail?'<small>'+detail+'</small>':''}</span></button>`
}
function voiceOrb(){
  if(lanGuest) return button('lan-help',icon('listen')+'语音说明','soft')
  return voiceControl(true)+(invite?.lan?button('lan-help','同桌语音','soft'):voiceControl(false))
}
function voiceDetails(){
  if(!room.configured&&host) return presenterOptions()
  const online=room.presenterState==='online'
  const retry=host&&room.useRealtime&&['error','online'].includes(room.presenterState)
  const status=room.presenterError||(online?room.autoGuide?'小星已连接，自动播报已开启。':'小星已连接，本次连接没有自动播报。可点「问小星」直接对话。':
    room.presenterState==='connecting'?'正在连接，请稍候。':host?'小星还没有连接。':'请房主检查小星的连接。')
  const audio=sound?.state==='running'?'':'浏览器还没有允许播放声音，请点「恢复收听」。'
  const muted=online&&room.autoGuide&&el('coach-sound')?.getAttribute('aria-pressed')==='false'
  dialog('小星语音',`<p>${clean(status)}</p>
    ${online&&audio?'<p>'+audio+'</p>':''}
    ${muted?'<p>你已关闭自动播报，点「恢复收听」即可重新开启。</p>':''}
    ${online&&(!room.autoGuide||!muted&&!audio)?'<p>在房主设备点「问小星」即可与主持人对话。</p>':''}
    ${retry?'<p>重连会中断这次对话，沿用原来的棋盘共享设置，可能消耗房主额度。</p>':''}
    <div class="modes">${online&&(muted||audio)?button('resume-voice','恢复收听','primary full'):''}
    ${retry?button('reconnect-voice','重连小星','soft full'):''}
    ${button('close','关闭','plain full')}</div>`)
}
function lanVoiceHelp(){
  dialog('同桌语音',`<p>普通 Wi-Fi 房供现场交流，房主可以问小星。这个邀请页不能让访客开麦，也不会向访客播放小星的声音。</p>
    ${host&&room.phase==='waiting'&&!room.tutorial&&room.players.length===1?button('retry','切换开房方式','primary full'):''}
    ${button('close','知道了','soft full')}`)
}
function toggleTalk(target){
  if(lanGuest||!ready||document.hidden) return
  if(target==='host'&&direct) return endDirect()
  if(target==='table'&&(voiceState.mic||voiceState.busy)) return voice.mute()
  if(target==='table'&&invite?.lan) return lanVoiceHelp()
  if(target==='host'&&(!room.useRealtime||room.presenterState!=='online')){
    if(host&&room.presenterState==='offline') return presenterOptions()
    return voiceDetails()
  }
  endDirect()
  if(voiceState.mic||voiceState.busy) voice.mute()
  if(target==='host'){
    coach.talking(0)
    return voiceApprovals.has('host')?beginDirect():addressPresenter()
  }
  if(voiceApprovals.has('table')) return voice.unmute()
  dialog('和同桌开麦？',`<p>点「聊同桌」会同时打开收听和麦克风。请朋友也点「聊同桌」，或点顶部「加入同桌语音」只听不说。声音持续经主机转给已收听的同桌。原声不发给小星，游戏不保存录音。</p>
    <p>本次入座同意一次即可。再次点语音球、切到后台或断线都会关麦。</p>
    <div class="row">${button('close','取消','soft')}${button('agree-table','同意并开麦','primary')}</div>`)
}
function presenterBar(){
  const status=room.presenterState,connected=status==='online'
  const label=({offline:'小星未连接',online:room.useRealtime?
    (room.autoGuide?'小星在线'+(room.shareBoard?' · 共享棋盘':''):'对话在线 · 引导仅字幕'):'对话在线',connecting:'小星连接中',error:'小星连接失败'})[status]
  const live=`<div class="coach-api">
    ${lanGuest?'<small>局域网 · 房主播放小星</small>':room.friendMode&&!room.configured?'<span class="api-state" data-state="error">共享语音不可用，请联系分享者</span>':room.configured?
      `<button class="api-state" data-do="voice-info" data-state="${status}" title="${clean(room.presenterError||'查看语音状态')}">${clean(label||'小星语音')} ›</button>
      ${room.useRealtime?'<span id="camera-slot"></span>':connected?button('legacy-address','问主持人','soft'):''}
      ${host?button(status==='error'&&room.useRealtime?'voice-info':'present',status==='error'&&room.useRealtime?'重连小星':connected||status==='connecting'?'关闭对话':'开启对话','plain'):''}`:''}
    <div id="speech-control">${voiceOrb()}</div></div>`
  return `<section class="coach" id="coach" aria-label="主持人小星">
    <div class="coach-host"><span id="avatar6" class="coach-waves" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
      <div><strong>主持人 · 小星</strong><small id="coach-topic"></small></div></div>
    <div class="coach-copy"><span id="coach-line" role="status"></span>
      <span id="caption" aria-live="polite">${clean(subtitle)}</span>
      <img id="presenter-frame" alt="主持人画面" ${presenterImage?'src="'+presenterImage+'"':'hidden'}></div>
    <div class="coach-controls">
      <button data-do="skip-intro" id="coach-skip" hidden>跳过介绍${icon('arrow')}</button>
      <button data-do="coach-sound" id="coach-sound">${icon('wave')}<span id="coach-mode"></span></button>
    </div>${live}</section>`
}
function setSubtitle(text='',guide=false){
  clearTimeout(subtitleTimer)
  guideCaption=guide
  subtitle=text
  if(el('caption')) el('caption').textContent=text
  if(text){
    if(!guide) coach.talking(1200)
    subtitleTimer=setTimeout(()=>setSubtitle(),Math.min(16000,Math.max(3500,text.length*280)))
  }
}
function presenterOptions(){
  if(room.friendMode&&!room.configured) return notice('请联系分享者重新生成朋友版。')
  if(!room.configured) return dialog('主持人接口',`<p>房主可以按源码说明在本机配置 voice.json 并重启游戏。未配置时使用字幕引导，玩家无需提供密钥。</p><p>玩家间语音可独立使用。</p>${button('close','知道了','primary full')}`)
  if(['online','connecting'].includes(room.presenterState)) return send({type:'presenter',enable:false})
  if(room.useRealtime) return dialog('连接语音主持人小星？',`<p>将向语音服务发送点名用的昵称、座号、游戏阶段、选项与模拟资产。主动引导使用游戏标题图，共享棋盘还会发送游戏绘制的圆盘。摄像头默认关闭，需由本人单独开启。</p><p>连接期间持续发送音频帧，静音也可能计费。每名玩家需主动同意才能向主持人发言。</p><div class="modes">${button('activate','仅开启语音主持人','primary full')}${button('withboard','开启语音并共享棋盘','soft full')}${button('close','取消','plain full')}</div>`)
  dialog('开启语音主持人？',`<p>将向你配置的服务发送游戏阶段、项目、座位编号和模拟资产。回复、字幕和视频对全桌可见。玩家麦克风需本人另行开启转发。</p>
  <div class="row">${button('close','取消','soft')}${button('activate','同意并连接','primary')}</div>`)
}
function updateAddress(){
  const control=el('speech-control')
  if(control&&room) control.innerHTML=voiceOrb()
}
function endDirect(notify=true){
  if(!direct) return
  const current=direct
  direct=null
  clearTimeout(current.timeout)
  current.mic.stop()
  if(notify&&current.sent&&ready&&socket?.readyState===WebSocket.OPEN) send({type:'address',enable:false})
  if(room) updateAddress()
}
async function beginDirect(){
  if(direct||!room?.useRealtime||room.presenterState!=='online'||document.hidden||voiceState.mic) return
  unlockClock()
  coach.talking(0)
  let session
  function fail(message){
    if(session&&session!==direct) return
    endDirect()
    notice(message)
  }
  try{
    session=direct={mic:speechMicrophone(),sent:false}
    updateAddress()
    session.timeout=setTimeout(()=>fail('麦克风授权超时，请允许浏览器使用麦克风后重试。'),permissionWaitMs)
    await session.mic.start(buffer=>{
      if(direct!==session||!session.sent||dictating()||document.hidden||!ready||
        socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>16000) return
      const packet=new Uint8Array(buffer.byteLength+1)
      packet[0]=0x58
      packet.set(new Uint8Array(buffer),1)
      socket.send(packet)
    },()=>fail('麦克风被中断，请检查设备后再点「问小星」。'))
    if(session!==direct) return
    if(!ready||document.hidden||room?.presenterState!=='online'||voiceState.mic) return endDirect()
    clearTimeout(session.timeout)
    session.sent=true
    session.timeout=setTimeout(()=>fail('房主未确认语音连接，请检查房间网络和小星状态。'),roomAckMs)
    send({type:'address',enable:true,direct:true})
    updateAddress()
  }catch(error){
    const message={NotAllowedError:'麦克风权限未开启，请在浏览器的网站设置中允许。',NotFoundError:'没有找到麦克风，请检查输入设备。',NotReadableError:'麦克风正忙或不可用，请检查输入设备。'}
    fail(message[error.name]||'无法访问麦克风，请用 Safari 或 Chrome 打开房主页面。')
  }
}
function addressPresenter(){
  if(direct) return endDirect()
  if(room.toPresenter) return send({type:'address',enable:false})
  if(room.useRealtime&&!voiceState.mic)
    return dialog('和小星说话？',`<p>同意后打开麦克风，声音由本机转给语音服务。游戏不保存录音，可能消耗接口额度。</p>
      <p>原声不会播放给同桌。小星的回答全桌可听。本次入座同意一次后，可以连续对话。开麦时会持续发送声音，再点「小星 · 关麦」、切到后台或断线都会关麦。</p>
      <div class="row">${button('close','取消','soft')}${button('direct','同意并发言','primary')}</div>`)
  if(!voiceState.mic) return notice('请先加入同桌语音并开麦')
  dialog('向主持人发言？',`<p>同桌麦克风已打开。你的声音也会经房主转给主持人服务。点「停止发言」停止转发，同桌仍可听到你。点「关麦」可全部停止。</p>
  <div class="row">${button('close','取消','soft')}${button('forward','同意并发言','primary')}</div>`)
}
function playerStatus(person){
  if(person.left) return '已退出'
  if(person.won||room.winners?.includes(person.seat)) return '已圆梦'
  if(person.eliminated) return '已淘汰'
  if(!person.online&&!person.bot) return '离线'
  if(room.phase==='waiting') return person.seat===0?'房主':'已入座'
  if(room.phase==='finished') return person.free?'财务自由':'未圆梦'
  return person.flow+'层'+(person.seat===room.active?' · 行动中':'')
}
function members(){
  return room.players.map(person=>`<div class="participant">
    ${seatLabel(person)}
    <div class="identity"><b>${named(person.seat)}${person.seat===seat?' · 我':''}</b>
    <small>${person.gender} · ${careerName(person)} · ${dreamName(person)}${room.phase==='waiting'?'':'<br>精力 '+person.energy+' · 被动月入 '+money(person.income)}</small></div>
    <div class="status">${person.mic?icon('mic'):person.listening?icon('listen'):''}${playerStatus(person)}</div></div>`).join('')
}
function selector(name,items,value){
  return `<div class="selector">${items.map((item,id)=>`<button data-do="${name}" data-id="${id}" type="button" aria-pressed="${value===id}">${item}</button>`).join('')}</div>`
}
function field(key,title,items,selected,description){
  const item=items[selected],job=key==='career'
  const label=job?'按行业选':'按主题选'
  return `<div class="profile-field"><div class="row"><h3>${title}<small>${new Set(items.map(entry=>entry.category)).size} 类 · ${items.length} 项</small></h3>
    <button data-do="${key}" data-id="-1" class="shuffle">${icon('random')}随机抽取</button></div>
    <button type="button" class="profile-pick" data-do="catalog" data-profile="${key}" data-id="${selected}" aria-haspopup="dialog">
      <span><small>${clean(item.category)}</small><b>${clean(item.name)}</b></span>
      <span><small>${job?'月薪':'圆梦现金'}</small><b>${money(job?item.salary:item.cost)}</b></span>
      <span>${label}${icon('arrow')}</span>
    </button>
    <p>${clean(description||item.vision||'保持财务自由，在平流层任一梦想格支付圆梦费用。')}</p></div>`
}
function selectCategory(target){
  const panel=target.closest('.profile-catalog')
  if(!panel) return
  const id=target.dataset.id
  for(const button of panel.querySelectorAll('[data-do=category]')) button.setAttribute('aria-pressed',String(button===target))
  const grid=panel.querySelector('.catalog-grid')
  for(const choice of grid.children) choice.hidden=id==='-1'?!choice.hasAttribute('data-large'):choice.dataset.group!==id
  grid.scrollTop=0
}
function waitingRoom(){
  const canStart=room.players.every(person=>person.online)
  const robots=room.target-room.players.length
  const me=mine()
  const seats=[2,3,4,5,6].map(size=>`<button data-do="size" data-size="${size}" aria-pressed="${room.target===size}" ${size<room.players.length?'disabled':''}>${size} 人</button>`).join('')
  return `<section class="lobby">
    <article class="identity-page">
      <div class="kicker">序章　/　20 岁</div>
      <div class="row intro-row"><h2>命运发来的第一手牌</h2>${button('shuffle',icon('random')+'全部重抽','soft')}</div>
      ${lanGuest?'':selectionField('profile-commands')}
      <div class="profile-field gender"><h3>角色性别</h3>${selector('gender',['男','女'],me.gender==='女'?1:0)}${button('cast',likeness(me.look)+'选择主角'+icon('arrow'),'audition')}</div>
      ${field('career','第一份工作',room.careers,me.career,`现金 ${money(me.cash)} · 负债 ${money(me.debt)} · 精力 ${me.energy} · 能力 ${me.skill} · 人脉 ${me.social}`)}
      ${field('dream','一生的梦想',room.dreams,me.dream)}
      ${introduction(me)}
    </article>
    <aside class="room-box">
      ${host?`<div id="invitation">${invitation()}</div>`:''}
      <div class="row"><h3>同行的人</h3><span>${room.players.length} 位真人 · ${robots} 位电脑</span></div>
      ${host?`<div class="selector seats">${seats}</div>`:''}
      ${members()}
      ${durationPicker(room.duration,host)}
      ${levelPicker(room.difficulty,host)}
      ${host?button('start',(canStart?'开启 '+room.target+' 人旅程':'等待离线玩家')+icon('arrow'),'primary full',!canStart):'<p>等待房主开始这段旅程</p>'}
      <small>${host?'下一页各自选择新手教学，准备好后自动开局':'选好角色后请通知房主'}</small>
    </aside></section>`
}
function invitation(){
  if(!host) return ''
  if(invite?.lan&&invite.state==='ready'){
    const connected=room.players.filter(person=>person.seat!==0&&person.online&&!person.bot).length
    return `<div class="share">
      ${invite.qr?`<img class="qr" src="data:image/png;base64,${invite.qr}" alt="同一 Wi-Fi 扫码加入">`:''}
      <div><b>同一 Wi-Fi · ${invite.qr?'扫码加入':'链接加入'}</b><small>${invite.qr?'手机用相机扫码，电脑打开链接':'请复制完整链接给同网好友'}</small>
      <input id="invite" readonly value="${clean(invite.url)}" aria-label="邀请链接">
      ${button('copy',icon('copy')+'复制邀请链接','primary')}</div></div>
      <div class="invite-check"><small role="status">${connected?'已有 '+connected+' 位好友连上这台 Mac':'等待好友连接 · 请保持 Mac 唤醒'}</small>
      ${room.players.length===1?button('retry','切换开房方式','plain'):''}</div>`
  }
  if(invite?.state==='solo') return `<div class="network">${button('retry',icon('wifi')+'邀请同一 Wi-Fi 的朋友','soft full')}</div>`
  if(invite?.state==='failed') return `<div class="network">${button('retry',icon('wifi')+'重新选择开房方式','soft full')}<small role="alert">${clean(invite.message)}</small></div>`
  return '<div class="network" role="status">正在生成邀请链接和二维码…</div>'
}
const secondsTo=stamp=>Math.max(0,Math.ceil((stamp-Date.now()-offset)/1000))
const clock=seconds=>numeral(Math.floor(seconds/60))+':'+numeral(seconds%60)
let sound
function unlockClock(){
  try{
    sound??=new AudioContext()
    if(['suspended','interrupted'].includes(sound.state)) sound.resume().catch(()=>{})
  }catch{}
}
function chime(){
  if(sound?.state!=='running') return
  for(const [frequency,delay,volume] of [[523,0,.09],[784,.09,.04],[1046,.13,.025]]){
    const oscillator=sound.createOscillator(),gain=sound.createGain(),now=sound.currentTime+delay
    oscillator.frequency.value=frequency
    gain.gain.setValueAtTime(.00001,now)
    gain.gain.exponentialRampToValueAtTime(volume,now+.03)
    gain.gain.exponentialRampToValueAtTime(.00001,now+2.5)
    oscillator.connect(gain).connect(sound.destination)
    oscillator.start(now)
    oscillator.stop(now+2.5)
  }
}
function timeBar(){
  return `<div class="life-clock"><span class="age"><strong>${room.age}</strong> 岁</span>
    <div class="life-line" style="--age:${100*room.bell/totalBells}%"><i></i></div>
    <div class="life-end">60</div><div class="countdown" title="距 60 岁">${icon('clock')}<span id="time-left"></span></div>
    <div class="next-bell">${chapter(room.age)}　·　第 ${room.bell} 声钟　·　下次 <span id="next-bell"></span></div></div>`
}
function tick(){
  if(room?.phase!=='playing'||!el('time-left')) return
  el('time-left').textContent=clock(secondsTo(room.endsAt))
  el('next-bell').textContent=clock(secondsTo(room.nextBell))
  const group=el('group-left')
  if(group) group.textContent=secondsTo(room.groupUntil)+' 秒'
  const turn=el('turn-left')
  if(turn){
    const remaining=secondsTo(room.deadline)
    if(ready) coach.countdown(room,seat,remaining)
    turn.textContent=remaining+' 秒'
    turn.classList.toggle('urgent',remaining<=10)
  }
}
setInterval(tick,250)
function portrait(me){
  return `<section class="personal">
    <div class="row"><div class="my-goal"><b>${careerName(me)}</b><small>${me.gender} · ${me.family} · ${me.flow}层</small></div>
      <div class="dream-text"><b>${dreamName(me)}</b><small>${dreamBudget(room.dreams[me.dream],me)}</small></div></div>
    <div class="row budget"><div><small>手中现金</small><b>${money(me.cash)}</b></div><div><small>月现金流</small><b class="${me.monthly<0?'down':'up'}">${signed(me.monthly)}</b></div>
      <div><small>月总收入</small><b>${money(me.totalIncome)}</b></div></div>
    ${streams(me)}<div class="freedom"><div style="width:${Math.min(100,me.income/(me.expense+1)*100)}%"></div></div>
    <div class="row goal"><span class="${me.free?'up':''}">${me.free?'已财务自由':'距财务自由还差 '+money(me.expense-me.income+1)+' / 月'}</span><span>月支出 ${money(me.expense)}</span></div>
    <div class="attributes">${[['精力',me.energy],['能力',me.skill],['人脉',me.social],['快乐',me.joy],['银翅膀',me.wings]].map(([label,value])=>`<div><small>${label}</small><b class="${label==='精力'&&value<=1?'down':''}">${value}</b></div>`).join('')}</div>
    <div class="tools">${button('book',icon('chart')+'财务报表','soft')}${button('album',icon('rules')+'人生记录','soft')}${button('roster',icon('people')+'同桌','soft')}</div></section>`
}
function tableSeats(){
  return `<div class="table-seats">${room.players.map(player=>`<button class="chair ${player.seat===room.active?'active':''}" data-do="roster" style="--seat:${palette[player.seat]}">${seatLabel(player)}
    <span><b>${player.seat===seat?'我':playerLabel(player)}</b><small>${playerStatus(player)}</small></span>${player.mic?icon('mic'):''}</button>`).join('')}</div>`
}
function die(value){
  const dots=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]]
  return `<span class="die" role="img" aria-label="${value} 点">${Array.from({length:9},(_,index)=>dots[value].includes(index)?'<i></i>':'<span></span>').join('')}</span>`
}
function diceRow(){
  if(!room.dice.length) return ''
  return `<div class="dice-row">${room.dice.map(die).join('')}<span>前进 ${room.dice.reduce((sum,item)=>sum+item,0)} 格</span></div>`
}
function pending(){
  const offer=room.partnership
  const owner=offer.owner===seat,confirmed=offer.accepted.includes(seat)
  return `<section class="pending">
    <h3>${owner?'等待合伙人确认':named(offer.owner)+' 邀你合伙'} · ${clean(offer.name)}</h3>
    <p>你的出资 ${money(offer.cost)} · 月入 ${signed(offer.income)} · 个人精力 −${offer.energy}</p>
    <small>${offer.seats.map(id=>named(id)+(offer.accepted.includes(id)?' ✓':' …')).join('　')}</small>
    ${offer.error?'<small class="down">'+clean(offer.error)+'</small>':''}
    <div class="row">${button('cancel',owner||confirmed?'撤回':'婉拒','soft')}${!owner&&!confirmed?button('accept','同意合伙','primary',!!offer.error):'<small>全员同意后才扣款</small>'}</div></section>`
}
function choices(event){
  return `<div class="options${event.kind==='结算日'?' settlement':''}">${event.options.map((option,index)=>`<button type="button" class="choice" data-do="choose" data-id="${index}" ${option.error?'disabled':''}><span><b>${clean(option.name)}</b>${option.desc?'<small>'+clean(option.desc)+'</small>':''}${option.error?'<small class="down">'+clean(option.error)+'</small>':''}</span>${icon('arrow')}</button>${index===0&&event.joint?button('partners',icon('people')+'邀人合伙 · 查看分摊','soft up'):''}`).join('')}</div>`
}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const fullMap=()=>board(room,seat)
function showMap(){
  modal.classList.add('map-modal')
  dialog('全局地图',`<div id="large-map">${fullMap()}</div><div class="map-legend">${legend()}</div>`)
}
modal.addEventListener('close',()=>modal.classList.remove('map-modal'))
function legend(){
  return '<span>平流 · 大圈</span><span>普通 · 小圈</span><span>逆流层</span><em>白圈是我　▾ 正在行动</em>'
}
let order
function ticket(me){
  const key=[room.startedAt,room.event.id,seat].join('/')
  if(order?.key!==key){
    const selected=room.featured
    order={key,code:selected,side:'buy',lots:1}
  }
  return `<div id="exchange">${exchange(room,me,order)}</div>`
}
function orderAction(action,target){
  const panel=el('exchange')
  const guest=room.participation?.mode==='stocks'
  if(!panel||(!guest&&(room.active!==seat||room.waitingForTable))||!room.event||order?.key!==[room.startedAt,room.event.id,seat].join('/')) return
  if(action==='trade'){
    const request=guest?{type:'participate',action:'trade'}:{type:'trade'}
    return send({...request,round:room.round,eventId:room.event.id,code:order.code,side:order.side,lots:order.lots})
  }
  if(action==='buy'||action==='sell'){
    order.side=action
    order.lots=1
  }else{
    const max=Number(el('lots').max)
    order.lots=action==='all-lots'?max:Math.max(1,Math.min(max,(Number.isInteger(order.lots)?order.lots:0)+(action==='more'?1:-1)))
  }
  panel.innerHTML=exchange(room,mine(),order)
}
document.addEventListener('input',event=>{
  if(event.target.id!=='lots'||!order||!el('order-ticket')) return
  order.lots=event.target.valueAsNumber
  el('order-ticket').innerHTML=tradeTicket(room,mine(),order)
})
function showProtections(){
  const me=mine()
  const reverse=room.active===seat&&room.event?.kind==='逆流'&&room.event.drawn
  const held=Object.keys(me.covers).filter(key=>me.covers[key])
  const instructions=reverse?'自己判断哪项能应对这张逆流牌。常规处理或超时后，本次无法补用。':
    '机会格有时会出现保障牌，抽到后才能选择购买。翻开逆流牌后，请主动使用对应的保障。'
  const items=held.map(cover=>{
    const {名称,说明,可重复}=room.protections[cover]
    return `<section><div><b>${clean(名称)}</b>　<span>${可重复?'本局可重复使用':'可用 1 次'}</span><small>${clean(说明)}</small></div>
      ${reverse?`<button data-do="claim" data-cover="${clean(cover)}" class="primary">使用</button>`:''}</section>`
  }).join('')
  dialog('我的保障',`<div id="my-covers"><span>${held.length?'已持有 '+held.length+' 项':'暂未持有保障'}</span><p>${instructions}</p>${items}</div>`)
}
function takeover(offer,event){
  return `<div class="row"><span class="type-tag">${clean(event.kind)} · 同桌接手</span><b id="group-left"></b></div>
    <h2>${clean(event.title)}</h2><p>${clean(offer.story)}</p>
    <div class="offer-details">${clean(offer.desc)}</div>
    <p>${named(room.active)} 已放弃，先确认的玩家独自接手，无需再付考察费。</p>
    <div class="row offer-actions">${button('pass','放弃','soft')}${button('take','确认接手','primary',!!offer.error)}</div>`
}
function stockPanel(event,me,guest){
  const pending=room.stockPending
  const label=event.kind==='股票'?'股票投资':'行情更新'
  const note=guest?'本次只交易牌面股票，独立买卖一笔或放弃。':event.story
  return `<div class="row stock-title"><span class="type-tag">${label}</span><small>待确认 ${pending.length} 人</small>${guest?button('pass','本次放弃','soft'):''}</div>
    <p>${event.kind==='行情'?'<b>'+clean(event.title)+'</b>　':''}${clean(note)}</p>${ticket(me)}${guest?'':choices(event)}`
}
function restButton(me){
  const {gain,free,cost,error}=me.rest
  const terms=error||(free?'免费 · 剩 '+free+' 次':'付 '+money(cost))
  return button('rest','<span>本轮不参加'+(gain?' · +'+gain+' 精力':'')+'<small>'+terms+'</small></span>','rest-turn',!!error)
}
function actionPanel(me){
  const {event,partnership,participation}=room
  const myTurn=room.active===seat&&!room.waitingForTable
  if(!partnership&&!participation&&(!event||event.draw||!myTurn)) return ''
  const trading=event?.drawn&&['股票','行情'].includes(event.kind)
  const tool=event.kind==='逆流'?button('protect',icon('shield')+'我的保障','soft'):diceRow()
  const detail=partnership?pending():trading?stockPanel(event,me,!!participation):participation?takeover(participation,event):
    `<div class="card-title row"><span class="type-tag">${event.candidate?'伴侣':clean(event.kind)}牌</span>${tool}</div>${event.candidate?'':seal(event.kind)}
      <h2>${clean(event.title)}</h2>${event.candidate?encounter(event.candidate):''}<p>${clean(event.story)}</p>${choices(event)}`
  return `<div class="card-stage"><div class="action-panel ${trading?'stock-panel':event.kind==='机会'?'fee-options':''}">
    <div class="card-lining">${detail}</div></div></div>`
}
function scene(room,me,animation){
  const actor=personAt(room.active),own=actor.seat===seat
  const {event,partnership}=room
  const draw=own&&!partnership&&event?.draw
  const waiting=room.stockPending?.length&&!room.stockPending.includes(seat)
  const label=me.eliminated?'已淘汰 · 观战中':me.won?'已圆梦 · 观战中':room.participation?'同桌机会':room.waitingForTable||waiting?'等待同桌':own?'轮到你了':named(actor.seat)+' 的回合'
  const tile=room.tracks[me.flow][me.position]
  const available=own&&!event&&!partnership
  const action=available?button('roll',icon('dice')+'掷骰前进','roll-gold primary')+
    (me.wings?button('wings','银翅膀 · 掷三骰','plain'):'')+restButton(me):draw?`<span class="draw-call">${event.kind==='结婚'?'点击牌堆 · 抽取伴侣':event.kind==='保障'?'机会 · 免费翻开保障牌':'点击牌堆 · 抽取顶牌'}</span>`:
    waiting?`<div class="other-turn">等待 ${room.stockPending.map(id=>named(id)+(personAt(id).online?'':'（重连中）')).join('、')} 确认</div>`:
    room.waitingForTable&&!room.participation?`<div class="other-turn">等待同桌接手 · <b id="group-left"></b></div>`:
    !own?`<div class="other-turn">${!actor.online?'等待重连':event?named(actor.seat)+' 正在处理'+clean(event.kind):'等待 '+named(actor.seat)+' 掷骰'}</div>`:''
  const panel=!!(partnership||room.participation||own&&!room.waitingForTable&&event&&!event.draw)
  const pack=draw||animation.draw?`<div class="pack">${deck(event.kind,!!draw,animation.draw?'drawing':'rest')}</div>`:''
  return `<article class="theatre ${animation.roll?'is-moving':''} ${animation.draw?'is-dealing':''} ${panel?'reading':''}" style="--delay:${animation.delay}ms">
    ${table(room,seat,palette)}
    ${stage(room,me,label)}
    ${miniMap(room,seat)}
    <div class="right-file"><button class="glance" data-do="profile" aria-label="查看我的人生状态">
      <span class="self"><span class="avatar face" style="--seat:${palette[seat]}">${likeness(me.look)}</span>
        <span><strong translate="no">${clean(me.name)}</strong><small>${careerName(me)}</small></span></span>
      <span class="amount"><small>${icon('wallet')} 手中现金</small><b>${money(me.cash)}</b></span>
      <span class="amount"><small>${icon('chart')} 月现金流</small><b class="${me.monthly<0?'down':'up'}">${signed(me.monthly)}</b></span>
      <span class="vitality ${me.energy<=1?'down':''}"><small>${me.energy} / 10　 精力</small><i style="--energy:${Math.max(0,me.energy)*10}%"></i></span>
    </button>${portfolio(me,room.protections)}</div>
    <div class="frontline">
      <div class="destination"><span>${clean(own&&event?event.kind:tile)}</span>${clean(locationTitle(room,seat))}</div>
      <div class="turn-control">${action}</div>
    </div>
    ${pack}
    ${animation.roll?`<div class="throw-result">${diceRow()}</div>`:''}
    ${tableSeats()}
    <div class="film-tools">${button('protect',icon('shield')+'保障')}${button('book',icon('chart')+'财务报表')}${button('draws',icon('cards')+'抽牌记录')}${button('album',icon('rules')+'人生记录')}</div>
    ${room.log.length?`<button class="last-move" data-do="log"><span>同桌动态</span><b>${clean(room.log.at(-1))}</b>${icon('arrow')}</button>`:''}
    ${actionPanel(me)}
  </article>`
}
function game(me,animation){
  return `<section class="game-grid">${scene(room,me,animation)}</section>`
}
function animationFor(previous){
  const moving=room.phase==='playing'&&previous?.phase==='playing'&&previous!==room&&!reducedMotion()
  const sameTurn=moving&&room.active===seat&&previous.active===seat&&previous.round===room.round
  const roll=sameTurn&&!previous.event&&!!room.event
  const draw=!!(sameTurn&&previous.event?.draw&&room.event?.drawn)
  const duration=moving?travelTime(room,previous,seat):0
  return {roll,draw,duration,delay:draw?1320:duration}
}
function shuffleSound(){
  if(sound?.state!=='running') return
  const paper=sound.createBuffer(1,Math.floor(sound.sampleRate*.17),sound.sampleRate)
  const samples=paper.getChannelData(0)
  for(let index=0;index<samples.length;index++) samples[index]=(Math.random()*2-1)*(1-index/samples.length)
  for(const offset of [0,.1,.18,.26,.34,.42,.63,.98]){
    const source=sound.createBufferSource(),filter=sound.createBiquadFilter(),volume=sound.createGain()
    source.buffer=paper
    source.playbackRate.value=offset>.6 ? .77 : 1.5
    filter.type='bandpass'
    filter.frequency.value=offset>.6?1150:2600
    volume.gain.value=.11
    source.connect(filter).connect(volume).connect(sound.destination)
    source.start(sound.currentTime+offset)
  }
}
let draft=[]
function openPartners(){
  draft=[]
  const candidates=room.players.filter(person=>person.seat!==seat)
  dialog('邀请合伙人',`<p>选择愿意一起做「${clean(room.event.title)}」的同桌。各自支付精力，不可借用。项目款和${room.event.kind==='副业'?'副业月入':'被动月入'}按人数平分。</p>
    <div class="candidates">${candidates.map(person=>`<button data-do="partner" data-id="${person.seat}" aria-pressed="false" ${person.left||person.won||person.eliminated||!person.online?'disabled':''}>${named(person.seat)}<small>精力 ${person.energy} · 能力 ${person.skill} · 人脉 ${person.social}</small></button>`).join('')}</div>
    <div id="estimate"></div>${button('propose','发出邀请','primary full',true)}`)
  estimate()
}
function estimate(){
  const group=[seat,...draft].sort((a,b)=>a-b)
  const joint=room.event.joint
  const portion=(total,index)=>Math.floor(total/group.length)+Number(index<total%group.length)
  el('estimate').innerHTML=`<h3>${group.length===1?'独资对照':group.length+' 人分摊'}</h3>${group.map((id,index)=>`<div class="breakdown"><div class="row"><b>${named(id)}</b><span>出资 ${money(portion(joint.cost,index))} · 月入 ${signed(portion(joint.income,index))}</span></div></div>`).join('')}
     <p>每人精力 −${joint.energy}${joint.requireSkill?' · 能力至少 '+joint.requireSkill:''}${joint.requireSocial?' · 人脉至少 '+joint.requireSocial:''}。全员同意后成交，发起人已付的考察费不分摊。</p>`
  modal.querySelector('[data-do=propose]').disabled=!draft.length
}
function togglePartner(target){
  const id=Number(target.dataset.id)
  draft=draft.includes(id)?draft.filter(value=>id!==value):[...draft,id]
  target.setAttribute('aria-pressed',draft.includes(id))
  estimate()
}
function ledger(){
  dialog('我的财务报表',statement(room,mine())+button('close','返回','soft full'))
}
function requestDraws(before){
  if(!before) dialog('我的抽牌记录','<div id="my-draws">正在翻阅…</div>')
  send({type:'drawHistory',before})
}
function album(){
  const records=mine().history
  dialog('我的人生记录',`${button('draws','查看抽牌记录','soft full')}<small>最近 ${records.length} 条 · 按发生时间倒序</small>${[...records].reverse().map(record=>`<article class="memory-text">
    <b>${record.age} 岁 · ${clean(record.title)}</b>
    <p>${clean(record.story||'')}<br>${clean(record.decision||'')}</p>
    <small>${record.flow}层 · 精力 ${record.energy} · 月现金流 ${signed(record.monthly)}</small>
    <div class="row">现金 ${money(record.cash)}<span>本次 ${signed(record.change)}</span></div></article>`).join('')||'<p>你的第一步会记录在这里。</p>'}`)
}
function ending(me){
  const winners=room.winners.map(named)
  const headline=me.won?'你走到了梦想那里':me.eliminated?'停下来，回望来路':room.age===60?'六十岁，回到那座桥':'这一程，告一段落'
  const snapshots=chapters.map((title,index)=>{
    const age=20+index*10
    const record=me.history.filter(item=>decade(item.age)===age).at(-1)
    if(!record) return ''
    return `<button data-do="album"><img src="${photo(age)}" alt=""><span>${age} 岁 · ${title}</span><small>${clean(record.title)} · ${clean(record.decision)}</small></button>`
  }).join('')
  return `<section class="ending"><div class="kicker">终章　/　${room.age} 岁</div><h2>${headline}</h2>
    <div class="letter">${clean(me.ending||room.reason)}<br>${winners.length?'实现梦想的人　'+winners.join('、'):'本局还没有人同时达成财务自由和梦想。'}</div>
    <div class="frames">${snapshots}</div><div class="outcome"><div><h3>${dreamName(me)} · ${me.achieved?'已完成':'未完成'}</h3><small>${me.family} · 精力 ${me.energy} · 净资产 ${money(me.worth)} · 月现金流 ${signed(me.monthly)}</small></div>
    <div class="tools">${button('draws','抽牌记录','soft')}${button('album','人生记录','soft')}${button('book','财务报表','soft')}${button('roster','同桌结局','soft')}${host?button('replay','再走一生','primary'):''}</div></div></section>`
}
let boardTimer,lastBoard='',lastImage=0
function sendGuideTitle(){
  const client=socket
  const card=document.createElement('canvas')
  card.width=480
  card.height=270
  const brush=card.getContext('2d')
  brush.fillStyle='#131328'
  brush.fillRect(0,0,card.width,card.height)
  brush.textAlign='center'
  brush.fillStyle='#ffe3b4'
  brush.font='bold 42px serif'
  brush.fillText('Life Orbit',240,130)
  brush.font='20px sans-serif'
  brush.fillText(language()==='en'?'Life simulation · Ages 20–60':'人生沙盘　20 — 60 岁',240,180)
  card.toBlob(async blob=>{
    if(!blob||blob.size>65536) return
    const data=await blob.arrayBuffer()
    if(client!==socket||!ready||client.readyState!==WebSocket.OPEN||room?.presenterState!=='online'||!room.autoGuide) return
    const packet=new Uint8Array(data.byteLength+1)
    packet[0]=0x50
    packet.set(new Uint8Array(data),1)
    client.send(packet)
  },'image/jpeg',.8)
}
function publishBoard(movement){
  clearTimeout(boardTimer)
  if(!host||!ready||!room?.shareBoard||room.presenterState!=='online'||room.phase!=='playing'){
    lastBoard=''
    return
  }
  const sceneId=()=>[room?.startedAt,room?.round,room?.event?.id,room?.bell].join('-')
  const scene=sceneId()
  if(scene===lastBoard)return
  boardTimer=setTimeout(()=>{
    const table=document.querySelector('.flight-table')
    if(!table||!room?.shareBoard||!ready||room.presenterState!=='online'||!table.width)return
    const preview=document.createElement('canvas')
    preview.width=640
    preview.height=Math.round(640*table.height/table.width)
    const brush=preview.getContext('2d')
    brush.fillStyle='#171723'
    brush.fillRect(0,0,preview.width,preview.height)
    brush.drawImage(table,0,0,preview.width,preview.height)
    preview.toBlob(blob=>{
      if(room?.phase!=='playing'||sceneId()!==scene||!blob||blob.size>96*1024||!ready||!room?.shareBoard||room.presenterState!=='online'||socket?.readyState!==WebSocket.OPEN)return
      lastBoard=scene
      lastImage=Date.now()
      socket.send(blob)
    },'image/jpeg',.75)
  },Math.max(1300,movement+100,lastImage+1100-Date.now()))
}
function render(previous=room){
  const commands=room.phase==='waiting'&&!room.tutorial?el('profile-commands'):null
  const currentOrder=previous?.event?.id===room.event?.id&&el('exchange')?el('exchange'):null
  const orderScroll=currentOrder?.closest('.action-panel')?.scrollTop
  const editing=currentOrder&&document.activeElement===el('lots')
  const animation=animationFor(previous)
  document.body.dataset.phase=room.phase
  document.body.dataset.flow=mine()?.flow||''
  renderNav()
  publishBoard(animation.duration)
  view.innerHTML=presenterBar()+(room.tutorial?tutorialPage(room,seat):room.phase==='waiting'?waitingRoom():room.phase==='finished'?ending(mine()):game(mine(),animation))
  if(commands) el('profile-commands').replaceWith(commands)
  if(currentOrder&&el('exchange')){
    el('exchange').replaceWith(currentOrder)
    currentOrder.closest('.action-panel').scrollTop=orderScroll
    if(editing) el('lots').focus({preventScroll:true})
  }
  updateAddress()
  camera.mount(el('camera-slot'),room.useRealtime&&room.presenterState==='online'&&room.phase!=='finished')
  if(room.phase==='playing'){
    orient(room,previous,animation.duration,sound)
    if(animation.draw) shuffleSound()
    if(el('large-map')&&modal.open) el('large-map').innerHTML=fullMap()
  }
  coach.update(room,seat,previous,animation.delay)
  tick()
}
function clearSession(text){
  voiceApprovals.clear()
  weddingNews(null)
  endDirect(false)
  voice.clearPresenter()
  camera.stop()
  coach.reset()
  setSubtitle()
  presenterImage=''
  resetDictation()
  stopChapter()
  document.querySelector("dialog.casting")?.close()
  draft=[]
  clearTimeout(reconnect)
  ready=false
  socket?.close()
  socket=null
  voice.stop()
  saveSession(storageKey,null)
  key=room=invite=null
  el('offline').hidden=true
  modal.close()
  home()
  if(text&&join&&el('join-error')){
    el('join-error').textContent=text
    el('name').value=nickname
    el('enter').querySelector('[data-do=enter]').innerHTML='重新加入'+icon('arrow')
  }else if(text) notice(text)
}
const entryRetryDelays=[700,1600],entryTimeout=8000
function connecting(attempt){
  const text=attempt?'连接中断，正在重试 '+attempt+' / '+entryRetryDelays.length:'正在连接房主…'
  view.innerHTML=`<section class="entry-progress" role="status"><div><div class="spinner"></div><strong>${text}</strong><small>正在通过邀请链接进入房间</small></div></section>`
}
function connect(data,attempt=0){
  clearTimeout(reconnect)
  if(socket&&!ready) socket.close()
  const joining=!!join&&!room
  if(joining) connecting(attempt)
  let client,sent=false,timeout
  function disconnected(){
    clearTimeout(timeout)
    if(client!==socket) return
    socket=null
    ready=false
    if(joining&&!room){
      const resume=key&&{type:'resume',key}
      if((resume||!sent)&&attempt<entryRetryDelays.length){
        connecting(attempt+1)
        reconnect=setTimeout(()=>connect(resume||data,attempt+1),entryRetryDelays[attempt])
        return
      }
      if(resume){
        view.innerHTML=`<section class="entry-progress"><div><strong>暂时无法恢复座位</strong><small>请检查网络和房主的连接，保留此页面重试。</small>${button('resume-seat','重新连接','primary')}</div></section>`
        return
      }
      return clearSession(lanGuest?'请和房主连同一 Wi-Fi，允许本地网络访问，再打开最新邀请。访客 Wi-Fi 可能禁止设备互连。':'暂时连不上主机，请检查主机是否仍在运行。')
    }
    endDirect(false)
    voice.clearPresenter()
    camera.stop()
    coach.interrupt()
    setSubtitle()
    stopDictation()
    stopChapter()
    voice.stop()
    if(!key) return clearSession('无法连接主机，请检查网络后重试')
    el('offline').hidden=false
    reconnect=setTimeout(()=>connect({type:'resume',key}),1800)
  }
  socket=null
  try{client=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/live')}
  catch{client=null;return disconnected()}
  socket=client
  client.binaryType='arraybuffer'
  timeout=setTimeout(()=>{
    if(client!==socket||ready) return
    client.close()
    disconnected()
  },joining?entryTimeout:12000)
  client.onclose=disconnected
  client.onopen=()=>{
    if(socket!==client) return
    client.send(JSON.stringify({...data,host,join,language:language()}))
    sent=true
  }
  client.onmessage=event=>{
    if(client!==socket) return
    if(event.data instanceof ArrayBuffer){
      if(!ready||!event.data.byteLength) return
      const tag=new Uint8Array(event.data,0,1)[0]
      if(tag<6) return voice.receive(event.data)
      if(document.hidden||dictating()&&!guideIds[tag-7]?.startsWith('age')) return
      if(tag===6) return voice.receive(event.data,sound)
      const id=guideIds[tag-7]
      if(id&&coach.accept(id)&&voice.receive(event.data,sound)) coach.speaking(id)
      return
    }
    const message=JSON.parse(event.data)
    if(message.home){
      clearTimeout(timeout)
      saveSession(storageKey,null)
      key=null
      if(!el('home-api')) home()
      apiStatus(message)
      return
    }
    if(typeof message.camera==='boolean') return camera.ack(message.camera)
    if(message.drawHistory){
      if(modal.open&&el('my-draws')){
        el('my-draws').innerHTML=drawPage(message.drawHistory)
        modal.scrollTop=0
      }
      return
    }
    if(message.presenter?.type==='clear'){
      voice.clearPresenter()
      setSubtitle()
    }
    if(message.presenter?.type==='subtitle'){
      const {text,guide}=message.presenter
      if(!guide||coach.accept(guide)) setSubtitle(text,!!guide)
    }
    if(message.presenter?.type==='video'&&el('presenter-frame')){
      const frame=el('presenter-frame')
      frame.hidden=false
      frame.src=presenterImage='data:image/jpeg;base64,'+message.presenter.jpeg
    }
    if(message.replaced) return clearSession('座位已在另一个页面打开')
    if(message.ended||message.entry){
      clearSession(message.ended||message.error)
      return
    }
    if(message.error){if(modal.open) modal.close();if(room) render();return notice(message.error)}
    if(message.key){key=message.key;saveSession(storageKey,key)}
    if(message.invite){
      invite=message.invite
      if(invite.lan){
        if(voiceState.mic||voiceState.busy||voiceState.listening) voice.stop()
      }
      if(room){
        renderNav()
        updateAddress()
      }
      if(el('invitation')) el('invitation').innerHTML=invitation()
    }
    if(message.state){
      const live=ready
      ready=true
      clearTimeout(timeout)
      el('offline').hidden=true
      const next=message.state,previous=room
      next.careers??=previous?.careers
      next.dreams??=previous?.dreams
      const changedPhase=previous?.phase!==next.phase||!!previous?.tutorial!==!!next.tutorial
      const moved=previous?.round!==next.round||previous?.event?.id!==next.event?.id
      const offer=next.partnership?.id!==previous?.partnership?.id
      const invited=!!next.participation&&(moved||!previous?.participation)
      if(changedPhase||invited||(moved&&el('my-covers'))||((moved||offer)&&el('estimate'))) modal.close()
      if(changedPhase||moved) stopDictation()
      if(changedPhase||next.tutorial&&previous?.tutorial?.[message.seat]!==next.tutorial[message.seat]) window.scrollTo(0,0)
      room=next
      seat=message.seat
      offset=message.time-Date.now()
      if(host&&room.presenterState==='online'&&room.autoGuide&&(!live||previous?.presenterState!=='online'||!previous.autoGuide)) sendGuideTitle()
      if(direct&&room.toPresenter){
        clearTimeout(direct.timeout)
        direct.confirmed=true
      }
      if(direct&&(room.presenterState!=='online'||(direct.confirmed&&!room.toPresenter))) endDirect(false)
      if(modal.open&&el('my-draws')&&moved&&previous?.active===seat) send({type:'drawHistory'})
      if(modal.open&&modal.querySelector('.statement')&&(moved||offer||room.difficulty!==previous?.difficulty)) ledger()
      if(previous?.phase==='playing'&&room.bell>previous.bell){
        chime()
        notice(room.age+' 岁 · 第 '+room.bell+' 声钟')
      }
      if(room.presenterState!=='online'){
        setSubtitle()
        presenterImage=''
        voice.clearPresenter()
      }
      if(offer&&room.partnership&&room.partnership.owner!==seat&&modal.open) modal.close()
      if(offer&&previous?.partnership&&!room.partnership) notice((mine().holdings?.length||0)>(previous.players.find(person=>person.seat===seat)?.holdings?.length||0)?'合伙已成立':'合伙已取消，未扣合伙款')
      const ownAction=room.active===seat||room.partnership||room.participation
      if(room.event?.drawn&&previous?.event?.draw) notice('')
      const last=mine().history?.at(-1)
      const responded=previous?.participation&&!room.participation
      if(live&&last&&last.round===previous?.round&&room.bell===previous?.bell){
        if((responded||previous.active===seat&&!previous.waitingForTable&&room.waitingForTable)&&last?.title===previous.event?.title)
          notice(last.decision+' · '+last.story)
        else if(moved&&previous.active===seat&&previous.event?.kind==='保障'&&last.change<0)
          notice(last.decision+' · 已支付 '+money(-last.change)+'，可在「保障」查看')
        else if(moved&&previous.active===seat&&previous.event?.kind==='逆流'&&last.decision.startsWith('使用'))
          notice(last.decision+' · '+last.story)
      }
      if(changedPhase){
        document.querySelector('dialog.casting')?.close()
        stopChapter()
      }else if(ownAction&&(moved||offer||invited)) stopChapter()
      render(live?previous:null)
      if(room.phase==='waiting') weddingNews(null)
      else if(live&&previous?.phase==='playing'&&room.wedding&&previous.wedding?.round!==room.wedding.round) weddingNews(room.wedding)
      if(live&&previous?.phase==='playing'&&previous.active===seat&&moved){
        const record=mine().history.at(-1)
        if(!previous.waitingForTable&&['结算日','股票','行情'].includes(previous.event?.kind)&&previous.event.draw!==true&&record?.round===previous.round&&room.bell===previous.bell)
          notice(record.decision+' · '+record.story)
        if(record?.round===previous.round&&record.decision==='本轮不参加') notice('原地休息 · '+record.story)
        if(record?.energyRoll&&record.round===previous.round){
          notice('')
          el('toast').innerHTML='<span class="energy-result">'+die(record.energyRoll)+'<span>'+clean(record.story)+'</span></span>'
        }
        if(record?.moment&&record.round===previous.round){
          playChapter(record,mine(),room.handoff)
          if(document.querySelector('dialog.life-film[open]')) coach.talking(0)
        }
      }
      if((moved||offer||invited)&&room.phase==='playing'&&ownAction&&!changedPhase){
        const scene=document.querySelector('.theatre')
        const bounds=scene.getBoundingClientRect()
        if(bounds.top<0||bounds.bottom>innerHeight+40) scene.scrollIntoView({block:'nearest'})
      }
    }
  }
}
function askNetwork(){
  dialog('选择开房方式',`<div class="room-modes">
    ${room?'<small>切换后原链接失效，请重新邀请好友。</small>':friendEdition?'<small>共享语音使用分享者的额度。授权中心只接收随机安装标识、授权信息和申请用途。游戏标题图、点名用的昵称、对局信息、棋盘和你主动开启的音视频由本机发给语音服务。麦克风和摄像头默认关闭。</small>':'<small>配置实时协议后，小星会自动连接语音服务，入座后共享标题图、点名用的昵称、对局信息和棋盘，可能持续计费。可在房间内关闭，麦克风默认关闭。</small>'}
    <section class="lan-choice"><b>${icon('wifi')} 和朋友坐在一起</b>
      <small>用本机内网地址生成邀请。昵称和对局以明文传输，仅用于可信 Wi-Fi。房主能问小星，普通局域网链接不支持访客开麦。</small>
      ${button('lan','同一 Wi-Fi 开房'+icon('arrow'),'primary full')}</section>
    ${button('offline',room?'关闭邀请 · 仅本机':'本机开局 · 匹配电脑','plain full')}</div>`)
}

let nickname=''
function enter(lan){
  unlockClock()
  modal.close()
  view.innerHTML='<div class="spinner"></div>'
  connect({type:'enter',name:nickname,lan})
}
document.addEventListener('submit',event=>{
  event.preventDefault()
  nickname=el('name').value.trim()
  if(!nickname){el('name').focus();return}
  modal.close()
  if(host) askNetwork()
  else enter(false)
})
document.addEventListener('click',async event=>{
  const target=event.target.closest('button')
  if(!target||target.disabled) return
  const action=target.dataset.do
  if(target.dataset.camera==='allow') notice('')
  if(['gender','career','dream','shuffle'].includes(action)) clearChoiceHint(el('profile-commands'))
  if(audition&&target.matches('.person,.tint,.length,#prev,#next')) clearChoiceHint(el('cast-voice'))
  if(target.dataset.dictate){
    if(direct) endDirect()
    coach.interrupt()
  }
  if((room&&sound?.state!=='running')||['start','roll','begin','wings','draw','coach-sound'].includes(action)) unlockClock()
  switch(action){
    case 'skip-intro': return coach.skip()
    case 'coach-sound': return coach.toggle()
    case 'rules': return rules()
    case 'present': return presenterOptions()
    case 'withboard': case 'activate':
      modal.close()
      unlockClock()
      return send({type:'presenter',enable:true,board:action==='withboard'})
    case 'address': return toggleTalk('host')
    case 'voice-info': return voiceDetails()
    case 'lan-help': return lanVoiceHelp()
    case 'reconnect-voice':
      modal.close()
      unlockClock()
      return send({type:'presenter',retry:true})
    case 'resume-voice':
      modal.close()
      if(room.autoGuide&&el('coach-sound').dataset.active!=='true') return coach.toggle()
      return unlockClock()
    case 'legacy-address': return addressPresenter()
    case 'direct':
      modal.close()
      voiceApprovals.add('host')
      return beginDirect()
    case 'agree-table':
      modal.close()
      voiceApprovals.add('table')
      if(!document.hidden&&ready&&!lanGuest&&!invite?.lan) return voice.unmute()
      return
    case 'forward': modal.close();return send({type:'address',enable:true})
    case 'profile': return dialog('我的人生状态',portrait(mine()))
    case 'book': return ledger()
    case 'draws': return requestDraws()
    case 'older': return requestDraws(Number(target.dataset.id))
    case 'difficulty': return send({type:'difficulty',difficulty:Number(target.dataset.id)})
    case 'close': return modal.close()
    case 'listen': endDirect();return voiceState.listening?voice.stop():voice.listen()
    case 'mic': case 'table-mic': return toggleTalk('table')
    case 'leave': return dialog(host?'解散房间？':'退出房间？',`<p>${host?'所有人都会离开，邀请链接和本局进度将失效。':'开局后主动退出将放弃本局，无法再次入座。'}</p><div class="row">${button('close','取消','soft')}${button('quit',host?'确认解散':'确认退出','dark')}</div>`)
    case 'quit': modal.close();endDirect();camera.stop();voice.stop();send({type:'leave'});return
    case 'learn': case 'tutorial-next': case 'tutorial-prev': case 'skip-tutorial': case 'finish-tutorial':
      if(room.tutorial) return send({type:'tutorial',action,step:room.tutorial[seat]})
      return
    case 'start': case 'replay': return send({type:action})
    case 'resume-seat': if(key&&!room&&join) connect({type:'resume',key});return
    case 'retry': return askNetwork()
    case 'size': return send({type:'target',target:Number(target.dataset.size)})
    case 'lan': case 'offline': {
      modal.close()
      const lan=action==='lan'
      if(room) return send({type:'retry',lan})
      return enter(lan)
    }
    case 'copy':
      try{await navigator.clipboard.writeText(invite.url);notice('邀请链接已复制')}
      catch{el('invite')?.select();notice('请手动复制选中的链接')}
      return

    case 'begin': return signIn()
    case 'roster': return dialog('同桌的人',members())
    case 'log': return dialog('同桌动态',room.log.slice().reverse().map(entry=>'<p class="breakdown">'+clean(entry)+'</p>').join(''))
    case 'portfolio': return dialog('我的持股和副业',portfolio(mine(),room.protections,true)+button('book','财务报表','soft full'))
    case 'album': return album()
    case 'duration': case 'extended-duration': return send({type:'duration',duration:durations[Number(target.dataset.id)]})
    case 'cast': return showCast()
    case 'catalog': {
      if(room?.phase!=='waiting') return
      const key=target.dataset.profile,job=key==='career'
      dialog(job?'按行业选职业':'按主题选梦想',profileCatalog(key,job?room.careers:room.dreams,mine()[key]))
      return
    }
    case 'category': return selectCategory(target)
    case 'shuffle': return send({type:'profile',career:-1,dream:-1,gender:'随机'})
    case 'gender': case 'career': case 'dream': {
      const {career,dream,gender}=mine()
      const id=Number(target.dataset.id)
      if(target.closest('.profile-catalog')) modal.close()
      return send({type:'profile',career,dream,gender,[action]:action==='gender'?['男','女'][id]:id})
    }
    case 'map': return showMap()
    case 'protect': return showProtections()
    case 'claim':
      modal.close()
      return send({type:'claim',cover:target.dataset.cover,round:room.round,eventId:room.event?.id})
    case 'pass': case 'take':
      return send({type:'participate',action,round:room.round,eventId:room.event.id})
    case 'buy': case 'sell': case 'more': case 'less': case 'all-lots': case 'trade': return orderAction(action,target)
    case 'draw':
      target.disabled=true
      return send({type:'draw',round:room.round,eventId:room.event.id})
    case 'partners': return openPartners()
    case 'partner': return togglePartner(target)
    case 'rest': return send({type:'rest',round:room.round})
    case 'roll': case 'wings': return send({type:'roll',wings:action==='wings',round:room.round})
    case 'propose':
      modal.close()
      return send({type:'propose',round:room.round,index:0,seats:draft,eventId:room.event.id})
    case 'accept': case 'cancel':
      return send({type:action,id:room.partnership.id,round:room.round,eventId:room.event.id})
    case 'choose':
      return send({type:'choose',round:room.round,index:Number(target.dataset.id),eventId:room.event.id})
  }
})
document.addEventListener('visibilitychange',()=>{if(document.hidden){endDirect();coach.interrupt();voice.clearPresenter()}})
window.addEventListener('pagehide',()=>{endDirect();coach.interrupt()})
window.addEventListener('pageshow',event=>{if(event.persisted) location.reload()})
installLanguage(next=>{
  stopDictation()
  if(host&&ready&&room) send({type:'language',language:next})
},()=>room?.players.filter(player=>!player.bot).map(player=>player.name)||[])
if(key||host){
  view.innerHTML='<div class="spinner"></div>'
  connect({type:'resume',key})
}else home()
