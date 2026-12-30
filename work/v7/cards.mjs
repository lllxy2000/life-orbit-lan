import {randomInt} from 'node:crypto'
import {catalog,projects,format} from './cards/loader.mjs'

import {loanCost,difficulty,scale} from './economy.mjs'

const decks=new WeakMap()
const limit=10
const floorEnergy=-2
const risks=new Set(catalog.逆流.牌.map(card=>card.类别==='疾病'?'保险':card.保障))
export const protections=Object.fromEntries(Object.entries(catalog.逆流.保障)
  .filter(([key])=>risks.has(key))
  .map(([key,cover])=>[key,{...cover,可重复:cover.可重复??(key==='坡道')}]))
const protectionDeck=Object.keys(protections)
const labels={cash:'现金',salary:'月薪',living:'月支出',energy:'精力',skill:'能力',social:'人脉',joy:'快乐'}
const currency=value=>value.toLocaleString('zh-CN')
const signed=value=>(value>0?'+':'')+currency(value)
const percentIncome=(asset,rate)=>Math.round(asset.income*(100+rate)/100)
const matches=(asset,market)=>asset.kind!=='股票'&&(market.kind==='全部'||asset.kind===market.kind)

function take(room,pool,allowed=()=>true){
  if(!decks.has(room)) decks.set(room,new Map())
  const pools=decks.get(room)
  if(!pools.has(pool)) pools.set(pool,{counts:new Map(),last:null})
  const state=pools.get(pool)
  const eligible=pool.filter(allowed)
  const count=item=>state.counts.get(item)||0
  const minimum=eligible.reduce((low,item)=>Math.min(low,count(item)),Infinity)
  const leastSeen=eligible.filter(item=>count(item)===minimum)
  const remaining=leastSeen.length>1?leastSeen.filter(item=>item!==state.last):leastSeen
  const chosen=remaining[randomInt(remaining.length)]
  state.counts.set(chosen,minimum+1)
  state.last=chosen
  return chosen
}

export function drawCompanion(state){
  const {姓名:name,职业:job,故事:story,形象:actor,肤色:skin,发长:hair}=take(state,catalog.伴侣)
  return {name,job,story,look:{actor,skin,hair}}
}

export function scenario(room,entry){
  return entry.牌?take(room,entry.牌):null
}

function blocked(player,effect){
  if(effect.requireSkill>player.skill) return '需要能力达到 '+effect.requireSkill
  if(effect.requireSocial>player.social) return '需要人脉达到 '+effect.requireSocial
  if(effect.forced) return ''
  if(effect.cash<0&&player.cash+effect.cash<0) return '还差 '+currency(-effect.cash-player.cash)+' 元'
  if(effect.energy<0&&player.energy+effect.energy<0) return '精力不足，需要 '+(-effect.energy)+' 点'
  return ''
}

function describe(player,effect,warn=true){
  const parts=[]
  if(effect.asset) parts.push((effect.asset.kind==='副业'?'副业月入+':'被动月入+')+currency(effect.asset.income))
  if(effect.debt){
    const loans=player.debt-(player.credit||0)-(player.other||0)
    parts.push('贷款+'+currency(effect.debt),'月息+'+currency(loanCost(loans+effect.debt)-loanCost(loans)))
  }
  if(effect.market){
    const affected=player.holdings.filter(asset=>matches(asset,effect.market))
    const delta=affected.reduce((sum,asset)=>sum+percentIncome(asset,effect.market.rate)-asset.income,0)
    parts.push(affected.length?'项目月入'+signed(delta):'暂无对应项目')
  }
  for(const [key,label] of Object.entries(labels)) if(effect[key]) parts.push(label+signed(effect[key]))
  if(effect.requireSkill) parts.push('需能力'+effect.requireSkill)
  if(effect.requireSocial) parts.push('需人脉'+effect.requireSocial)
  if(effect.jobless) parts.push('本人工资归零')
  if(effect.divorce) parts.push('移除配偶收支，保留子女')
  if(effect.forced&&player.cash+(effect.cash||0)<0) parts.push('不足部分转为负债')
  if(warn&&effect.energy<0&&player.energy+effect.energy<=floorEnergy) parts.push('精力耗尽将出局')
  return parts.join(' · ')
}

