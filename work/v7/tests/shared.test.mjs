import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {act,depart,player,profile,start,tick,tracks,view} from '../game.mjs'
import {catalog} from '../cards/loader.mjs'

const sector=catalog.行情.牌[0].类别
const featured=catalog.行情.股票.findIndex(stock=>stock.关联类别===sector)
mock.method(crypto,'randomInt',(minimum,maximum)=>{
  if(maximum!==undefined) return minimum
  if(minimum===100) return 99
  if(minimum===2) return 1
  if(minimum===catalog.行情.股票.length) return featured
  return 0
})
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

function table(count=3,target=count){
  const players=Array.from({length:count},(_,seat)=>profile(player('玩家'+seat,seat),3,0))
  const room={phase:'waiting',players,target}
  let now=10000
  start(room,now)
  for(const person of players) Object.assign(person,{cash:200000,skill:8,social:8,energy:6})
  const send=(person,type,data={},time=++now)=>act(room,person,{type,round:room.round,eventId:room.event?.id,...data},time)
  const participate=(person,action,data={},time)=>send(person,'participate',{action,...data},time)
  const offer=person=>view(room,person).participation
  const pending=()=>view(room,players[0]).stockPending
  const wait=milliseconds=>tick(room,now+=milliseconds)
  const leave=person=>depart(room,person,++now)
  function draw(kind){
    const owner=players[room.active]
    const tile=kind==='行情'?'行情':'机会'
    owner.position=tracks[owner.flow].indexOf(tile)-1
    send(owner,'roll')
    const direction=kind==='股票'?'投资':kind
    if(tile==='机会') send(owner,'choose',{index:room.event.options.findIndex(choice=>choice.name===direction)})
    assert.equal(room.event.kind,direction)
    assert(room.event.draw)
    assert(players.every(person=>!offer(person)))
    send(owner,'draw')
    assert.equal(room.event.kind,kind)
    assert(room.event.drawn)
  }
  const quote=room.quotes[featured]
  const order={code:quote.code,side:'buy',lots:1}
  return {room,players,send,participate,offer,draw,quote,order,pending,wait,leave}
}

test('股票翻开后同桌各自买卖一次，抽牌人先成交时要等其余玩家回应',()=>{
  const {room,players:[owner,guest,other],draw,offer,send,participate,order,quote,pending}=table()
  draw('股票')
  assert.deepEqual(pending(),[0,1,2])
  for(const person of room.players) assert.equal(view(room,person).featured,order.code)
  const wrong={...order,code:room.quotes.find(stock=>stock.code!==order.code).code}
  assert.throws(()=>participate(guest,'trade',wrong))
  assert.throws(()=>send(owner,'trade',wrong))
  const balance=owner.cash,guestBalance=guest.cash
  assert(!offer(owner))
  assert.equal(offer(guest).mode,'stocks')
  assert.equal(offer(guest).until,offer(other).until)
  assert.throws(()=>participate(owner,'trade',order))
  assert.throws(()=>send(guest,'trade',order))
  assert.throws(()=>send(guest,'choose',{index:0}))
  assert.throws(()=>participate(guest,'trade',{...order,eventId:room.event.id-1}))
  assert.throws(()=>participate(guest,'trade',{...order,round:room.round-1}))
  assert.throws(()=>participate(guest,'trade',{...order,side:'sell'}))
  assert.throws(()=>participate(guest,'take'))
  send(owner,'trade',{...order,lots:2})
  assert.deepEqual(pending(),[1,2])
  assert(view(room,owner).waitingForTable)
  assert.equal(room.active,owner.seat)
  assert.throws(()=>send(owner,'trade',order))
  participate(guest,'trade',order)
  assert.deepEqual(pending(),[2])
  assert(!offer(guest))
  assert.throws(()=>participate(guest,'trade',order))
  assert.throws(()=>participate(guest,'pass'))
  assert.equal(owner.cash,balance-2*quote.price)
  assert.equal(guest.cash,guestBalance-quote.price)
  assert.equal(owner.income,2*quote.dividend)
  assert.equal(guest.income,quote.dividend)
  assert(view(room,owner).waitingForTable)
  participate(other,'pass')
  assert.deepEqual(pending(),[])
  assert.equal(room.active,guest.seat)
  assert(!room.event)
  assert.equal(other.holdings.length,0)
})

