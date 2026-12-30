import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {connect} from 'node:net'
import {networkInterfaces} from 'node:os'
import {resolve,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

const browserPath=process.env.ORBIT_BROWSER
if(!browserPath) throw Error('请设置 ORBIT_BROWSER，指定 Chrome 或 Chromium 可执行文件的完整路径')
const [app='outputs/Life Orbit/Life Orbit.app',webkit]=process.argv.slice(2).filter(arg=>arg!=='--lan')
const contents=resolve(app,'Contents')
const privateRange=/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/
const localAddresses=Object.entries(networkInterfaces()).filter(([name])=>/^en\d+$/.test(name))
  .flatMap(([,addresses])=>addresses||[]).filter(item=>item.family==='IPv4'&&!item.internal&&privateRange.test(item.address))
  .map(item=>item.address)
assert(localAddresses.length,'请先将 Mac 连接到可信的局域网')
const node=join(contents,'MacOS/node'),qr=join(contents,'MacOS/TidalBay')
const folder=mkdtempSync(resolve('work/check-link-'))
const env={HOME:folder,TMPDIR:folder+'/',PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'zh_CN.UTF-8'}
const host='127.0.0.1'
const guard=`
import {Socket} from 'node:net'
Socket.prototype.connect=globalThis.fetch=()=>{throw Error('主机测试禁止外连')}
`
let game,browser
const pending=new Map(),errors=[]
let serial=0,buffer=''
function call(method,params={},sessionId){
  const id=++serial
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('浏览器指令超时 '+method)),10000)
    pending.set(id,message=>{
      clearTimeout(timer)
      if(message.error) reject(Error('浏览器指令失败 '+method))
      else resolve(message.result)
    })
    browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
