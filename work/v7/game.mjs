import {randomInt,randomUUID} from 'node:crypto'
import {addPlan,draw,drawCompanion,projectOption,protections,resolve,scenario} from './cards.mjs'
import {catalog,fees,format} from './cards/loader.mjs'

import {charges,defaultDuration,difficulty,durations,opening,repay} from './economy.mjs'

export const maxPlayers=6
export const tracks={
  普通:['起点','机会','觉察','机会','结算日','慈善','结婚','机会','精力补给','行情','逆流入口','结算日','机会','生子','觉察','机会','行情','精力补给','结算日','机会','逆流入口','慈善','行情','机会'],
  平流:['结算日','机会','行情','慈善','梦想','精力补给','机会','觉察','结算日','机会','结婚','行情','梦想','精力补给','机会','慈善','结算日','觉察','生子','机会','梦想','行情','机会','精力补给','结算日','机会','逆流入口','觉察','梦想','慈善','行情','机会'],
  逆流:['逆流','觉察','逆流','精力补给','逆流','觉察','结算日','重启']
}
const jobs=catalog.职业.map(({名称,月薪,月支出,现金,负债,精力,能力,人脉,账单})=>({
  name:名称,salary:月薪,living:月支出,cash:现金,debt:负债,energy:精力,skill:能力,social:人脉,bills:账单
}))
const goals=catalog.梦想.目标.map(({名称,费用,分类,愿景})=>({
  name:名称,cost:费用,category:分类?.trim()||'其他',vision:愿景?.trim()||''
}))
const money=value=>value.toLocaleString('zh-CN')
export const careers=jobs.map((job,index)=>({name:job.name,category:catalog.职业[index].分类?.trim()||'其他',salary:job.salary,
  desc:'月薪 '+money(job.salary)+' · 月支出 '+money(job.living+charges(opening(job,3)).interest)+
  ' · 现金 '+money(job.cash)+' · 负债 '+money(job.debt)+' · 精力 '+job.energy+' · 能力 '+job.skill+' · 人脉 '+job.social}))