test('行情只重估一次，同桌先卖出或放弃后，仍由抽牌人按同一报价决定',()=>{
  const {room,players:[seller,owner,other],draw,offer,send,participate,order,quote,pending,wait}=table()
  draw('股票')
  participate(owner,'pass')
  participate(other,'pass')
  send(seller,'trade',{...order,lots:2})
  const balance=seller.cash
  draw('行情')
  assert.equal(offer(seller).mode,'stocks')
  assert.equal(view(room,seller).featured,quote.code)
  assert.equal(view(room,owner).featured,quote.code)
  assert.equal(quote.sector,sector)
  const wrong={...order,code:room.quotes.find(stock=>stock.sector!==sector).code}
  assert.throws(()=>send(owner,'trade',wrong))
  assert.throws(()=>participate(seller,'trade',wrong))
  const updated=structuredClone(room.quotes)
  const latest=updated.find(stock=>stock.code===quote.code)
  assert.equal(latest.history.length,2)
  assert.equal(latest.previous,quote.price)
  assert.notEqual(latest.price,quote.price)
  assert.equal(seller.holdings[0].worth,2*latest.price)
  participate(seller,'trade',{...order,side:'sell'})
  participate(other,'pass')
  wait(45001)
  assert.deepEqual(pending(),[owner.seat])
  assert.equal(room.active,owner.seat)
  assert(!view(room,owner).waitingForTable)
  assert.equal(seller.cash,balance+latest.price)
  assert.equal(seller.holdings[0].lots,1)
  assert.equal(seller.income,quote.dividend)
  const cash=owner.cash
  send(owner,'trade',order)
  assert.equal(owner.cash,cash-latest.price)
  assert.deepEqual(room.quotes,updated)
  assert.equal(room.active,other.seat)
})

for(const kind of ['股票','行情']){
  test(kind+'抽牌人放弃后，20 秒和 45 秒仍等同桌主动确认',()=>{
    const {room,players:[owner,guest],draw,offer,send,participate,pending,wait}=table(2)
    draw(kind)
    const balance=guest.cash
    send(owner,'choose',{index:0})
    for(const delay of [20000,25001]){
      wait(delay)
      assert(view(room,owner).waitingForTable)
      assert.deepEqual(pending(),[guest.seat])
      assert.equal(offer(guest).mode,'stocks')
      assert.equal(room.active,owner.seat)
    }
    participate(guest,'pass')
    assert.equal(room.active,guest.seat)
    assert.equal(guest.cash,balance)
    assert(!guest.holdings.length&&!owner.holdings.length&&!offer(guest))
  })

  test(kind+'单人和电脑同桌时只等真人，等待不暂停人生时钟',()=>{
    const {room,players:[owner,bot],draw,offer,pending,wait}=table(1,2)
    draw(kind)
    assert(!offer(bot))
    wait(45001)
    assert.deepEqual(pending(),[owner.seat])
    wait(60000)
    assert.equal(room.bell,1)
    assert.deepEqual(pending(),[owner.seat])
    tick(room,room.endsAt)
    assert.equal(room.phase,'finished')
    assert.equal(room.age,60)
    assert.equal(owner.holdings.length,0)
  })
}