const attributes=Object.fromEntries(Object.entries(labels).map(([key,label])=>[label,key]))
const changes=effect=>Object.fromEntries(Object.entries(effect).map(([key,value])=>[attributes[key],value]))

export function addPlan(player,card,base={}){
  const extra=changes(card.变化)
  const effect={...base}
  for(const [key,value] of Object.entries(extra)) effect[key]=(effect[key]||0)+value
  const cost={cash:extra.cash<0?effect.cash:0,energy:effect.energy||0}
  const error=blocked(player,cost)
  const details=describe(player,extra,false)
  return {name:card.行动,desc:details,effect,error}
}

export function projectOption(player,choice){
  return {...choice,desc:describe(player,choice.effect),error:blocked(player,choice.effect)}
}

function opportunity(kind,player,room,option,adjustment){
  const {标题:title,总价:worth,基础月入:baseIncome,故事:story,贷款比例:loan=0,
    精力消耗:cost,能力要求:requireSkill,人脉要求:requireSocial}=take(room,projects[kind])
  const {月入浮动百分比:variation,投资:invest,放弃:pass}=catalog.机会
  const debt=Math.floor(worth*loan/100)
  const varied=baseIncome*(100+randomInt(-variation,variation+1))/100
  const yieldRate=difficulty(player.difficulty).yield
  const ordinary=Math.max(1,scale(varied,yieldRate))
  const income=Math.max(1,scale(varied*(100+adjustment)/100,yieldRate))
  const change=adjustment?' 本项目月入 '+currency(ordinary)+' 元 × '+(100+adjustment)+'% → '+currency(income)+' 元（'+signed(adjustment)+'%）。':''
  const asset={name:title,kind,worth,income}
  const purchase={asset,cash:debt-worth,debt,energy:cost?-cost:0,requireSkill,requireSocial}
  const terms=debt?'总价 '+currency(worth)+' 元，首付 '+currency(worth-debt)+' 元。':''
  return {kind,title,story:story+terms+change,options:[
    option(invest.名称,purchase,format(invest.结果,{标题:title})),
    option(pass.名称,{},pass.结果,pass.说明)
  ]}
}

function insight(player,room,option){
  const {标题:title,故事:story,选项:choices}=take(room,catalog.觉察)
  const options=choices.map(({名称:name,变化})=>{
    const effect=changes(变化)
    return option(name,effect,'你选择了“'+name+'”，'+describe(player,effect)+'。')
  })
  return {kind:'觉察',title,story,options}
}

function marketCard(player,room,option){
  const {牌:cards,复盘:review,记录:record,观望:watch}=catalog.行情
  const {标题:title,类别:kind,变动百分比:rate,故事:story}=take(room,cards)
  const market={kind,rate}
  const invested=player.holdings.some(asset=>matches(asset,market))
  const category=kind==='全部'?'全部非股票':kind
  const news='本人持有的'+category+'项目月入'+signed(rate)+'%，股票分红不变。'
  const observe=changes(watch.变化)
  const options=[
    invested?option(record,{market},title+'，'+describe(player,{market})+'。'):
      option(watch.名称,observe,watch.结果,'暂无对应项目 · '+describe(player,observe)),
    option(review.名称,{market,...changes(review.变化)},review.结果)
  ]
  return {kind:'行情',title,story:story+news,options,market}
}

function protectionCard(player,room,option){
  const cover=take(room,protectionDeck,key=>!player.covers[key])
  const {名称:title,费用:cost,说明,可重复}=protections[cover]
  const duration=可重复?'本局可重复使用':'仅可使用一次'
  const story=说明+'遇险时需主动使用。'
  const options=[
    option('购买'+title,{cash:-cost,cover},'已加入「我的保障」，'+duration+'。','支付 '+currency(cost)+' 元 · '+duration),
    option('放弃本次保障',{},'保留现金，日后需重新抽到才可购买。','不扣款，本次机会结束')
  ]
  return {kind:'保障',title,story,options}
}