const dreamTiles=tracks.平流.flatMap((kind,index)=>kind==='梦想'?[index]:[])
export const dreams=goals.map((goal,index)=>({...goal,desc:'平流层梦想格 · 需要现金 '+money(goal.cost)+' 元',position:dreamTiles[index%dreamTiles.length]}))
const totalBells=24,decisionMs=45000,botMs=1500,offlineMs=3000
const perChild=item=>item.bills?.每个孩子月支出??catalog.生子.每个孩子月支出
const logLimit=12,historyLimit=100,drawPageSize=12
const sharesPerLot=100,quoteHistory=12,maxLotPrice=1000000
const protectionChance=catalog.机会.保障概率百分比??20
const protectionKeys=Object.keys(protections)
const takeoverMs=15000,stockReconnectMs=30000
const freeRests=2,restGain=2,energyPricePercent=10,maxEnergy=10
const energyPrice=item=>Math.ceil(item.totalIncome*energyPricePercent/100)
const session=new WeakMap()
const bySeat=(room,seat)=>room.players.find(item=>item.seat===seat)
const playing=item=>item&&!item.eliminated&&!item.won&&!item.left
const randomIndex=list=>randomInt(list.length)
const nextStat=(item,effect,key)=>Math.max(key==='energy'?-2:0,Math.min(10,item[key]+(effect[key]||0)))
function announce(room,text){
  room.log.push(text)
  if(room.log.length>logLimit) room.log.shift()
}
function initialQuotes(){
  return catalog.行情.股票.map(({代码:code,名称:name,起始股价,关联类别:sector,每手月分红:dividend})=>{
    const price=起始股价*sharesPerLot
    return {code,name,sector,price,previous:price,dividend,history:[price]}
  })
}
function reprice(room,market){
  room.quotes=room.quotes.map(quote=>{
    const linked=market.kind==='全部'||market.kind===quote.sector
    const rate=linked?market.rate:randomInt(-5,6)
    const price=Math.min(maxLotPrice,Math.max(1,Math.round(quote.price*(100+rate)/100)))
    return {...quote,previous:quote.price,price,history:[...quote.history,price].slice(-quoteHistory)}
  })
  for(const person of room.players){
    if(!playing(person)) continue
    for(const asset of person.holdings){
      if(asset.kind!=='股票') continue
      const quote=room.quotes.find(item=>item.code===asset.code)
      asset.worth=quote.price*asset.lots
    }
    account(person)
  }
}
function account(item){
  if(item.cash<0){item.debt-=item.cash;item.cash=0}
  item.costs=charges(item)
  item.interest=item.costs.interest
  item.childExpense=perChild(item)*item.children
  item.expense=item.living+(item.spouse?.living||0)+item.childExpense+item.interest
  item.mainIncome=item.salary+(item.spouse?.salary||0)
  item.sideIncome=0
  item.income=0
  for(const asset of item.holdings){
    if(asset.kind==='副业') item.sideIncome+=asset.income
    else item.income+=asset.income
  }
  item.totalIncome=item.mainIncome+item.sideIncome+item.income
  item.monthly=item.totalIncome-item.expense
  item.worth=item.holdings.reduce((sum,asset)=>sum+asset.worth,item.cash-item.debt)
  item.family=(item.married?'已婚':item.family?.startsWith('离异')?'离异':'单身')+(item.children?' · '+item.children+' 个孩子':'')
  item.free=item.income>item.expense
}
const looks={女:[0,1,2,6,7,8],男:[3,4,5,9,10,11]}
function appearance(gender,look){
  const actors=looks[gender]
  if(look===undefined) return {actor:actors[randomIndex(actors)],skin:randomInt(6),hair:randomInt(3)}
  if(!look||typeof look!=='object'||Array.isArray(look)||!actors.includes(look.actor)||
    !Number.isInteger(look.skin)||look.skin<0||look.skin>5||
    !Number.isInteger(look.hair)||look.hair<0||look.hair>2) throw Error('请选择有效的形象、肤色和发长')
  return {actor:look.actor,skin:look.skin,hair:look.hair}
}
export function profile(item,career=-1,dream=-1,gender='随机',look,level=item.difficulty??3){
  if(item.history?.length||item.inGame) throw Error('本局已开始')
  if(career===-1) career=randomIndex(jobs)
  if(dream===-1) dream=randomIndex(goals)
  if(gender==='随机') gender=randomInt(2)?'男':'女'
  else if(gender===item.gender&&look===undefined) look=item.look
  if(!Number.isInteger(career)||!jobs[career]||!Number.isInteger(dream)||!goals[dream]||!['男','女'].includes(gender))
    throw Error('请选择有效的职业、梦想和性别')
  const {name,...initial}=jobs[career]
  Object.assign(item,opening(initial,level),{career,dream,gender,look:appearance(gender,look),age:20,baseSalary:initial.salary,jobless:false,
    flow:'普通',position:0,origin:0,achieved:false,eliminated:false,won:false,joy:5,wings:0,
    children:0,married:false,spouse:null,family:'单身',holdings:[],rests:0,covers:Object.fromEntries(protectionKeys.map(key=>[key,false])),history:[],draws:[],ending:''})
  account(item)
  return item
}
export function player(name,seat,level=3){
  return profile({name,seat,difficulty:level,online:true,left:false,listening:false,mic:false})
}
export function setDifficulty(room,level){
  if(room.phase!=='waiting') throw Error('只能在开局前调整难度')
  if(!Number.isInteger(level)) throw Error('请选择一到五档难度')
  difficulty(level)
  room.difficulty=level
  for(const item of room.players) profile(item,item.career,item.dream,item.gender,item.look,level)
}
export function drawHistory(room,item,before){
  if(!room.players.includes(item)||item.left) throw Error('没有这个座位')
  const total=item.draws.length
  const end=before===undefined?total:before-1
  if(before!==undefined&&(!Number.isSafeInteger(before)||end<0||end>total)) throw Error('抽牌记录位置无效')
  const start=Math.max(0,end-drawPageSize)
  return {items:item.draws.slice(start,end).reverse(),before:start?start+1:null,total}
}
function settleDraw(item,decision,result,change){
  const entry=item.draws.at(-1)
  if(!entry||entry.decision) return
  Object.assign(entry,{decision,result,change,monthly:item.monthly,energy:item.energy,after:item.flow})
}
function record(room,item,title,decision,story,previousCash,extra={}){
  account(item)
  if(item.energy<=-2){
    item.eliminated=true
    item.ending='在 '+room.age+' 岁时精力耗尽，停在了'+item.flow+'层。'
    announce(room,item.name+' 精力耗尽，结束旅程')
  }else if(item.flow!=='逆流'){
    if(item.free&&item.flow==='普通'){
      item.origin=item.position
      item.flow='平流'
      item.position=0
      announce(room,item.name+' 达成财务自由，进入平流层')
    }else if(!item.free&&item.flow==='平流'){
      item.flow='普通'
      item.position=item.origin
      announce(room,item.name+' 回到普通层')
    }
    if(item.free&&item.achieved&&!item.won){
      item.won=true
      room.winners.push(item.seat)
      item.ending=room.age+' 岁，你在平流层实现了「'+goals[item.dream].name+'」，被动月入超过了家庭月支出。'
      announce(room,item.name+' 完成梦想，取得胜利')
    }
  }
  const {cash,income,expense,monthly,worth,energy,flow}=item
  settleDraw(item,decision,story,cash-previousCash)
  item.history.push({round:room.round,age:room.age,title,decision,story,cash,change:cash-previousCash,
    income,expense,monthly,worth,energy,flow,...extra})
}
function finish(room,reason){
  Object.assign(room,{phase:'finished',reason,active:null,event:null,deadline:0,nextBell:0})
  session.delete(room)
  for(const item of room.players){
    settleDraw(item,'旅程结束','本次没有作出选择。',0)
    if(item.ending) continue
    const last=item.history.at(-1)
    item.ending=(last?'最后一次选择了「'+last.decision+'」。':'')+
      (item.free?'你已实现财务自由。':'你的被动月入距离覆盖支出还差 '+money(item.expense-item.income+1)+' 元。')+
      '「'+goals[item.dream].name+'」仍是你的心愿。'
  }
  announce(room,reason)
}
function checkEnd(room){
  if(room.players.some(item=>!item.bot&&playing(item))) return false
  finish(room,'所有真人玩家已结束旅程')
  return true
}
function clock(room,now){
  const bell=Math.min(totalBells,Math.floor((now-room.startedAt)*totalBells/(room.endsAt-room.startedAt)))
  if(bell<=room.bell) return false
  room.bell=bell
  room.age=20+5*Math.floor(bell/3)
  room.nextBell=room.startedAt+(room.endsAt-room.startedAt)*(bell+1)/totalBells
  for(const item of room.players) if(playing(item)) item.age=room.age
  if(bell===totalBells) finish(room,'60 岁钟声响起，旅程结束')
  else announce(room,'第 '+bell+' 次钟声 · '+room.age+' 岁')
  return true
}
function wait(room,now){
  const item=bySeat(room,room.active)
  const state=session.get(room)
  const duration=item.bot?botMs:decisionMs
  state.originalDeadline=Math.min(room.endsAt,now+duration)
  state.latestDeadline=Math.min(room.endsAt,now+2*decisionMs)
  room.deadline=item.online?state.originalDeadline:Math.min(state.originalDeadline,now+offlineMs)
}
function advance(room,now){
  if(checkEnd(room)) return
  const index=room.players.findIndex(item=>item.seat===room.active)
  const next=[...room.players.slice(index+1),...room.players.slice(0,index+1)].find(playing)
  Object.assign(session.get(room),{card:null,proposal:null,landing:null,entry:null,window:null})
  room.active=next.seat
  room.round++
  room.event=null
  wait(room,now)
}
const lessonCount=4
const tutorialComplete=status=>status==='done'||status==='skipped'
export function prepareTutorial(room){
  if(room.phase!=='waiting'||room.tutorial) throw Error('已经开始准备')
  if(!room.players.length||room.players.some(person=>person.bot||person.left||!person.online))
    throw Error('请等所有玩家在线')
  room.tutorial=Object.fromEntries(room.players.map(player=>[player.seat,'choose']))
}
export function startWhenReady(room,now=Date.now()){
  if(room.phase!=='waiting'||!room.tutorial||!room.players.length||
    !room.players.every(person=>person.online&&tutorialComplete(room.tutorial[person.seat]))) return false
  start(room,now)
  return true
}
export function tutorialAction(room,person,action,step,now=Date.now()){
  if(room.phase!=='waiting'||!room.tutorial||!room.players.includes(person)||!person.online||person.bot)
    throw Error('当前没有新手教学')
  const current=room.tutorial[person.seat]
  if(step!==current||tutorialComplete(current)) throw Error('教学进度已更新')
  let next
  if(action==='skip-tutorial') next='skipped'
  else if(action==='learn'&&current==='choose') next=1
  else if(action==='tutorial-prev'&&current>1) next=current-1
  else if(action==='tutorial-next'&&current>=1&&current<lessonCount) next=current+1
  else if(action==='finish-tutorial'&&current===lessonCount) next='done'
  else throw Error('请按当前页面选择')
  room.tutorial[person.seat]=next
  startWhenReady(room,now)
}
export function start(room,now=Date.now()){
  if(room.tutorial&&!room.players.every(person=>tutorialComplete(room.tutorial[person.seat])))
    throw Error('请等大家完成或跳过教学')
  const {players,target=players.length,duration=defaultDuration}=room
  if(room.phase!=='waiting'||!players.length||players.some(item=>item.bot||item.left||!item.online))
    throw Error('请等所有玩家在线')
  if(!Number.isInteger(target)||target<Math.max(players.length,2)||target>maxPlayers) throw Error('总人数需要 2–6 人')
  if(!durations.includes(duration)) throw Error('请选择正确时长')
  room.difficulty??=3
  difficulty(room.difficulty)
  for(const item of players){
    if(item.difficulty!==room.difficulty) profile(item,item.career,item.dream,item.gender,item.look,room.difficulty)
  }
  delete room.tutorial
  delete room.wedding
  const names=['小潮','白帆','海盐','阿鲸','风铃','小岚']
  for(let seat=0;players.length<target&&seat<maxPlayers;seat++){
    if(bySeat(room,seat)) continue
    let name=names[seat],suffix=2
    while(players.some(item=>item.name===name)) name=names[seat]+suffix++
    players.push({...player(name,seat,room.difficulty),bot:true})
  }
  for(const item of players) item.inGame=true
  const length=duration*60000
  Object.assign(room,{target,duration,phase:'playing',quotes:initialQuotes(),active:null,age:20,bell:0,round:0,dice:[],event:null,
    startedAt:now,endsAt:now+length,nextBell:now+length/totalBells,reason:'',winners:[],log:[]})
  session.set(room,{sequence:0})
  announce(room,'20 岁，从普通层起点出发')
  advance(room,now)
}
export function replay(room){
  if(room.phase!=='finished') throw Error('本局还未结束')
  room.players=room.players.filter(item=>!item.left&&!item.bot).map(item=>{
    const {name,seat,career,dream,gender,online,mic,listening,look}=item
    return profile({name,seat,online,mic,listening,left:false},career,dream,gender,look,room.difficulty)
  })
  delete room.wedding
  Object.assign(room,{phase:'waiting',quotes:[],active:null,round:0,age:20,bell:0,dice:[],event:null,
    startedAt:0,endsAt:0,nextBell:0,deadline:0,winners:[],reason:'',log:[]})
}

