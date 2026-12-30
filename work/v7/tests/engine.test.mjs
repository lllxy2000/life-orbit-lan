import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {catalog} from '../cards/loader.mjs'
import {act,careers,depart,dreams,maxPlayers,player,profile,replay,start,tick,tracks,view} from '../game.mjs'

let die=1,forceFirst=false
const original=crypto.randomInt
mock.method(crypto,'randomInt',(...args)=>{
  if(args.length===1&&args[0]===100) return 99
  if(args.length===2&&args[0]===1&&args[1]===7) return die
  if(args.length===1&&(forceFirst||args[0]===2)) return 0
  return original(...args)
})
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

const adjustment=room=>catalog.结算日.牌.find(item=>room.event.title.endsWith(' · '+item.标题)).额外收支
const initial=10000
function game(real=2,target=real,duration=90){
  const players=Array.from({length:real},(_,seat)=>profile(player('玩家'+seat,seat),3,seat%4,'女'))
  const room={code:'private',phase:'waiting',players,target,duration}
  start(room,initial)
  return room
}
const actionTimes=new WeakMap()
function send(room,seat,type,data={},now=room.deadline===room.endsAt?(actionTimes.get(room)??initial)+1:room.deadline-1){
  actionTimes.set(room,now)
  return act(room,room.players.find(item=>item.seat===seat),{type,round:room.round,eventId:room.event?.id,...data},now)
}
function roll(room,position,points=1,wings=false,now=room.deadline-1){
  const current=room.players.find(item=>item.seat===room.active)
  current.position=position
  die=points
  send(room,room.active,'roll',{wings},now)
}
const choose=(room,index=0)=>send(room,room.active,'choose',{index})
function reveal(room){
  const pending=room.event
  assert.equal(pending.draw,true)
  assert.equal(pending.drawn,undefined)
  assert.equal(pending.joint,undefined)
  assert.deepEqual(pending.options,[])
  for(const item of room.players) assert.equal(view(room,item).event.draw,true)
  const observer=room.players.find(item=>item.seat!==room.active)
  assert.throws(()=>send(room,observer.seat,'draw'))
  assert.throws(()=>choose(room))
  assert.throws(()=>send(room,room.active,'draw',{eventId:pending.id-1}))
  send(room,room.active,'draw')
  assert.equal(room.event.kind,pending.kind==='投资'?'金融':pending.kind)
  assert.notEqual(room.event.id,pending.id)
  assert.equal(room.event.draw,undefined)
  assert(room.event.options.length>0)
  assert(view(room,observer).event.options.length===0)
  for(const item of room.players) assert.equal(view(room,item).event.drawn,true)
  assert.throws(()=>send(room,room.active,'draw',{eventId:pending.id}))
  assert.throws(()=>send(room,room.active,'draw'))
}
function beforeTurn(room){
  while(room.active!==0&&room.phase==='playing'){
    if(view(room,room.players[0]).participation?.mode==='stocks'){
      send(room,0,'participate',{action:'pass'})
    }else{
      actionTimes.set(room,room.deadline)
      tick(room,room.deadline)
    }
  }
}
const proposed=(room,index=0,seats=[1])=>{
  roll(room,0)
  choose(room,index)
  reveal(room)
  send(room,0,'propose',{index:0,seats})
  return view(room,room.players[0]).partnership
}

test('职业、性别、梦想、人数、在线限制和公开视图',()=>{
  const owner=player('甲',0)
  assert.equal(maxPlayers,6)
  for(let i=0;i<30;i++){
    profile(owner,-1,-1,'随机')
    assert(careers[owner.career]&&dreams[owner.dream]&&['男','女'].includes(owner.gender))
  }
  for(const illegal of ['0',0.1,careers.length,null]) assert.throws(()=>profile(owner,illegal,0,'女'))
  const room={code:'private',phase:'waiting',players:[owner],target:1,duration:90}
  assert.throws(()=>start(room))
  room.target=7
  assert.throws(()=>start(room))
  room.target=6
  owner.online=false
  assert.throws(()=>start(room))
  owner.online=true
  start(room,initial)
  assert.equal(room.players.length,6)
  assert(room.players.every(item=>item.position===0&&item.flow==='普通'&&item.age===20))
  assert.deepEqual(Object.values(tracks).map(route=>route.length),[24,32,8])
  assert(dreams.every(dream=>tracks.平流[dream.position]==='梦想'))
  assert.throws(()=>profile(owner,1,1,'男'))
  const result=view(room,owner)
  assert(!('code' in result))
  assert('history' in result.players[0])
  for(const key of ['history','holdings','cash','debt','spouse','salary']) assert(!(key in result.players[1]))
  assert.throws(()=>view(room,{...owner}))
})

