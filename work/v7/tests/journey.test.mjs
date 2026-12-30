import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {catalog} from '../cards/loader.mjs'
import {draw,drawCompanion} from '../cards.mjs'
import {levels} from '../economy.mjs'
import {act,careers,depart,drawHistory,player,profile,replay,setDifficulty,start,tick,tracks,view} from '../game.mjs'

mock.method(crypto,'randomInt',(min,max)=>max===undefined?(min===100?99:0):Math.max(0,min))
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

const manager=careers.findIndex(job=>job.name==='产品经理')
const initial=10000
function table(target=2){
  assert(manager>=0)
  const players=[0,1].map(seat=>profile(player('玩家'+seat,seat),manager,seat,seat?'男':'女'))
  return {phase:'waiting',players,target,duration:90}
}
function game(){
  const room=table()
  start(room,initial)
  return room
}
function send(room,type,data={},seat=room.active){
  return act(room,room.players[seat],{type,round:room.round,eventId:room.event?.id,...data},room.deadline-44000)
}
function land(room,kind){
  const item=room.players[room.active]
  const route=tracks[item.flow]
  const destination=route.indexOf(kind)
  assert(destination>=0)
  item.position=(destination+route.length-1)%route.length
  send(room,'roll')
  assert.equal(room.event.kind,kind==='逆流入口'?'逆流':kind)
}
const choose=(room,index=0)=>send(room,'choose',{index})
function ownerTurn(room){
  if(room.active===1) tick(room,room.deadline)
  assert.equal(room.active,0)
}
function recover(room,index=0){
  ownerTurn(room)
  land(room,'精力补给')
  choose(room,index)
}

test('产品经理标准档与线下报表一致，还款依次冲抵信用卡、其他负债和新增贷款',()=>{
  const room=game(),[owner]=room.players
  const me=view(room,owner).players[0]
  assert.equal(view(room,owner).difficulty,3)
  assert.deepEqual([me.cash,me.debt,me.energy,me.worth],[10000,60000,4,-50000])
  assert.deepEqual([me.mainIncome,me.sideIncome,me.income,me.totalIncome,me.expense,me.monthly],[10000,0,0,10000,7500,2500])
  assert.deepEqual(me.costs,{personal:2000,tax:200,housing:4000,credit:40000,other:20000,
    creditCost:1200,otherCost:100,loans:0,loansCost:0,interest:1300})
  recover(room,2)
  assert.deepEqual([owner.cash,owner.debt,owner.costs.credit,owner.costs.creditCost,owner.monthly],[0,50000,30000,900,2800])
  owner.debt+=5000
  owner.cash=35000
  recover(room,2)
  assert.deepEqual([owner.costs.credit,owner.costs.creditCost,owner.costs.other,owner.costs.otherCost],[0,0,15000,75])
  assert.deepEqual([owner.debt,owner.costs.loans,owner.costs.loansCost,owner.interest],[20000,5000,20,95])
  owner.cash=21000
  recover(room,2)
  assert.deepEqual([owner.cash,owner.debt,owner.interest,owner.expense,owner.monthly],[1000,0,0,6200,3800])
})

test('五档同一职业、同一项目与同一逆流事件，现金和收益递减，支出和损失递增',()=>{
  assert.equal(levels.length,5)
  const room=table()
  const samples=levels.map((level,index)=>{
    setDifficulty(room,index+1)
    const owner=room.players[0]
    const project=draw('副业',owner,{}).options[0].effect.asset
    const setback=draw('逆流',{...owner,salary:0},{}).options[0].effect
    assert.equal(project.name,catalog.副业[0].标题)
    assert.equal(owner.difficulty,index+1)
    assert.equal(owner.costs.personal+owner.costs.tax+owner.costs.housing+owner.interest,owner.expense)
    return [owner.cash,owner.expense,project.income,-setback.cash]
  })
  for(let i=1;i<samples.length;i++){
    const previous=samples[i-1],current=samples[i]
    assert(current[0]<previous[0]&&current[1]>previous[1])
    assert(current[2]<previous[2]&&current[3]>previous[3])
  }
  assert.deepEqual(samples[2],[10000,7500,catalog.副业[0].基础月入,5200])
})