function setback(player,room,option){
  const deck=catalog.逆流
  const {类别:type,标题:event,故事:story,费用:baseFee,保障:protection}=take(room,deck.牌,card=>{
    if(card.需有子女&&!player.children) return false
    if(card.类别==='失业') return !player.jobless&&player.salary>0
    if(card.类别==='婚变') return player.married&&player.spouse
    return true
  })
  const fee=scale(baseFee||0,difficulty(player.difficulty).loss)
  const title=type+' · '+event
  const choice=(item,effect)=>option(item.名称,effect,item.结果)
  let options
  if(type==='失业'){
    const {离职,引荐}=deck.失业
    const loss={cash:-player.expense,jobless:true,forced:true}
    options=[
      choice(离职,loss),
      choice(引荐,{...loss,energy:-引荐.精力消耗,social:引荐.人脉增加})
    ]
  }else if(type==='婚变'){
    const {和解,离婚}=deck.婚变
    const returned=Math.min(Math.max(0,player.cash),player.spouse.cash)
    options=[
      choice(和解,{cash:-和解.费用,energy:-和解.精力消耗,forced:true}),
      choice(离婚,{divorce:true,cash:-returned,joy:-离婚.快乐减少})
    ]
  }else if(type==='疾病'){
    const {治疗,休养}=deck.疾病
    options=[
      choice(治疗,{cash:-fee,energy:-治疗.精力消耗,forced:true}),
      choice(休养,{cash:-fee-休养.额外费用,energy:休养.精力恢复})
    ]
  }else{
    const {自付,求助}=deck.意外与家庭
    options=[
      choice(自付,{cash:-fee,forced:true}),
      choice(求助,{cash:-Math.ceil(fee*求助.自付百分比/100),energy:-求助.精力消耗,requireSocial:求助.人脉要求})
    ]
  }
  return {kind:'逆流',title,story,options,protection:type==='疾病'?'保险':protection}
}

export function draw(kind,player,room,adjustment=0){
  const option=(name,effect,story,desc)=>({name,effect:{...effect},story,desc:desc??describe(player,effect),error:blocked(player,effect)})
  if(Object.hasOwn(projects,kind)) return opportunity(kind,player,room,option,adjustment)
  if(kind==='觉察') return insight(player,room,option)
  if(kind==='行情') return marketCard(player,room,option)
  if(kind==='保障') return protectionCard(player,room,option)
  if(kind==='逆流') return setback(player,room,option)
  throw Error('未知牌组')
}

export function resolve(player,option){
  const effect=option.effect
  const error=blocked(player,effect)
  if(error) throw Error(error)
  if(effect.cover){
    if(!Object.hasOwn(protections,effect.cover)||player.covers[effect.cover]) throw Error('保障不可重复购买')
    player.covers[effect.cover]=true
  }
  if(effect.jobless){
    player.baseSalary=player.salary
    player.salary=0
    player.jobless=true
  }
  if(effect.divorce){
    player.spouse=null
    player.married=false
    player.family=player.children?'离异 · 子女 '+player.children+' 人':'离异'
  }
  if(effect.market){
    player.holdings=player.holdings.map(asset=>matches(asset,effect.market)?
      {...asset,income:percentIncome(asset,effect.market.rate)}:asset)
  }
  if(effect.asset) player.holdings.push({...effect.asset})
  player.cash+=effect.cash||0
  player.debt+=effect.debt||0
  if(effect.salary){
    player.baseSalary=Math.max(0,(player.jobless?player.baseSalary:player.salary)+effect.salary)
    if(!player.jobless) player.salary=player.baseSalary
  }
  player.living=Math.max(0,player.living+(effect.living||0))
  for(const stat of ['energy','skill','social','joy']){
    const minimum=stat==='energy'?floorEnergy:0
    player[stat]=Math.max(minimum,Math.min(limit,player[stat]+(effect[stat]||0)))
  }
  return option.story
}