test('各职业初始精力为 3 至 5 点，产品经理为 4 点',()=>{
  for(const [index,job] of catalog.职业.entries()){
    const actor=profile(player('甲',0),index,0)
    assert.equal(actor.energy,job.精力)
    assert(actor.energy>=3&&actor.energy<=5)
    if(job.名称==='产品经理') assert.equal(actor.energy,4)
  }
})

test('开局默认 40 分钟，拒绝非法时长',()=>{
  const room={phase:'waiting',players:[player('甲',0)],target:2}
  for(const duration of [0,15,41,120,'40',null]){
    room.duration=duration
    assert.throws(()=>start(room,initial),/时长/)
  }
  delete room.duration
  start(room,initial)
  assert.equal(room.duration,40)
  assert.equal(room.endsAt,initial+40*60000)
})

for(const duration of [16,24,40,60,90,105,115]) test(duration+' 分钟、三钟五年、60 岁终局与重开',()=>{
  const room=game(1,4,duration)
  const interval=duration*60000/24
  assert.equal(room.endsAt,initial+duration*60000)
  for(let bell=1;bell<=24;bell++){
    assert.equal(room.nextBell,initial+interval*bell)
    assert(tick(room,room.nextBell))
    assert.equal(room.bell,bell)
    assert.equal(room.age,20+5*Math.floor(bell/3))
  }
  assert.equal(room.phase,'finished')
  assert.equal(room.age,60)
  assert(!tick(room,room.endsAt+1000))
  replay(room)
  assert.equal(room.phase,'waiting')
  assert.equal(room.players.length,1)
  assert.equal(room.players[0].gender,'女')
  assert.equal(room.players[0].history.length,0)
  assert.equal(room.duration,duration)
  start(room,initial)
  assert.equal(room.active,0)
  assert.equal(room.players.length,4)
})

for(const [index,kind,cost] of [[0,'副业',100],[1,'投资',100],[2,'房产',500],[3,'企业',500]]){
  test(kind+' 先付费再抽牌，重复请求无效，主动放弃仍保留考察费及流水',()=>{
    const room=game(),[actor,other]=room.players
    const before=actor.cash
    assert.throws(()=>send(room,1,'roll'))
    assert.throws(()=>send(room,0,'roll',{wings:true}))
    roll(room,0)
    assert.equal(room.event.kind,'机会')
    assert.equal(actor.cash,before)
    assert.throws(()=>send(room,0,'draw'))
    assert.throws(()=>send(room,0,'roll'))
    assert.equal(view(room,other).event.options.length,0)
    const old=room.event.id
    choose(room,index)
    assert.equal(room.event.kind,kind)
    assert.equal(actor.cash,before-cost)
    assert.equal(actor.history[0].change,-cost)
    assert.equal(actor.history[0].decision,kind)
    assert.throws(()=>send(room,0,'choose',{index:0,eventId:old}))
    assert.throws(()=>send(room,0,'choose',{index:0,eventId:undefined}))
    assert.throws(()=>send(room,0,'propose',{seats:[1],index:0}))
    reveal(room)
    choose(room,1)
    assert.equal(actor.cash,before-cost)
    assert.equal(actor.history.length,2)
    assert.equal(actor.history[1].change,0)
    if(view(room,other).participation){
      assert(['副业','企业'].includes(kind))
      send(room,other.seat,'participate',{action:'pass'})
    }
    assert.equal(room.active,1)
  })
}