test('换档以职业底数重算，保留人物，机器人同档，开局锁定，重开延续难度',()=>{
  const room=table(6)
  const original=structuredClone(room.players)
  for(const level of [1,5,5,2,3]) setDifficulty(room,level)
  assert.deepEqual(room.players,original)
  setDifficulty(room,4)
  const opening=structuredClone(room.players)
  start(room,initial)
  assert.throws(()=>setDifficulty(room,1),/开局前/)
  assert.equal(room.players.filter(item=>item.bot).length,4)
  for(const item of room.players){
    assert.equal(item.difficulty,4)
    const job=catalog.职业[item.career]
    assert.equal(item.cash,Math.round(job.现金*0.8))
    assert.equal(item.living,Math.round(job.月支出*1.1))
  }
  tick(room,room.endsAt)
  replay(room)
  assert.equal(view(room,room.players[0]).difficulty,4)
  assert.deepEqual(room.players,opening)
  start(room,initial)
  assert(room.players.every(item=>item.difficulty===4))
})

test('无效档位不能污染房间和已有玩家的初始账目',()=>{
  const room=table()
  setDifficulty(room,2)
  const original=structuredClone(room)
  for(const invalid of [0,6,1.5,'3',null,undefined,NaN,Infinity,true,{},[2]]){
    assert.throws(()=>setDifficulty(room,invalid),/难度/)
    assert.deepEqual(room,original)
  }
  assert.throws(()=>start({...room,difficulty:6},initial),/难度/)
  assert.deepEqual(room,original)
})

test('主副业再高也不能晋层，被动月入恰等于支出时留在普通层或从平流层返回',()=>{
  const room=game(),[owner]=room.players
  owner.holdings.push({kind:'副业',income:9000,worth:20000})
  recover(room)
  assert.deepEqual([owner.mainIncome,owner.sideIncome,owner.income,owner.flow],[10000,9000,0,'普通'])
  for(const kind of ['金融','企业','房产']) owner.holdings.push({kind,income:2500,worth:50000})
  recover(room)
  assert.deepEqual([owner.income,owner.totalIncome,owner.monthly,owner.free,owner.flow],[7500,26500,19000,false,'普通'])
  const origin=owner.position
  owner.holdings[1].income++
  recover(room)
  assert.deepEqual([owner.free,owner.flow,owner.position],[true,'平流',0])
  owner.holdings[1].income--
  recover(room)
  assert.deepEqual([owner.free,owner.flow,owner.position],[false,'普通',origin])
})

test('普通和平流都可跌入逆流，即使被动收入足够也要先走到重启',()=>{
  for(const flow of ['普通','平流']){
    const room=game(),[owner]=room.players
    owner.holdings.push({kind:'企业',income:10000,worth:60000})
    if(flow==='平流'){recover(room);ownerTurn(room)}
    assert.equal(owner.flow,flow)
    land(room,'逆流入口')
    assert.equal(owner.flow,'逆流')
    tick(room,room.deadline)
    assert.deepEqual([owner.free,owner.flow,owner.jobless],[true,'逆流',true])
    assert.equal(drawHistory(room,owner).items[0].after,'逆流')
    recover(room)
    assert.equal(owner.flow,'逆流')
    ownerTurn(room)
    land(room,'重启')
    choose(room)
    assert.deepEqual([owner.flow,owner.jobless,owner.mainIncome],['平流',false,10000])
  }
})

test('伴侣牌库共 120 人，首轮无重名、故事不重复，12 种形象各 10 人',()=>{
  const state={}
  const people=Array.from({length:120},()=>drawCompanion(state))
  assert.equal(catalog.伴侣.length,120)
  assert.equal(new Set(people.map(person=>person.name)).size,120)
  assert.equal(new Set(people.map(person=>person.story)).size,120)
  for(let actor=0;actor<12;actor++) assert.equal(people.filter(person=>person.look.actor===actor).length,10)
})