const option=(name,desc,error='',effect={})=>({name,desc,error,effect})
const skip=()=>option('暂不参加','维持现状')
function show(room,card,now){
  const state=session.get(room)
  if(!card.draw&&card.options.every(choice=>choice.error)) card.options.push(skip())
  state.card=card
  const {kind,title,story,options}=card
  room.event={id:++state.sequence,kind,title,story,options:options.map(({name,desc,error})=>({name,desc,error:error||''}))}
  if(card.draw) room.event.draw=true
  if(card.candidate) room.event.candidate=card.candidate
  if(card.external||card.candidate) room.event.drawn=true
  if(!card.draw){
    const owner=bySeat(room,room.active)
    owner.draws.push({id:owner.draws.length+1,age:room.age,round:room.round,flow:owner.flow,kind,title,story,
      options:room.event.options,candidate:card.candidate,decision:null})
  }
  if(card.external&&['副业','企业'].includes(kind)){
    const effect=options[0].effect
    room.event.joint={cost:-effect.cash,income:effect.asset.income,energy:-effect.energy,
      requireSkill:effect.requireSkill,requireSocial:effect.requireSocial}
  }
  wait(room,now)
}
function awaitDraw(room,kind,now,adjustment=0){
  const story=Object.hasOwn(fees,kind)?'已付 '+fees[kind]+' 元考察费。点击牌堆查看项目，再决定是否投资。':'点击牌堆，翻开最上面的一张牌。'
  const companion=kind==='结婚'
  show(room,{kind,title:companion?'抽取伴侣':'抽取'+kind+'牌',story:companion?'翻开一张相遇卡，认识对方后再决定是否结婚。':story,options:[],draw:true,adjustment},now)
}
function takeCard(room,item,now,automatic=false){
  const state=session.get(room)
  if(!state.card?.draw) throw Error('当前没有待抽的牌')
  if(state.card.kind==='结婚') return show(room,special(room,item,'结婚'),now)
  const investment=state.card.kind==='投资'
  if(investment&&randomInt(2)===1){
    const featured=room.quotes[randomIndex(room.quotes)]
    show(room,{kind:'股票',title:featured.name+' · 股票投资',story:'全桌抽到同一只股票，各自决定交易数量或放弃。分红按每手固定金额计算。',
      featured:featured.code,external:true,options:[option('暂不交易','保留现金与持仓')]},now)
    return openParticipation(room,'stocks',now)
  }
  const card=draw(investment?'金融':state.card.kind,item,state,state.card.adjustment)
  if(card.kind==='行情'){
    reprice(room,card.market)
    const related=room.quotes.filter(quote=>quote.sector===card.market.kind)
    const pool=related.length?related:room.quotes
    card.featured=pool[randomIndex(pool)].code
  }
  show(room,{...card,external:true},now)
  if(card.kind==='行情'&&!automatic) openParticipation(room,'stocks',now)
}
function sample({最低,最高,间隔}){
  return 最低+randomInt(1+(最高-最低)/间隔)*间隔
}
function familyChoices(item,event,first){
  const options=[first]
  if(event){
    const extra=addPlan(item,event,first.effect)
    extra.name=first.name+'并'+extra.name
    extra.desc=first.desc+'，另计 '+extra.desc
    options.push(extra)
  }
  options.push(skip())
  for(const choice of options){
    if(!choice.error&&choice.effect.energy<0&&item.energy+choice.effect.energy<=-2) choice.desc+=' · 精力耗尽将出局'
  }
  return options
}
const scenarioKinds=new Set(['机会','慈善','精力补给','起点','结婚','生子','重启'])
function special(room,item,kind){
  const cashError=cost=>item.cash<cost?'现金不足':''
  const entry=catalog[kind]
  const event=scenarioKinds.has(kind)?scenario(session.get(room),entry):null
  const card=(title,story,...options)=>({kind,
    title:event?title+' · '+event.标题:title,story:(event?.故事||'')+story,options})
  switch(kind){
    case '机会': {
      const directions=Object.entries(fees).map(([name,cost])=>{
        const adjustment=event?.方向===(name==='投资'?'金融':name)?event.月入修正百分比:0
        const signal=adjustment?' · '+(name==='投资'?'基金等项目':'本项目')+'月入 '+(adjustment>0?'+':'')+adjustment+'%':''
        return option(name,'考察费 '+cost+' 元'+(name==='投资'?' · 随机抽股票或金融项目':'')+signal,cashError(cost),{fee:cost,adjustment})
      })
      return card(entry.标题,entry.故事,...directions,skip())
    }
    case '慈善': {
      const rate=entry.捐赠百分比
      const amount=Math.ceil(item.totalIncome*rate/100)
      const actions=[option(format(entry.捐赠,{金额:money(amount)}),'银翅膀 +1',amount?cashError(amount):'本月暂无收入',{cash:-amount,wings:1})]
      if(event) actions.push(addPlan(item,{行动:event.行动,变化:{精力:-event.精力消耗,人脉:event.人脉增加,能力:event.能力增加,快乐:event.快乐增加}}))
      return card(entry.标题,format(entry.故事,{比例:rate}),...actions,skip())
    }
    case '精力补给':
    case '起点': {
      const {休息,恢复营}=entry
      const paid=event||恢复营
      const options=[option(event?.休息||休息.名称,'精力 +'+休息.精力恢复,'',{energy:休息.精力恢复}),
        option(event?.恢复营||恢复营.名称,'现金 −'+money(paid.费用)+' · 精力 +'+paid.精力恢复,cashError(paid.费用),{cash:-paid.费用,energy:paid.精力恢复})]
      if(item.debt){
        const amount=Math.min(item.cash,item.debt)
        options.push(option(entry.还债,'用现金还债 '+money(amount)+' 元',amount?'':'没有可用现金',{cash:-amount,debt:-amount}))
      }
      return card(entry.标题,entry.故事,...options)
    }
    case '结婚': {
      const {纪念日,伴侣}=entry
      if(item.married){
        const first=option(纪念日.名称,'快乐 +'+纪念日.快乐增加+' · 精力 +'+纪念日.精力恢复,'',{joy:纪念日.快乐增加,energy:纪念日.精力恢复})
        return card(纪念日.标题,纪念日.故事,...familyChoices(item,event,first))
      }
      const spouse={...drawCompanion(session.get(room)),age:room.age,salary:sample(伴侣.月薪),living:sample(伴侣.月支出),cash:sample(伴侣.现金)}
      const first=option(entry.登记,'家庭月薪 +'+money(spouse.salary)+' · 月支出 +'+money(spouse.living),'',{spouse,cash:spouse.cash})
      return {...card(entry.标题,format(entry.故事,{现金:money(spouse.cash)}),...familyChoices(item,event,first)),candidate:spouse}
    }
    case '生子': {
      const first=option(item.married?entry.生育:entry.收养,'每月支出 +'+money(perChild(item))+' · 精力 −'+entry.精力消耗+' · 快乐 +'+entry.快乐增加,
        '',{children:1,energy:-entry.精力消耗,joy:entry.快乐增加})
      return card(entry.标题,entry.故事,...familyChoices(item,event,first))
    }
    case '重启': {
      const recovery=event||entry
      return card(entry.标题,item.jobless?entry.复职故事:entry.故事,
        option(recovery.名称,'精力 +'+recovery.精力恢复+' · 重新核对财务自由条件','',{recover:true,energy:recovery.精力恢复}))
    }
    case '梦想': {
      const goal=goals[item.dream]
      const shortfall=goal.cost-item.cash
      const blocked=!item.free?'尚未实现财务自由':shortfall>0?'现金不足，还差 '+money(shortfall)+' 元':''
      return card(entry.标题+' · '+goal.name,format(entry.故事,{梦想:goal.name})+goal.vision,
        option(format(entry.实现,{梦想:goal.name}),'支付 '+money(goal.cost)+' 元，完成初始梦想',blocked,
          {cash:-goal.cost,achieved:true}),skip())
    }
  }
}
function land(room,item,kind,now){
  if(kind==='逆流入口'){
    session.get(room).entry={flow:item.flow,position:item.position}
    if(item.flow==='普通') item.origin=item.position
    item.flow='逆流'
    item.position=0
    kind='逆流'
    announce(room,item.name+' 进入逆流层')
  }
  if(kind==='机会'&&randomInt(100)<protectionChance&&protectionKeys.some(key=>!item.covers[key]))
    return awaitDraw(room,'保障',now)
  if(kind==='结婚'&&!item.married) return awaitDraw(room,kind,now)
  const local=special(room,item,kind)
  if(local) show(room,local,now)
  else awaitDraw(room,kind,now)
}
const settlementStats=[
  ['energy','精力','投资会消耗精力，降至 -2 出局'],
  ['skill','能力','部分投资项目有能力要求'],
  ['social','人脉','部分项目和逆流求助有人脉要求'],
  ['joy','快乐','记录生活体验，不增加收入']
]
const signedCash=value=>(value>=0?'+':'')+money(value)+' 元'
function settlementPlan(item,event,cash){
  const plan=addPlan(item,event,{cash})
  plan.name='可选 · 结算并'+plan.name
  const cost=cash-plan.effect.cash
  const details=cost?['另付 '+money(cost)+' 元']:[]
  let capped=false,improved=false
  for(const [key,label,purpose] of settlementStats){
    const change=plan.effect[key]
    if(!change) continue
    const after=nextStat(item,plan.effect,key)
    const full=change>0&&after===item[key]
    if(full) capped=true
    if(after>item[key]) improved=true
    const note=full?'已满':change<0?'消耗 '+(-change)+' 点':purpose
    details.push(label+' '+item[key]+' → '+after+'（'+note+'）')
  }
  if(capped&&!improved) plan.error='已达上限，直接确认结算即可'
  details.push('净收支 '+signedCash(plan.effect.cash))
  plan.desc=details.join(' · ')
  return plan
}
function restOffer(item){
  const free=Math.max(0,freeRests-item.rests)
  const cost=free?0:energyPrice(item)
  const gain=Math.min(restGain,maxEnergy-item.energy)
  const error=gain<1?'精力已满':item.cash<cost?'现金不足':''
  return {free,cost,gain,error}
}
function rest(room,item,now){
  if(room.event) throw Error('休息只能在掷骰前选择')
  const {cost,gain,error}=restOffer(item)
  if(error) throw Error(error)
  const previous=item.cash
  item.rests++
  item.cash-=cost
  item.energy+=gain
  const result=(cost?'支付 '+money(cost)+' 元':'免费')+' · 精力 +'+gain+'，当前 '+item.energy+' 点'
  record(room,item,'原地休息','本轮不参加',result,previous)
  announce(room,item.name+' 本轮休息，精力 +'+gain)
  advance(room,now)
}
function roll(room,item,wings,now){
  if(room.event) throw Error('请先处理当前事件')
  if(wings&&!item.wings) throw Error('没有可用的银翅膀')
  if(wings) item.wings--
  room.dice=Array.from({length:wings?3:1},()=>randomInt(1,7))
  const steps=room.dice.reduce((sum,value)=>sum+value,0)
  const route=tracks[item.flow]
  let paydays=0
  for(let moved=0;moved<steps;moved++){
    item.position=(item.position+1)%route.length
    const tile=route[item.position]
    if(tile==='结算日') paydays++
    if(tile==='重启') break
  }
  const tile=route[item.position]
  announce(room,item.name+' 掷出 '+room.dice.join(' + ')+'，落在「'+tile+'」')
  if(!paydays) return land(room,item,tile,now)
  const state=session.get(room)
  state.landing=tile==='结算日'?null:tile
  const entry=catalog.结算日
  const event=scenario(state,entry)
  const oneOff=event?.额外收支||0
  const ordinary=item.monthly*paydays
  const cash=ordinary+oneOff
  const title=format(entry.标题,{月数:paydays})+(event?' · '+event.标题:'')
  const detail=format(entry.故事,{落点:tile,月数:paydays,月现金流:money(item.monthly)})
  const stopped=tile==='结算日'
  const story=(stopped?'停在结算日，可付费掷骰补精力。':'路过结算日，只结算不补精力。')+detail+(event?.故事||'')+(oneOff?' 本次额外收支 '+signedCash(oneOff)+'。':'')
  const options=[option(entry.名称,'净收支 '+signedCash(cash),'',{cash})]
  if(event?.行动&&!(event.变化.精力>0)) options.push(settlementPlan(item,event,cash))
  if(stopped){
    const fee=energyPrice(item)
    const error=item.energy>=maxEnergy?'精力已满':item.cash+cash<fee?'结算后现金不足':''
    options.push(option('结算并掷骰补精力','另付月总收入 10%（'+money(fee)+' 元） · 恢复 1–6 点，最多 10 点 · 净收支 '+signedCash(cash-fee),
      error,{cash:cash-fee,energyFee:fee}))
  }
  show(room,{kind:'结算日',title,story,options,overdue:Math.min(0,ordinary)+Math.min(0,oneOff)},now)
}
function localEffect(item,effect){
  item.cash+=effect.cash||0
  for(const [key] of settlementStats) item[key]=nextStat(item,effect,key)
  item.wings+=effect.wings||0
  if(effect.debt<0) repay(item,-effect.debt)
  else item.debt+=effect.debt||0
  item.children+=effect.children||0
  if(effect.spouse){item.spouse=effect.spouse;item.married=true}
  if(effect.achieved) item.achieved=true
  if(effect.recover){
    if(item.jobless){item.salary=item.baseSalary;item.jobless=false}
    item.flow='普通'
    item.position=item.origin
  }
}
function familyScene(effect,item){
  if(effect.spouse) return {moment:'marriage',line:catalog.结婚.过场台词}
  if(effect.children) return item.married?
    {moment:'birth',line:catalog.生子.生育台词}:{moment:'adoption',line:catalog.生子.收养台词}
  if(effect.divorce){
    const {离婚}=catalog.逆流.婚变
    return {moment:'divorce',line:item.children?离婚.有子女台词:离婚.过场台词}
  }
  return {}
}
function claim(room,item,cover,now){
  const {card,entry}=session.get(room)
  if(!card?.external||card.kind!=='逆流') throw Error('请先翻开逆流牌')
  if(typeof cover!=='string'||!Object.hasOwn(item.covers,cover)||!item.covers[cover]) throw Error('没有这项保障')
  if(cover!==card.protection) throw Error('这项保障不适用于本次事件')
  if(!protections[cover].可重复) item.covers[cover]=false
  if(entry) Object.assign(item,entry)
  const decision='使用'+protections[cover].名称
  const result='免去本次损失，'+(entry?'留在'+entry.flow+'层。':'继续走逆流层。')
  record(room,item,card.title,decision,result,item.cash)
  announce(room,item.name+' · '+decision+' · '+result)
  advance(room,now)
}
function openParticipation(room,mode,now){
  const state=session.get(room)
  const pending=new Set()
  for(const person of room.players){
    if(person.seat===room.active||!playing(person)||!person.online||person.bot) continue
    if(mode==='takeover'&&projectOption(person,state.card.options[0]).error) continue
    pending.add(person.seat)
  }
  if(mode==='stocks'){
    state.window={mode,pending,until:room.endsAt,done:false,disconnected:new Map()}
    if(!bySeat(room,room.active).bot) room.deadline=room.endsAt
    return
  }
  if(!pending.size) return
  const until=Math.min(room.endsAt,now+takeoverMs)
  state.window={mode,pending,until,done:false}
}
function finishDecision(room,now){
  const group=session.get(room).window
  if(!group||now>=group.until||!group.pending.size) return advance(room,now)
  group.done=true
  room.deadline=group.until
}
function participate(room,item,data,now){
  const state=session.get(room)
  const {window:group,card}=state
  if(!group?.pending.has(item.seat)||now>=group.until) throw Error('本次同桌机会已结束')
  if(group.mode==='stocks'&&data.action==='trade') trade(room,item,data)
  else if(group.mode==='takeover'&&data.action==='take'){
    const choice=projectOption(item,card.options[0])
    if(choice.error) throw Error(choice.error)
    const previous=item.cash
    resolve(item,choice)
    record(room,item,card.title,'接手'+card.kind,choice.desc,previous)
    announce(room,item.name+' 接手了「'+card.title+'」')
    return advance(room,now)
  }else if(data.action!=='pass') throw Error('请选择有效的同桌行动')
  group.pending.delete(item.seat)
  if(!group.pending.size&&group.done) advance(room,now)
}
function trade(room,item,{code,side,lots}){
  const card=session.get(room).card
  if(!card?.external||!['股票','行情'].includes(card.kind)) throw Error('请先翻开股票或行情牌')
  if(code!==card.featured) throw Error('只能交易本次抽到的股票')
  const quote=room.quotes.find(stock=>stock.code===code)
  if(!quote||!['buy','sell'].includes(side)) throw Error('请核对当前股票和买卖方向')
  if(!Number.isSafeInteger(lots)||lots<1) throw Error('交易手数须为正整数')
  const owned=item.holdings.find(asset=>asset.kind==='股票'&&asset.code===code)
  const buy=side==='buy',amount=quote.price*lots
  if(buy&&(!Number.isSafeInteger(amount)||amount>item.cash)) throw Error('现金不足，无法买入')
  if(!buy&&(!owned||lots>owned.lots)) throw Error('可卖持仓不足')
  const previous=item.cash
  const quantity=(owned?.lots||0)+(buy?lots:-lots)
  const base=buy?0:Math.round(owned.cost*(lots/owned.lots))
  const cost=(owned?.cost||0)+(buy?amount:-base)
  const income=quote.dividend*quantity,worth=quote.price*quantity
  if(![quantity,cost,worth,income].every(Number.isSafeInteger)) throw Error('交易金额过大')
  if(card.market&&item.seat===room.active) resolve(item,{effect:{market:card.market}})
  item.holdings=item.holdings.filter(asset=>asset.kind!=='股票'||asset.code!==code)
  if(quantity) item.holdings.push({kind:'股票',name:quote.name,code,lots:quantity,cost,worth,income})
  item.cash+=buy?-amount:amount
  const decision=(buy?'买入':'卖出')+quote.name+' '+lots+' 手'
  const detail=code+' · 每股 '+(quote.price/sharesPerLot).toFixed(2)+' 元 · 成交 '+money(amount)+' 元'+
    (buy?'':' · 卖出盈亏 '+signedCash(amount-base))+' · 剩余 '+quantity+' 手 · 月分红 '+money(income)+' 元'
  record(room,item,card.title,decision,detail,previous)
  announce(room,item.name+' · '+card.kind+' · 已完成股票交易')
}
function decide(room,item,index,now){
  const state=session.get(room)
  if(!state.card||state.proposal||!Number.isInteger(index)) throw Error('当前无法提交选项')
  const card=state.card
  const choice=card.options[index]
  if(!choice||choice.error) throw Error(choice?.error||'选项无效')
  const previous=item.cash
  if(card.kind==='机会'&&choice.effect.fee!==undefined){
    item.cash-=choice.effect.fee
    record(room,item,card.title,choice.name,'已付考察费 '+choice.effect.fee+' 元',previous)
    awaitDraw(room,choice.name,now,choice.effect.adjustment)
    return
  }
  let story=choice.desc
  const extra=familyScene(choice.effect,item)
  if(card.external) story=resolve(item,choice)||choice.story||choice.desc
  else if(choice.effect.energyFee!==undefined){
    const before=item.energy
    const points=randomInt(1,7)
    localEffect(item,{cash:choice.effect.cash,energy:points})
    extra.energyRoll=points
    story='支付 '+money(choice.effect.energyFee)+' 元，掷出 '+points+' 点 · 精力 '+before+' → '+item.energy+'（实际 +'+(item.energy-before)+'） · 净收支 '+signedCash(choice.effect.cash)
  }else localEffect(item,choice.effect)
  record(room,item,card.title,choice.name,story,previous,extra)
  if(extra.moment==='marriage'){
    room.wedding={seat:item.seat,round:room.round}
    announce(room,item.name+' 结婚了！')
  }else announce(room,item.name+' · '+card.kind+' · '+(extra.energyRoll?story:choice.name))
  if(state.landing&&playing(item)){
    const tile=state.landing
    state.landing=null
    return land(room,item,tile,now)
  }
  if(index===1&&room.event.joint) openParticipation(room,'takeover',now)
  finishDecision(room,now)
}