test('本人休息代替掷骰，前两次各恢复两点，第三次按月总收入向上取整收费且不超过十点',()=>{
  const room=game(),[owner,other]=room.players
  const {cash,position}=owner
  owner.energy=5
  owner.holdings.push({kind:'副业',name:'兼职',worth:100,income:11})
  const offer=()=>view(room,owner).players[0].rest
  assert.equal(view(room,other).players[0].rest,undefined)
  assert.throws(()=>send(room,1,'rest'))
  for(let count=0;count<2;count++){
    const {round}=room
    assert.deepEqual(offer(),{free:2-count,cost:0,gain:2,error:''})
    send(room,0,'rest')
    assert.equal(room.active,other.seat)
    assert.equal(room.round,round+1)
    assert.equal(owner.position,position)
    assert.equal(owner.cash,cash)
    assert.equal(owner.energy,5+2*(count+1))
    assert.equal(owner.rests,count+1)
    assert.equal(other.rests,0)
    beforeTurn(room)
    assert.throws(()=>send(room,0,'rest',{round}))
  }
  const fee=Math.ceil((owner.salary+11)/10)
  assert.deepEqual(offer(),{free:0,cost:fee,gain:1,error:''})
  owner.cash=fee-1
  assert.throws(()=>send(room,0,'rest'),/现金不足/)
  assert.deepEqual([owner.cash,owner.rests,owner.energy],[fee-1,2,9])
  owner.cash=cash
  const {round}=room
  send(room,0,'rest')
  assert.equal(owner.history.at(-1).change,-fee)
  assert.equal(owner.position,position)
  beforeTurn(room)
  assert.throws(()=>send(room,0,'rest',{round}))
  assert.throws(()=>send(room,0,'rest'),/精力已满/)
  assert.deepEqual([owner.cash,owner.rests,owner.energy],[cash-fee,3,10])
  tick(room,room.endsAt)
  replay(room)
  assert.equal(room.players[0].rests,0)
})

test('停在结算日才可另付月总收入一成掷一颗恢复骰，行走点数、位置及休息次数保持不变',()=>{
  for(const energy of [2,9]){
    const room=game(),[owner]=room.players
    owner.cash=0
    owner.energy=energy
    owner.totalIncome+=11
    const fee=Math.ceil(owner.totalIncome/10)
    roll(room,2,2)
    assert.throws(()=>send(room,0,'rest'),/掷骰前/)
    const index=room.event.options.findIndex(option=>option.name==='结算并掷骰补精力')
    assert(index>0)
    const request={round:room.round,eventId:room.event.id,index}
    const net=owner.monthly+adjustment(room)-fee
    assert.equal(room.event.options[index].error,'')
    die=5
    choose(room,index)
    assert.throws(()=>send(room,0,'choose',request))
    assert.equal(owner.cash,net)
    assert.equal(owner.energy,Math.min(10,energy+5))
    assert.equal(owner.position,4)
    assert.equal(owner.rests,0)
    assert.deepEqual(room.dice,[2])
    const record=owner.history.at(-1)
    assert.equal(record.energyRoll,5)
    assert.equal(record.change,net)
    assert(record.story.includes('实际 +'+(owner.energy-energy)))
    assert.equal(owner.draws.at(-1).result,record.story)
  }
})

test('结算后余额不足或精力已满不可掷恢复骰，失败不扣费用且仍可正常结算',()=>{
  for(const full of [false,true]){
    const room=game(),[owner]=room.players
    if(full) owner.energy=10
    else Object.assign(owner,{cash:0,monthly:-3000})
    const {cash,energy}=owner
    roll(room,3)
    const index=room.event.options.findIndex(option=>option.name==='结算并掷骰补精力')
    assert(index>0)
    assert.throws(()=>choose(room,index),full?/精力已满/:/现金不足/)
    assert.deepEqual([owner.cash,owner.energy,owner.history.length],[cash,energy,0])
    const expected=Math.max(0,cash+owner.monthly+adjustment(room))
    choose(room)
    assert.equal(owner.cash,expected)
    assert.equal(owner.energy,energy)
    assert.equal(owner.history.at(-1).energyRoll,undefined)
  }
})

test('点击确认结算、防重复领取、路过结算后慈善、银翅膀与三枚骰子',()=>{
  const room=game(),[owner]=room.players
  const before=owner.cash
  roll(room,3,2)
  const id=room.event.id,extra=adjustment(room)
  assert.equal(room.event.kind,'结算日')
  assert(room.event.story.includes('慈善'))
  assert(!room.event.options.some(option=>option.name.includes('掷骰补精力')))
  const startingEnergy=owner.energy
  assert(!Object.hasOwn(room.event,'phrase'))
  assert.throws(()=>send(room,1,'choose',{index:0}),/还没轮到你/)
  assert.throws(()=>send(room,0,'choose',{index:0,round:room.round-1}),/本次行动已结束/)
  assert.throws(()=>send(room,0,'choose',{index:0,eventId:id-1}),/事件已变更/)
  assert.equal(owner.cash,before)
  choose(room)
  assert.equal(owner.cash,before+owner.monthly+extra)
  assert.equal(owner.energy,startingEnergy)
  assert.equal(room.event.kind,'慈善')
  assert.throws(()=>send(room,0,'choose',{index:0,eventId:id}),/事件已变更/)
  choose(room)
  assert.equal(owner.cash,before+owner.monthly+extra-Math.ceil(owner.totalIncome/10))
  assert.equal(owner.wings,1)
  beforeTurn(room)
  roll(room,5,1,true)
  assert.deepEqual(room.dice,[1,1,1])
  assert.equal(owner.wings,0)
  assert.equal(owner.position,8)
  assert.equal(room.event.kind,'精力补给')
  const energy=owner.energy
  choose(room)
  assert.equal(owner.energy,energy+catalog.精力补给.休息.精力恢复)
})