for(const position of ['抽牌人','同桌']){
  test(position+'断线不到 30 秒可重连并继续交易',()=>{
    const {room,players:[owner,guest],draw,order,send,participate,pending,wait}=table(2)
    draw('股票')
    const person=position==='抽牌人'?owner:guest
    if(person===owner) participate(guest,'pass')
    else send(owner,'choose',{index:0})
    person.online=false
    wait(1)
    wait(29999)
    assert.deepEqual(pending(),[person.seat])
    person.online=true
    wait(1)
    wait(45000)
    assert.deepEqual(pending(),[person.seat])
    if(person===owner) send(owner,'trade',order)
    else participate(guest,'trade',order)
    assert.equal(person.holdings[0].lots,1)
    assert.equal(room.active,guest.seat)
  })

  test(position+'持续离线到 30 秒才跳过，已经完成的交易不重复',()=>{
    const {room,players:[owner,guest],draw,order,send,participate,pending,wait}=table(2)
    draw('股票')
    const person=position==='抽牌人'?owner:guest
    const buyer=person===owner?guest:owner
    if(person===owner) participate(guest,'trade',order)
    else send(owner,'trade',order)
    const cash=person.cash
    person.online=false
    wait(1)
    wait(29999)
    assert.deepEqual(pending(),[person.seat])
    wait(1)
    assert.deepEqual(pending(),[])
    assert.equal(room.active,guest.seat)
    assert.equal(person.cash,cash)
    assert.equal(person.holdings.length,0)
    assert.equal(buyer.holdings[0].lots,1)
  })
}

test('主动离席立即移出待确认名单，其他在线真人仍需逐个确认',()=>{
  const {room,players:[owner,first,second],draw,pending,leave,participate}=table()
  draw('行情')
  leave(first)
  assert.deepEqual(pending(),[owner.seat,second.seat])
  leave(owner)
  assert.deepEqual(pending(),[second.seat])
  participate(second,'pass')
  assert.equal(room.active,second.seat)
  assert(!room.event)
})

for(const kind of ['副业','企业']) test(kind+'仅在明确放弃后开放接手，合格的在线真人先到先得',()=>{
  const {room,players:[owner,first,second,poor,offline,bot],draw,offer,send,participate}=table(5,6)
  poor.cash=0
  offline.online=false
  draw(kind)
  const {cost,energy,income}=room.event.joint
  const balance=owner.cash,initialEnergy=owner.energy
  const capital=second.cash,available=second.energy
  assert(!offer(first))
  assert.throws(()=>participate(first,'take'))
  send(owner,'choose',{index:1})
  assert(view(room,owner).waitingForTable)
  assert.equal(offer(first).mode,'takeover')
  assert.equal(offer(second).until,room.deadline)
  for(const person of [owner,poor,offline,bot]){
    assert(!offer(person))
    assert.throws(()=>participate(person,'take'))
  }
  const pending={round:room.round,eventId:room.event.id}
  participate(second,'take')
  assert.equal(room.active,first.seat)
  assert.throws(()=>participate(first,'take',pending))
  assert(!offer(first)&&!first.holdings.length&&!owner.holdings.length)
  assert.equal(owner.cash,balance)
  assert.equal(owner.energy,initialEnergy)
  assert.equal(second.cash,capital-cost)
  assert.equal(second.energy,available-energy)
  assert.equal(second.holdings[0].kind,kind)
  assert.equal(kind==='副业'?second.sideIncome:second.income,income)
})

test('接手者可放弃，剩余席位超时后不自动成交',()=>{
  const {room,players:[owner,first,second],draw,offer,send,participate}=table()
  draw('副业')
  send(owner,'choose',{index:1})
  participate(first,'pass')
  assert.throws(()=>participate(first,'take'))
  const {until}=offer(second)
  assert.throws(()=>participate(second,'take',{},until))
  tick(room,until)
  assert.equal(room.active,first.seat)
  assert(room.players.every(person=>!person.holdings.length&&!offer(person)))
})

test('合伙中不能改为个人接手，确认后按原规则分摊出资、各自承担精力',()=>{
  const {room,players:[owner,partner,other],draw,send,participate,offer}=table()
  draw('企业')
  const {cost,energy}=room.event.joint
  const capital=owner.cash+partner.cash,initial=owner.energy
  send(owner,'propose',{index:0,seats:[partner.seat]})
  const {id}=view(room,partner).partnership
  assert.throws(()=>participate(other,'take'))
  assert.throws(()=>participate(partner,'take',{id}))
  send(partner,'accept',{id})
  assert.equal(room.active,partner.seat)
  assert(!offer(other)&&!other.holdings.length)
  assert.equal(owner.cash+partner.cash,capital-cost)
  for(const person of [owner,partner]){
    assert.equal(person.energy,initial-energy)
    assert.equal(person.holdings[0].kind,'企业')
  }
})