function launchBrowser(){
  browser=spawn(browserPath,[
    '--headless','--disable-extensions','--no-proxy-server','--use-mock-keychain','--password-store=basic',
    '--disable-default-apps','--disable-background-networking','--disable-sync','--disable-component-update',
    '--no-first-run','--no-default-browser-check','--disable-quic','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--use-fake-device-for-media-stream',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE 10.*, EXCLUDE 192.168.*'+
      Array.from({length:16},(_,index)=>', EXCLUDE 172.'+(index+16)+'.*').join(''),
    '--remote-debugging-pipe','--mute-audio','--user-data-dir='+folder+'/browser'
  ],{env,stdio:['ignore','ignore','ignore','pipe','pipe']})
  browser.stdio[4].setEncoding('utf8')
  browser.stdio[4].on('data',chunk=>{
    const parts=(buffer+chunk).split('\0')
    buffer=parts.pop()
    for(const part of parts){
      const event=JSON.parse(part)
      if(event.id){
        pending.get(event.id)?.(event)
        pending.delete(event.id)
      }
      if(event.method==='Runtime.exceptionThrown') errors.push('页面脚本异常')
      if(event.method==='Network.requestWillBeSent'||event.method==='Network.webSocketCreated'){
        const url=new URL(event.params.request?.url||event.params.url)
        if(!['blob:','data:'].includes(url.protocol)&&![host,...localAddresses].includes(url.hostname)) errors.push('非测试地址')
      }
    }
  })
}
function simulate(){
  if(location.search==='?from=chat'){
    Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('禁用存储','SecurityError')}})
  }
  window.mock={requests:0}
  Object.defineProperty(navigator,'clipboard',{value:{async writeText(value){mock.copy=value}}})
  window.WebSocket=class extends WebSocket{
    constructor(...args){
      const endpoint=new URL(args[0],location.href)
      if(endpoint.protocol!=='ws:'||endpoint.host!==location.host||endpoint.pathname!=='/live') throw Error('禁止非游戏连接')
      super(...args)
      if(!this.url.endsWith('/live')) return
      this.addEventListener('message',event=>{
        if(typeof event.data==='string'){
          const {state,seat}=JSON.parse(event.data)
          if(state){
            mock.seat=seat
            mock.phase=state.phase
            mock.tutorial=state.tutorial?.[seat]
            mock.clockStarted=!!(state.startedAt||state.endsAt||state.deadline||state.nextBell)
            mock.count=state.players.length
            mock.positions=Object.fromEntries(state.players.map(player=>[player.seat,player.flow+':'+player.position]))
          }
        }
      })
    }
  }
  if(!navigator.mediaDevices) return
  navigator.mediaDevices.getUserMedia=async()=>{
    mock.requests++
    throw Error('局域网测试禁止采集音视频')
  }
}
async function page(url,width,height){
  const {browserContextId}=await call('Target.createBrowserContext')
  const {targetId}=await call('Target.createTarget',{url:'about:blank',browserContextId})
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true})
  const request=(method,params)=>call(method,params,sessionId)
  const run=async expression=>{
    const {result,exceptionDetails}=await request('Runtime.evaluate',{expression,awaitPromise:true,userGesture:true,returnByValue:true})
    if(exceptionDetails) throw Error('页面操作失败')
    return result.value
  }
  const wait=async(expression,label,timeout=10000)=>{
    const end=Date.now()+timeout
    while(Date.now()<end){
      if(await run('!!('+expression+')')) return
      await delay(100)
    }
    throw Error('等待超时 '+label)
  }
  const click=async action=>{
    const element=`document.querySelector('[data-do="${action}"]:not(:disabled)')`
    await wait(element,action)
    await run(element+'.click()')
  }
  const enter=async name=>{
    await wait('document.querySelector("#name")','直接填写昵称')
    assert.equal(await run('window.mock.requests'),0)
    await run('document.querySelector("#name").value='+JSON.stringify(name))
    await click('enter')
  }
  const capture=async label=>{
    await run('Promise.all((document.querySelector(".prologue")?.getAnimations()||[]).map(animation=>animation.finished)).then(()=>true)')
    await delay(250)
    assert(await run('document.documentElement.scrollWidth<=innerWidth'),label+' 超宽')
    const {data}=await request('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
    writeFileSync('work/lan77-'+label+'.png',Buffer.from(data,'base64'))
  }
  await request('Emulation.setDeviceMetricsOverride',{width,height,mobile:width<500,deviceScaleFactor:1})
  for(const api of ['Runtime','Page','Network']) await request(api+'.enable')
  await request('Page.addScriptToEvaluateOnNewDocument',{source:'('+simulate.toString()+')()'})
  await request('Page.navigate',{url})
  return {run,click,wait,enter,capture,reload:()=>request('Page.reload')}
}
function boardSnapshot(){
  const map=document.querySelector('.mini-map[data-do=map]')
  const bounds=map.getBoundingClientRect()
  const theatre=document.querySelector('.theatre')
  const area=theatre.getBoundingClientRect()
  return {
    personal:{
      label:theatre.querySelector('.flight-table').getAttribute('aria-label'),
      destination:theatre.querySelector('.destination').textContent.trim(),
      flow:document.body.dataset.flow,
      moving:theatre.matches('.is-moving,.is-dealing')
    },
    topRight:bounds.width>0&&bounds.height>0&&bounds.left>=area.left+area.width/2&&
      bounds.right<=area.right+1&&bounds.top<area.top+area.height/3,
    positions:[0,1,2].map(seat=>map.querySelector('[data-seat="'+seat+'"]')?.dataset.pos)
  }
}
async function checkPersonalBoards(owner,mobile,desktop){
  const players=[owner,mobile,desktop]
  const snapshot=player=>player.run('('+boardSnapshot.toString()+')()')
  const opening=await Promise.all(players.map(snapshot))
  for(const [seat,view] of opening.entries()){
    assert(view.topRight,'开局时右上角显示小地图')
    assert.deepEqual(view.positions,['普通:0','普通:0','普通:0'],'同格时保留三位玩家')
    assert.equal(view.personal.label,(seat+1)+' 号玩家 · 普通层 · 港湾初晓')
    assert.match(view.personal.destination,/起点/)
    assert.equal(view.personal.flow,'普通')
    assert(!view.personal.moving)
  }
  await owner.click('roll')
  await owner.wait('mock.positions[0]!=="普通:0"','房主走格')
  const position=await owner.run('mock.positions[0]')
  assert.match(position,/^普通:[1-6]$/)
  for(const [seat,player] of players.entries()){
    await player.wait('mock.positions[0]==='+JSON.stringify(position),'同步房主落点')
    const view=await snapshot(player)
    assert(view.topRight,'掷骰后右上角仍显示小地图')
    assert.deepEqual(view.positions,[position,'普通:0','普通:0'],'全桌小地图只更新房主位置')
    if(seat===0)continue
    assert.deepEqual(view.personal,opening[seat].personal,'访客主盘、层级、地标保持不变且不播放走格和发牌动画')
    await player.run('document.querySelector(".mini-map[data-do=map]").click()')
    await player.wait('document.querySelector("dialog[open] #large-map .orbit-drawing")','打开全局大图')
    await player.click('close')
  }
}
async function checkTutorial(owner,mobile,desktop){
  const players=[owner,mobile,desktop]
  async function expectProgress(stages){
    for(const [seat,player] of players.entries()){
      await player.wait('mock.tutorial==='+JSON.stringify(stages[seat]),'教学进度 '+seat+' 号位 '+stages[seat])
      assert(await player.run('mock.phase==="waiting"&&!mock.clockStarted&&!document.querySelector("[data-do=roll],#time-left,#turn-left,#next-bell")'),'教学期间不能掷骰或计时')
    }
  }
  await owner.click('start')
  await expectProgress(['choose','choose','choose'])
  for(const player of players){
    assert(await player.run('["learn","skip-tutorial"].every(action=>document.querySelector("[data-do="+action+"]:not(:disabled)")?.getClientRects().length)'),'每位玩家独立选择学习或跳过')
  }
  await mobile.capture('tutorial-choice')
  await owner.click('skip-tutorial')
  await expectProgress(['skipped','choose','choose'])
  await mobile.click('skip-tutorial')
  await expectProgress(['skipped','skipped','choose'])
  await desktop.click('skip-tutorial')
}
async function checkLan(address){
  launchBrowser()
  const owner=await page(address.href,1440,930)
  await owner.click('begin')
  await owner.enter('模拟房主')
  await owner.wait('document.querySelector("[data-do=lan]")','局域网选项')
  assert(await owner.run('!document.querySelector("[data-do=online],[data-do=backup]")&&!!document.querySelector("[data-do=offline]")'),'开房选项仅限同一 Wi-Fi 和本机试玩')
  await owner.capture('modes')
  await owner.click('lan')
  await owner.wait('document.querySelector("#invite")?.value&&document.querySelector(".qr")?.naturalWidth','局域网二维码')
  await owner.click('copy')
  const link=await owner.run('mock.copy')
  const invite=new URL(link)
  assert(localAddresses.includes(invite.hostname)&&invite.protocol==='http:'&&/^#join=[\w-]+$/.test(invite.hash))
  const png=execFileSync(qr,['--qr'],{input:link,env})
  assert(await owner.run('document.querySelector(".qr").src')==='data:image/png;base64,'+png.toString('base64'))
  assert(await owner.run('mock.copy===document.querySelector("#invite").value&&!document.querySelector("[data-do=recheck]")'))
  await owner.run('document.querySelector("#invite").value="局域网模拟邀请";document.querySelector(".qr").style.visibility="hidden"')
  await owner.capture('host')
  if(webkit){
    const result=execFileSync(resolve(webkit),['--lan'],{env,input:link+'\n',timeout:20000})
    assert(result.toString().includes('通过'),'WebKit 验证未通过')
    console.log('WebKit 手机尺寸局域网入座、手动操作和退出通过')
    await owner.wait('mock.count===1','WebKit 退出局域网房间')
  }
  const mobile=await page(link,390,844)
  await mobile.wait('document.querySelector("#name")?.offsetWidth>0','手机扫码进入昵称页')
  await mobile.run('document.querySelector("#language").click()')
  await mobile.wait('document.querySelector("[data-do=enter]")?.textContent.includes("Join room")','英文加入页')
  assert(await owner.run('document.documentElement.lang==="zh-CN"'),'房主保留中文')
  await mobile.capture('mobile')
  await mobile.enter('模拟手机')
  await mobile.wait('mock.seat===1&&document.querySelector(".lobby")','手机入座')
  await mobile.click('cast')
  await mobile.wait('document.querySelector("#confirm-cast")','手动选角')
  assert(await mobile.run('document.querySelector("#confirm-cast").textContent==="Confirm"'),'英文选角')
  await mobile.run('document.querySelector("#next").click();document.querySelector("#confirm-cast").click()')
  const desktop=await page(invite.origin+'/?from=chat'+invite.hash,1366,820)
  await desktop.enter('模拟电脑')
  for(const guest of [desktop,mobile]){
    await guest.wait('mock.count===3&&document.querySelector(".lan-badge")','访客大厅与局域网标识')
    assert(await guest.run('!isSecureContext&&!document.querySelector("#invite,[data-do=start],[data-do=listen],[data-dictate],[data-do=address],[data-do=camera]")&&mock.requests===0'))
  }
  await owner.wait('document.querySelector(".invite-check")?.innerText.includes("2 位好友")','实际到场人数')
  await mobile.reload()
  await delay(500)
  await mobile.wait('window.mock?.count===3&&mock.seat===1&&performance.getEntriesByType("navigation")[0].type==="reload"','局域网刷新重连')
  assert(await mobile.run('document.documentElement.lang==="en"&&document.querySelector(".intro-row h2").textContent==="Your opening hand"'),'刷新保留语言')
  assert(await desktop.run('document.documentElement.lang==="zh-CN"'),'其他玩家保持中文')
  await mobile.capture('lobby')
  await checkTutorial(owner,mobile,desktop)
  for(const player of [owner,desktop,mobile]) await player.wait('mock.phase==="playing"&&mock.count===3&&document.body.dataset.phase==="playing"','局域网同步开局')
  assert(await mobile.run('document.querySelector(".stage h2").textContent==="Standard"'),'英文棋盘')
  await mobile.capture('board')
  await mobile.run('document.querySelector("#language").click()')
  assert(await mobile.run('document.querySelector(".stage h2").textContent==="普通层"&&mock.seat===1'),'切回中文保留座位')
  await checkPersonalBoards(owner,mobile,desktop)
  await owner.click('leave')
  await owner.click('quit')
  await mobile.wait('document.querySelector("#join-error")?.textContent.includes("解散")','访客收到解散通知')
  const probe=connect({host:invite.hostname,port:Number(invite.port)})
  const closed=await once(probe,'connect').then(()=>false,error=>error.code==='ECONNREFUSED')
  probe.destroy()
  assert(closed,'解散后局域网端口仍开放')
  assert.deepEqual(errors,[])
  console.log('局域网模拟房间通过，二维码、访客权限、手机选角、桌面加入、刷新重连、三人同步开局与解散关闭端口均正常。')
}
try{
  game=spawn(node,['--import','data:text/javascript,'+encodeURIComponent(guard),join(contents,'Resources/game/server.mjs')],
    {env:{...env,PORT:'0',QR_HELPER:qr,ORBIT_VOICE_CONFIG:join(folder,'voice.json')},stdio:['pipe','pipe','ignore']})
  const [line]=await once(game.stdout,'data',{signal:AbortSignal.timeout(8000)})
  const address=new URL(String(line).trim())
  assert(address.hostname===host&&address.hash.startsWith('#host='))
  await checkLan(address)
}finally{
  for(const child of [browser,game]){
    if(!child?.pid||child.exitCode!==null||child.signalCode!==null)continue
    const stopped=once(child,'exit')
    child.kill()
    await stopped
  }
  rmSync(folder,{recursive:true,force:true,maxRetries:5})
}