test('电脑经过结算日自动确认标准结算',()=>{
  const room=game(1,2),[,bot]=room.players
  tick(room,room.deadline)
  bot.position=3
  die=1
  tick(room,room.deadline)
  const expected=bot.cash+bot.monthly+adjustment(room)
  tick(room,room.deadline)
  assert.equal(bot.cash,expected)
  assert.equal(bot.history.at(-1).decision,catalog.结算日.名称)
  assert.equal(room.active,0)
})

test('跨过多个结算日一次确认，超时正数不领、负数变债务',()=>{
  const room=game(),[owner]=room.players
  owner.wings=1
  roll(room,0,6,true)
  assert.equal(room.event.kind,'结算日')
  const before=owner.cash,extra=adjustment(room)
  choose(room)
  assert.equal(owner.cash,before+3*owner.monthly+extra)
  beforeTurn(room)
  roll(room,3)
  const next=owner.cash+Math.min(0,adjustment(room))
  tick(room,room.deadline)
  assert.equal(owner.cash,next)
  assert.equal(owner.history.at(-1).decision,'结算超时')
  beforeTurn(room)
  owner.cash=50
  owner.salary=0
  owner.monthly=-owner.expense
  roll(room,3)
  const expectedDebt=4150-Math.min(0,adjustment(room))
  tick(room,room.deadline)
  assert.equal(owner.cash,0)
  assert.equal(owner.debt,expectedDebt)
  assert.equal(owner.interest,Math.ceil(expectedDebt/250))
})

test('结婚合并报表、生子增加个人支出与精力消耗，精力 -2 淘汰',()=>{
  const room=game(),[owner]=room.players
  const cash=owner.cash
  roll(room,5)
  reveal(room)
  choose(room)
  assert(owner.married)
  assert.equal(owner.cash,cash+owner.spouse.cash)
  assert.equal(owner.expense,owner.living+owner.spouse.living+owner.interest)
  assert.equal(owner.totalIncome,owner.salary+owner.spouse.salary+owner.income)
  assert.equal(owner.monthly,owner.totalIncome-owner.expense)
  beforeTurn(room)
  owner.energy=-1
  roll(room,12)
  choose(room)
  assert.equal(owner.childExpense,900)
  assert.equal(owner.children,1)
  assert.equal(owner.energy,-2)
  assert(owner.eliminated)
  assert.equal(room.active,1)
  assert.equal(room.phase,'playing')
  tick(room,room.deadline)
  assert.equal(room.active,1)
})

test('逆流入口、失业付月支出、觉察与重启复职',()=>{
  const room=game(),[owner]=room.players
  owner.cash=2000000
  const salary=owner.salary
  owner.energy=10
  const before=owner.cash
  roll(room,9)
  assert.equal(owner.flow,'逆流')
  assert.equal(owner.position,0)
  assert.equal(room.event.kind,'逆流')
  forceFirst=true
  try{reveal(room)}finally{forceFirst=false}
  assert.match(room.event.title,/失业/)
  choose(room)
  beforeTurn(room)
  assert.equal(owner.cash,before-owner.expense)
  assert.equal(owner.baseSalary,salary)
  assert(owner.jobless)
  assert.equal(owner.salary,0)
  assert(owner.monthly<0)
  roll(room,0)
  assert.equal(room.event.kind,'觉察')
  reveal(room)
  choose(room,room.event.options.findIndex(option=>!option.error))
  beforeTurn(room)
  roll(room,6,4)
  assert.equal(room.event.kind,'重启')
  choose(room)
  assert.equal(owner.salary,owner.baseSalary)
  assert.equal(owner.flow,'普通')
  assert.equal(owner.position,10)
})