test('结婚格仅由本人显式抽一次，拒绝保留个人牌史，再遇可登记，旁观者看不到候选资料',()=>{
  const room=game(),[owner,other]=room.players
  land(room,'结婚')
  const pending=room.event.id
  assert.equal(room.event.draw,true)
  assert.equal(room.event.candidate,undefined)
  assert.equal(drawHistory(room,owner).total,0)
  assert.throws(()=>choose(room))
  assert.throws(()=>send(room,'draw',{},1))
  send(room,'draw')
  const first=view(room,owner).event.candidate
  assert(first.name&&first.story&&first.job&&first.look&&first.age===20)
  assert.throws(()=>send(room,'draw',{eventId:pending}))
  assert.throws(()=>send(room,'draw'))
  assert.throws(()=>send(room,'choose',{eventId:pending,index:0}))
  assert.equal(drawHistory(room,owner).total,1)
  const publicEvent=view(room,other).event
  assert.equal(publicEvent.candidate,undefined)
  assert.deepEqual(publicEvent.options,[])
  assert(!JSON.stringify(publicEvent).includes(first.name))
  const rejected=room.event.options.at(-1).name
  choose(room,room.event.options.length-1)
  assert.deepEqual([owner.spouse,owner.married,owner.cash],[null,false,10000])
  assert(!view(room,other).wedding)
  ownerTurn(room)
  land(room,'结婚')
  send(room,'draw')
  const second=room.event.candidate
  assert.notEqual(first.name,second.name)
  const weddingRound=room.round
  choose(room)
  assert.deepEqual(owner.spouse,second)
  assert.deepEqual(view(room,other).wedding,{seat:owner.seat,round:weddingRound})
  assert.deepEqual(view(room,other).log.filter(entry=>entry.includes('结婚了！')),['玩家0 结婚了！'])
  assert.deepEqual([owner.cash,owner.mainIncome,owner.expense],[10000+second.cash,10000+second.salary,7500+second.living])
  const [accepted,declined]=drawHistory(room,owner).items
  assert.deepEqual([accepted.candidate,accepted.change,declined.candidate,declined.decision,declined.change],[second,second.cash,first,rejected,0])
  assert.equal(drawHistory(room,other).total,0)
  const spectator=view(room,other)
  for(const key of ['spouse','draws','drawCount','history','costs','mainIncome','sideIncome']) assert(!(key in spectator.players[0]))
  for(const candidate of [first,second]) assert(!JSON.stringify(spectator).includes(candidate.name))
  ownerTurn(room)
  land(room,'结婚')
  assert.equal(room.event.draw,undefined)
  assert.equal(room.event.candidate,undefined)
  assert.throws(()=>send(room,'draw'))
})

test('产品经理婚后育儿，每个孩子支出 2000 元，逐次消耗本人精力',()=>{
  const room=game(),[owner,other]=room.players
  land(room,'结婚')
  send(room,'draw')
  choose(room)
  const {expense,monthly,energy}=owner
  for(const count of [1,2]){
    ownerTurn(room)
    land(room,'生子')
    choose(room)
    assert.deepEqual([owner.children,owner.childExpense,owner.energy],[count,2000*count,energy-count])
    assert.deepEqual([owner.expense,owner.monthly,other.energy],[expense+2000*count,monthly-2000*count,4])
    assert.equal(owner.history.at(-1).moment,'birth')
  }
})

test('个人牌史超过百条可倒序翻页，新牌插入不影响旧游标，不能冒认其他玩家',()=>{
  const room=game(),[owner,other]=room.players
  for(let i=0;i<103;i++){
    recover(room)
    land(room,'起点')
    choose(room)
  }
  let page=drawHistory(room,owner)
  assert.deepEqual([page.total,page.items.length,page.before],[103,12,92])
  assert.equal(view(room,owner).players[0].drawCount,103)
  recover(room)
  const records=[...page.items]
  while(page.before!==null){
    const cursor=page.before
    page=drawHistory(room,owner,cursor)
    assert(page.items.length>0&&page.items.length<=12)
    assert(page.before===null||page.before<cursor)
    records.push(...page.items)
  }
  assert.deepEqual(records.map(card=>card.id),Array.from({length:103},(_,index)=>103-index))
  assert(records.every(card=>card.kind==='精力补给'&&card.decision&&card.flow==='普通'))
  assert(drawHistory(room,other).items.every(card=>card.kind==='起点'))
  assert.throws(()=>drawHistory(room,{...owner}),/座位/)
  for(const cursor of [0,-1,1.5,'9',NaN,null,106]) assert.throws(()=>drawHistory(room,owner,cursor),/位置/)
})

test('未翻牌超时不生成候选，翻牌后超时只结算一次，离席和终局封存未选记录，重开清空',()=>{
  const room=game(),[owner,other]=room.players
  land(room,'结婚')
  tick(room,room.deadline)
  assert.equal(drawHistory(room,owner).total,0)
  ownerTurn(room)
  land(room,'结婚')
  send(room,'draw')
  assert.equal(drawHistory(room,owner).items[0].decision,null)
  tick(room,room.deadline)
  assert.deepEqual([owner.married,owner.cash,owner.draws.length,owner.draws[0].decision],[false,10000,1,'超时跳过'])
  assert(!view(room,owner).wedding)
  land(room,'结婚')
  send(room,'draw')
  assert(depart(room,other,room.deadline-1))
  assert.equal(other.draws[0].decision,'提前离席')
  assert.throws(()=>drawHistory(room,other),/座位/)
  land(room,'结婚')
  send(room,'draw')
  tick(room,room.endsAt)
  assert.deepEqual(drawHistory(room,owner).items.map(card=>card.decision),['旅程结束','超时跳过'])
  assert.equal(owner.married,false)
  replay(room)
  assert.throws(()=>drawHistory(room,owner),/座位/)
  assert.deepEqual(drawHistory(room,room.players[0]),{items:[],before:null,total:0})
})