function share(room,item,offer){
  const joint=room.event.joint
  const order=offer.seats.indexOf(item.seat)
  const portion=value=>Math.floor(value/offer.seats.length)+Number(order<value%offer.seats.length)
  const cost=portion(joint.cost),income=portion(joint.income)
  const error=!playing(item)||!item.online?'不在桌上':item.skill<joint.requireSkill?'能力不足':
    item.social<joint.requireSocial?'人脉不足':item.energy<joint.energy?'个人精力不足':item.cash<cost?'现金不足':''
  return {cost,income,energy:joint.energy,error}
}
function propose(room,item,data,now){
  const state=session.get(room)
  if(state.proposal||!room.event?.joint||data.index!==0) throw Error('当前项目无法发起合伙')
  if(!Array.isArray(data.seats)||!data.seats.length||data.seats.length>=maxPlayers) throw Error('请选择 1–5 位合伙人')
  const seats=[item.seat,...data.seats]
  if(new Set(seats).size!==seats.length||seats.some(seat=>!Number.isInteger(seat)||!playing(bySeat(room,seat))||!bySeat(room,seat).online))
    throw Error('合伙人不能重复、离线或已结束旅程')
  seats.sort((a,b)=>a-b)
  const offer={id:randomUUID(),name:room.event.title,owner:item.seat,seats,accepted:[item.seat],due:now+botMs}
  const own=share(room,item,offer)
  if(own.error) throw Error(own.error)
  state.proposal=offer
  room.deadline=Math.min(state.latestDeadline,now+decisionMs)
}
function cancel(room,now,reason){
  const state=session.get(room)
  state.proposal=null
  room.event.id=++state.sequence
  room.deadline=Math.min(state.latestDeadline,Math.max(now+10000,state.originalDeadline))
  if(!bySeat(room,room.active).online) room.deadline=Math.min(room.deadline,now+offlineMs)
  announce(room,reason+'，未扣合伙款')
}
function approve(room,item,now){
  const state=session.get(room)
  const offer=state.proposal
  if(offer.accepted.includes(item.seat)) throw Error('已确认过本次合伙')
  const error=share(room,item,offer).error
  if(error) throw Error(error)
  const accepted=[...offer.accepted,item.seat]
  if(accepted.length!==offer.seats.length){offer.accepted=accepted;return}
  const choice=state.card.options[0]
  const members=offer.seats.map(seat=>bySeat(room,seat))
  const updates=members.map(member=>{
    const {cost,income,error}=share(room,member,offer)
    if(error) throw Error('合伙人已不满足条件，无法成交')
    const partners=members.filter(person=>person!==member).map(person=>person.name)
    const asset={...choice.effect.asset,worth:cost,income,partners}
    const next={...member,holdings:member.holdings.slice()}
    resolve(next,{...choice,effect:{...choice.effect,cash:-cost,asset}})
    return {member,next,partners,cost,income}
  })
  for(const {member,next,partners,cost,income} of updates){
    const previous=member.cash
    Object.assign(member,next)
    record(room,member,offer.name,'共同投资','与'+partners.join('、')+'合伙，出资 '+money(cost)+' 元，每月收益 '+money(income)+' 元。',previous,{partners})
  }
  announce(room,members.length+' 人共同投资「'+offer.name+'」')
  advance(room,now)
}
export function act(room,item,data,now=Date.now()){
  if(room.phase!=='playing'||!room.players.includes(item)||!playing(item)||!item.online||item.bot)
    throw Error('当前无法行动')
  if(data.round!==room.round||now>=room.deadline||now>=room.endsAt) throw Error('本次行动已结束')
  if(!['roll','rest'].includes(data.type)&&(!room.event||data.eventId!==room.event.id)) throw Error('事件已变更')
  clock(room,now)
  const state=session.get(room)
  const pending=state.proposal
  if(pending){
    if(pending.id!==data.id||!pending.seats.includes(item.seat)) throw Error('没有对应的合伙邀请')
    if(data.type==='cancel') cancel(room,now,'合伙邀请已撤回')
    else if(data.type==='accept') approve(room,item,now)
    else throw Error('请先处理合伙邀请')
  }else{
    if(data.type==='participate'){
      participate(room,item,data,now)
      return true
    }
    if(item.seat!==room.active) throw Error('还没轮到你')
    if(state.window?.done) throw Error('你已完成选择，正在等待同桌')
    if(data.type==='roll') roll(room,item,data.wings===true,now)
    else if(data.type==='draw') takeCard(room,item,now)
    else if(data.type==='rest') rest(room,item,now)
    else if(data.type==='claim') claim(room,item,data.cover,now)
    else if(data.type==='trade'){
      trade(room,item,data)
      finishDecision(room,now)
    }
    else if(data.type==='choose') decide(room,item,data.index,now)
    else if(data.type==='propose') propose(room,item,data,now)
    else throw Error('操作已失效')
  }
  return true
}