test('行情等候点击后才展示实际事件，过结算日再进入抽牌步骤',()=>{
  const room=game()
  roll(room,8)
  assert.equal(room.event.kind,'行情')
  reveal(room)
  assert.deepEqual(view(room,room.players[0]).stockPending,[0,1])
  send(room,1,'participate',{action:'pass'})
  choose(room)
  assert.equal(room.active,1)
  beforeTurn(room)
  roll(room,10,4)
  assert.equal(room.event.kind,'结算日')
  assert.throws(()=>send(room,0,'draw'))
  choose(room)
  assert.equal(room.event.kind,'觉察')
  reveal(room)
})

test('逆流和行情超时按默认选项执行，考察后未抽牌超时只扣考察费',()=>{
  for(const [position,kind] of [[9,'逆流'],[8,'行情']]){
    const room=game(),[actor]=room.players
    roll(room,position)
    assert.equal(room.event.kind,kind)
    assert(room.event.draw)
    const before=actor.cash
    tick(room,room.deadline)
    assert.equal(room.active,1)
    assert.equal(actor.history.length,1)
    assert.notEqual(actor.history[0].decision,'超时跳过')
    assert(!actor.history[0].title.startsWith('抽取'))
    if(kind==='逆流') assert(actor.cash<before)
  }
  const room=game(),[actor]=room.players
  const before=actor.cash
  roll(room,0)
  choose(room,2)
  assert(room.event.draw)
  tick(room,room.deadline)
  assert.equal(room.active,1)
  assert.equal(actor.cash,before-500)
  assert.equal(actor.holdings.length,0)
  assert.equal(actor.history.at(-1).decision,'超时跳过')
})

test('电脑分步掷骰、支付、抽牌和决策，旁观者可同步识别牌面状态',()=>{
  const room=game(1,2),[owner,bot]=room.players
  die=1
  tick(room,room.deadline)
  assert.equal(room.active,bot.seat)
  tick(room,room.deadline)
  assert.equal(room.event.kind,'机会')
  const before=bot.cash
  tick(room,room.deadline)
  assert(bot.cash<before)
  assert(view(room,owner).event.draw)
  const id=room.event.id
  const deadline=room.deadline
  assert.equal(tick(room,deadline-1),false)
  tick(room,deadline)
  assert.notEqual(id,room.event.id)
  assert(view(room,owner).event.drawn)
  assert.equal(room.deadline,deadline+1500)
  tick(room,room.deadline)
  assert.equal(room.active,owner.seat)
})

test('财务自由严格大于月开销，梦想必须主动完成，最后真人达成后不等待电脑',()=>{
  const room=game(1,2),[owner]=room.players
  owner.cash=dreams[owner.dream].cost
  owner.holdings=[{name:'稳定收入',kind:'金融',worth:100000,income:owner.expense}]
  roll(room,7)
  choose(room)
  assert.equal(owner.flow,'普通')
  beforeTurn(room)
  owner.holdings[0].income++
  roll(room,7)
  choose(room)
  assert.equal(owner.flow,'平流')
  assert.equal(owner.position,0)
  beforeTurn(room)
  roll(room,3)
  assert.equal(room.event.kind,'梦想')
  choose(room,1)
  assert(!owner.won)
  beforeTurn(room)
  roll(room,11)
  choose(room)
  assert(owner.won&&owner.achieved&&owner.free)
  assert.deepEqual(room.winners,[0])
  assert.equal(room.phase,'finished')
})

test('大额梦想按本人所选费用校验现金，差一元不可预支，恰好足额才一次扣款',()=>{
  for(const [name,amount] of [['环球旅行',800000],['让所有孩子吃上饭',3000000]]){
    const index=dreams.findIndex(item=>item.name===name)
    const owner=profile(player('玩家',0),0,index,'女')
    const room={phase:'waiting',duration:90,players:[owner],target:2}
    start(room,initial)
    owner.cash=amount-1
    owner.holdings=[{name:'稳定收入',kind:'金融',worth:amount,income:owner.expense+1}]
    roll(room,7)
    choose(room)
    assert.equal(owner.flow,'平流')
    beforeTurn(room)
    roll(room,3)
    assert(room.event.title.includes(name))
    assert(room.event.story.includes(dreams[index].vision))
    assert.match(room.event.options[0].error,/还差 1 元/)
    assert.throws(()=>choose(room),/现金不足/)
    assert.equal(owner.cash,amount-1)
    assert(!owner.achieved)
    choose(room,1)
    beforeTurn(room)
    owner.cash=amount
    roll(room,11)
    choose(room)
    assert.equal(owner.cash,0)
    assert.equal(owner.history.at(-1).change,-amount)
    assert(owner.won&&owner.achieved)
  }
})

test('三人企业合伙，全员同意才按座位分配本金、月入，个人精力全额支付',()=>{
  const room=game(4)
  for(const item of room.players) Object.assign(item,{cash:500000,energy:8,skill:8,social:8})
  const offer=proposed(room,3,[2,1])
  const joint=room.event.joint
  assert.deepEqual(offer.seats,[0,1,2])
  assert.equal(view(room,room.players[3]).partnership,null)
  assert.throws(()=>send(room,3,'cancel',{id:offer.id}))
  send(room,1,'accept',{id:offer.id})
  assert.throws(()=>send(room,1,'accept',{id:offer.id}))
  assert(room.players.every(item=>item.holdings.length===0))
  assert.equal(room.players[0].cash,499500)
  send(room,2,'accept',{id:offer.id})
  assert.equal(room.active,1)
  for(const item of room.players.slice(0,3)){
    const portion=value=>Math.floor(value/3)+Number(item.seat<value%3)
    const asset=item.holdings[0]
    assert.equal(asset.worth,portion(joint.cost))
    assert.equal(asset.income,portion(joint.income))
    assert.equal(asset.partners.length,2)
    assert.equal(item.energy,8-joint.energy)
    assert.equal(item.cash,500000-asset.worth-(item.seat===0?500:0))
    assert.equal(item.monthly,item.totalIncome-item.expense)
  }
  assert(!room.players[3].holdings.length)
})

test('合伙门槛不可互借，拒绝、离线和超时取消，考察费不退',()=>{
  const room=game(),[owner,guest]=room.players
  guest.energy=0
  const initialCash=owner.cash
  const offer=proposed(room)
  assert.match(view(room,guest).partnership.error,/精力/)
  assert.throws(()=>send(room,1,'accept',{id:offer.id}))
  send(room,1,'cancel',{id:offer.id})
  assert.equal(view(room,owner).partnership,null)
  assert.throws(()=>send(room,0,'propose',{index:0,seats:[1,1]}))
  assert.throws(()=>send(room,0,'propose',{index:0,seats:[0]}))
  assert.throws(()=>send(room,0,'propose',{index:0,seats:[4]}))
  send(room,0,'propose',{index:0,seats:[1]})
  guest.online=false
  tick(room,room.deadline-1)
  assert.equal(view(room,owner).partnership,null)
  guest.online=true
  send(room,0,'propose',{index:0,seats:[1]})
  tick(room,room.deadline)
  assert.equal(view(room,owner).partnership,null)
  tick(room,room.deadline)
  assert.equal(owner.cash,initialCash-100)
  assert.equal(owner.history[0].change,-100)
  assert.equal(owner.history[1].change,0)
})

test('离线和重连截止时间、电脑约 1.5 秒行动和主动离席',()=>{
  const room=game(2,3),[owner,guest]=room.players
  const original=room.deadline
  owner.online=false
  tick(room,initial)
  assert.equal(room.deadline,initial+3000)
  owner.online=true
  tick(room,initial+1)
  assert.equal(room.deadline,original)
  depart(room,owner,initial+10)
  assert.equal(room.active,1)
  tick(room,room.deadline)
  assert.equal(room.active,2)
  const deadline=room.deadline
  assert.equal(tick(room,deadline-1),false)
  assert(tick(room,deadline))
  assert.equal(room.deadline,deadline+1500)
  depart(room,guest,deadline+10)
  assert.equal(room.phase,'finished')
})

test('真实玩家可邀请电脑，电脑也须等确认，不能跨回合重复提交',()=>{
  const room=game(1,2),[owner,bot]=room.players
  const offer=proposed(room)
  assert.deepEqual(offer.accepted,[0])
  const due=room.deadline-45000+1500
  assert.equal(tick(room,due-1),false)
  tick(room,due)
  assert.equal(room.active,bot.seat)
  assert.equal(owner.holdings.length,1)
  assert.equal(bot.holdings.length,1)
  assert.throws(()=>send(room,0,'accept',{round:1,id:offer.id}))
})