function computer(room,item,now){
  const card=session.get(room).card
  if(!card) return roll(room,item,item.wings>0,now)
  if(card.draw) return takeCard(room,item,now)
  if(card.kind==='逆流'&&card.protection&&item.covers[card.protection]) return claim(room,item,card.protection,now)
  const {kind,options}=card
  const valid=options.map((choice,index)=>choice.error?-1:index).filter(index=>index!==-1)
  let index=valid[0]
  if(kind==='机会'){
    const order=item.cash>130000&&item.skill>=4&&item.social>=3&&item.energy>=2?[3,2,1,0]:
      item.cash>60000&&item.social>=2&&item.energy>=1?[2,1,0]:item.energy>2&&randomInt(2)?[0,1]:[1]
    index=order.find(value=>valid.includes(value))??valid.at(-1)
  }else if(kind==='觉察') index=valid[randomIndex(valid)]
  else if(kind==='逆流'&&item.energy<=0&&options[1]?.effect.energy>0&&valid.includes(1)) index=1
  else if(['结婚','生子','慈善'].includes(kind)&&
    (item.energy<=2||item.flow==='平流'||item.children||randomInt(3))) index=valid.at(-1)
  else if(['起点','精力补给'].includes(kind)&&item.energy<=2&&valid.includes(1)) index=1
  else if(['副业','金融','企业','房产'].includes(kind)&&item.free&&item.cash+options[0].effect.cash<goals[item.dream].cost) index=1
  if(index===undefined) return advance(room,now)
  decide(room,item,index,now)
}
function timeout(room,item,now){
  const state=session.get(room)
  const card=state.card
  if(card&&['逆流','重启','行情'].includes(card.kind)){
    if(card.draw) takeCard(room,item,now,true)
    const options=state.card.options
    if(options[0].error) options.push(skip())
    return decide(room,item,options[0].error?options.length-1:0,now)
  }
  if(card?.kind==='结算日'){
    const previous=item.cash
    item.cash+=card.overdue
    record(room,item,card.title,'结算超时','未领取收入，负现金流和临时支出照常扣除。',previous)
    if(state.landing){
      const tile=state.landing
      state.landing=null
      return land(room,item,tile,now)
    }
  }else if(card) record(room,item,card.title,'超时跳过','本次未提交选择。',item.cash)
  announce(room,item.name+' 本回合超时')
  advance(room,now)
}
export function tick(room,now=Date.now()){
  if(room.phase!=='playing') return false
  let changed=clock(room,now)
  if(room.phase!=='playing') return true
  const item=bySeat(room,room.active)
  const state=session.get(room)
  const group=state.window
  if(group?.mode==='stocks'){
    const expired=person=>{
      if(person.online){
        group.disconnected.delete(person.seat)
        return false
      }
      if(!group.disconnected.has(person.seat)) group.disconnected.set(person.seat,now)
      return now-group.disconnected.get(person.seat)>=stockReconnectMs
    }
    for(const seat of group.pending){
      const person=bySeat(room,seat)
      if(playing(person)&&!expired(person)) continue
      group.pending.delete(seat)
      announce(room,person.name+' 已离线，本次未交易')
      changed=true
    }
    if(group.done){
      if(group.pending.size) return changed
      advance(room,now)
      return true
    }
    if(item.bot){
      if(now<room.deadline) return changed
      computer(room,item,now)
    }else if(expired(item)){
      const previous=item.cash
      if(state.card.market) resolve(item,{effect:{market:state.card.market}})
      record(room,item,state.card.title,'离线未交易','断线后未及时重连，保留持仓。',previous)
      announce(room,item.name+' 已离线，本次未交易')
      finishDecision(room,now)
    }else return changed
    return true
  }
  if(group){
    for(const seat of group.pending){
      const person=bySeat(room,seat)
      if(!playing(person)||!person.online) group.pending.delete(seat)
    }
    if(now>=group.until||!group.pending.size){
      state.window=null
      if(group.done){
        advance(room,now)
        return true
      }
      changed=true
    }else if(group.done) return changed
  }
  const offer=state.proposal
  if(offer){
    if(now>=room.deadline||offer.seats.some(seat=>!bySeat(room,seat)?.online)){
      cancel(room,now,'合伙超时或成员离线')
      return true
    }
    if(now>=offer.due){
      const bot=offer.seats.map(seat=>bySeat(room,seat)).find(person=>person.bot&&!offer.accepted.includes(person.seat))
      if(bot){
        offer.due=now+botMs
        if(share(room,bot,offer).error) cancel(room,now,bot.name+' 暂时无法参加')
        else approve(room,bot,now)
        return true
      }
    }
    return changed
  }
  if(now>=room.deadline){
    if(item.bot) computer(room,item,now)
    else timeout(room,item,now)
    return true
  }
  if(!item.online&&room.deadline>now+offlineMs){
    room.deadline=now+offlineMs
    return true
  }
  if(item.online&&room.deadline<state.originalDeadline){
    room.deadline=state.originalDeadline
    return true
  }
  return changed
}
export function depart(room,item,now=Date.now()){
  if(room.phase!=='playing'||!room.players.includes(item)||item.left) return false
  clock(room,now)
  if(room.phase!=='playing') return true
  const offer=session.get(room).proposal
  if(offer?.seats.includes(item.seat)) cancel(room,now,'合伙成员离开')
  settleDraw(item,'提前离席','本次没有作出选择。',0)
  Object.assign(item,{left:true,online:false,listening:false,mic:false})
  if(!item.ending) item.ending=room.age+' 岁，提前离开了棋盘。'
  announce(room,item.name+' 提前离席')
  const group=session.get(room).window
  if(group) group.pending.delete(item.seat)
  if(group?.done&&!group.pending.size) advance(room,now)
  else if(room.active===item.seat&&!group) advance(room,now)
  else if(room.active===item.seat&&!group.done) finishDecision(room,now)
  else checkEnd(room)
  return true
}
function visiblePlayer(person,own,finished){
  const {seat,name,gender,look,bot,online,left,career,dream,energy,skill,social,joy,flow,position,wings,
    family,free,achieved,eliminated,won,worth,income,mic,listening}=person
  const common={seat,name,gender,look,bot:!!bot,online,left,career,dream,energy,skill,social,joy,flow,position,wings,
    family,free,achieved,eliminated,won,worth,income,mic,listening}
  if(!own) return common
  const {salary,baseSalary,jobless,living,debt,interest,expense,totalIncome,monthly,cash,spouse,
    children,childExpense,holdings,history,ending}=person
  return {...common,mainIncome:person.mainIncome,sideIncome:person.sideIncome,costs:person.costs,drawCount:person.draws.length,salary,baseSalary,jobless,living,debt,interest,expense,totalIncome,monthly,cash,spouse,
    children,childExpense,holdings,rest:restOffer(person),covers:{...person.covers},history:finished?history:history.slice(-historyLimit),ending}
}
export function view(room,item){
  if(!room.players.includes(item)) throw Error('没有这个座位')
  const {phase,round,duration,target,active,event,winners,reason}=room
  const state=session.get(room)
  const offer=state?.proposal
  const group=state?.window
  const waitingForTable=!!group?.done
  const stockPending=group?.mode==='stocks'?[...group.pending]:[]
  if(group?.mode==='stocks'&&!group.done&&!bySeat(room,active).bot) stockPending.unshift(active)
  let participation=null
  if(group?.pending.has(item.seat)){
    participation={mode:group.mode,until:group.until}
    if(group.mode==='takeover'){
      const {desc,error}=projectOption(item,state.card.options[0])
      Object.assign(participation,{desc,error,story:state.card.story})
    }
  }
  const partnership=offer?.seats.includes(item.seat)?{id:offer.id,name:offer.name,owner:offer.owner,seats:offer.seats,
    accepted:offer.accepted,...share(room,item,offer)}:null
  const visibleEvent=event&&(item.seat!==active||waitingForTable)?{id:event.id,kind:event.kind,title:event.title,
    story:event.draw?'等待当前玩家抽牌。':'等待当前玩家处理事件。',options:[],
    ...(event.draw?{draw:true}:{}),...(event.drawn?{drawn:true}:{})}:event
  return {phase,round,duration,target,difficulty:room.difficulty??3,active,age:room.age??20,bell:room.bell??0,dice:room.dice||[],
    ...(room.tutorial?{tutorial:{...room.tutorial}}:{}),...(room.wedding?{wedding:{...room.wedding}}:{}),
    quotes:room.quotes||[],featured:item.seat===active||participation?state?.card?.featured:undefined,
    protections,participation,waitingForTable,stockPending,groupUntil:group?.mode==='takeover'?group.until:0,
    deadline:room.deadline||0,endsAt:room.endsAt||0,startedAt:room.startedAt||0,nextBell:room.nextBell||0,
    players:room.players.map(person=>visiblePlayer(person,person===item,phase==='finished')),event:visibleEvent||null,partnership,
    winners:winners||[],reason:reason||'',log:room.log||[]}
}
