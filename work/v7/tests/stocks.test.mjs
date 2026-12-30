import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {catalog,fees} from '../cards/loader.mjs'
import {act,drawHistory,player,profile,replay,start,tick,tracks,view} from '../game.mjs'

const news=catalog.行情.牌
const rising=news.findIndex(card=>card.类别==='全部'&&card.变动百分比>0)
const original=crypto.randomInt
let investment=1
mock.method(crypto,'randomInt',(...args)=>{
  if(args.length===1&&args[0]===100) return 99
  if(args.length===2&&args[0]===1&&args[1]===7) return 1
  if(args.length===1&&args[0]===2) return investment
  if(args.length===1&&args[0]===catalog.行情.股票.length) return 0
  if(args.length===1&&args[0]===news.length) return rising
  return original(...args)
})
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

function game(){
  const players=['小雨','小夏'].map((name,seat)=>profile(player(name,seat),3,0))
  const room={phase:'waiting',players,target:2,duration:90}
  let now=10000
  start(room,now)
  const stock=room.quotes[0]
  assert(stock.dividend>0)
  const order={code:stock.code,side:'buy',lots:1}
  function send(type,data={},seat=room.active){
    return act(room,players[seat],{type,round:room.round,eventId:room.event?.id,...data},++now)
  }
  const wait=milliseconds=>tick(room,now+=milliseconds)
  function pass(){
    const seat=1-room.active
    assert.equal(view(room,players[seat]).featured,stock.code)
    send('participate',{action:'pass'},seat)
  }
  function land(kind){
    const actor=players[room.active]
    actor.position=tracks[actor.flow].indexOf(kind)-1
    send('roll')
    assert.equal(room.event.kind,kind)
  }
  function stocks(){
    land('机会')
    assert.deepEqual(room.event.options.slice(0,4).map(option=>option.name),['副业','投资','房产','企业'])
    assert.equal(room.event.options.length,5)
    send('choose',{index:1})
    assert.equal(room.event.kind,'投资')
    assert(room.event.draw)
    send('draw')
    assert.equal(room.event.kind,'股票')
    assert(room.event.drawn)
    assert.equal(view(room,players[room.active]).featured,stock.code)
    pass()
  }
  return {room,players,order,send,land,stocks,pass,wait,price:stock.price,dividend:stock.dividend}
}

test('同一个投资入口也会抽到金融项目，不开放股票交易',context=>{
  investment=0
  context.after(()=>{investment=1})
  const {room,players:[owner],send,land,order}=game()
  const cash=owner.cash
  land('机会')
  send('choose',{index:1})
  assert.equal(room.event.kind,'投资')
  send('draw')
  assert.equal(room.event.kind,'金融')
  assert.equal(owner.cash,cash-fees.投资)
  assert.deepEqual(view(room,owner).stockPending,[])
  assert.throws(()=>send('trade',order))
  send('choose',{index:1})
  assert.equal(room.active,1)
})

test('股票只收一次考察费，买入按手扣款，分红进入被动收入，个人交易记录仅本人可见',()=>{
  const {room,players:[owner,guest],order,send,stocks,price,dividend}=game()
  const before=structuredClone(owner)
  assert.equal(fees.投资,100)
  assert(!Object.hasOwn(fees,'股票'))
  stocks()
  assert.equal(owner.cash,before.cash-fees.投资)
  assert.deepEqual(view(room,guest).event.options,[])
  const purchase={...order,lots:3,round:room.round,eventId:room.event.id}
  send('trade',purchase)
  assert.equal(room.active,guest.seat)
  assert.throws(()=>send('trade',purchase,owner.seat))
  assert.equal(owner.cash,before.cash-fees.投资-3*price)
  assert.equal(owner.worth,before.worth-fees.投资)
  assert.equal(owner.income,before.income+3*dividend)
  assert.equal(owner.monthly,before.monthly+3*dividend)
  assert.equal(owner.sideIncome,before.sideIncome)
  assert.equal(owner.energy,before.energy)
  assert.equal(owner.holdings.length,1)
  const [asset]=owner.holdings
  assert.equal(asset.kind,'股票')
  assert.equal(asset.code,order.code)
  assert.equal(asset.lots,3)
  assert.equal(asset.worth,3*price)
  assert.equal(asset.cost,3*price)
  assert.equal(asset.income,3*dividend)
  assert.equal(owner.history.at(-1).change,-3*price)
  assert.equal(drawHistory(room,owner).items[0].change,-3*price)
  assert.deepEqual(view(room,owner).players[0].holdings,owner.holdings)
  const observer=view(room,guest)
  assert.deepEqual(observer.quotes,room.quotes)
  for(const field of ['cash','holdings','history','draws']) assert(!Object.hasOwn(observer.players[0],field))
})

test('只有当前玩家翻牌后可交易，伪造请求、无效股数、超支及卖空均不改变持仓',()=>{
  const {room,players:[owner,guest],order,send,land,price,pass}=game()
  land('机会')
  assert.throws(()=>send('trade',order))
  send('choose',{index:1})
  assert.throws(()=>send('trade',order))
  const stale=room.event.id
  send('draw')
  const before=structuredClone(room)
  assert.throws(()=>send('trade',order,guest.seat))
  for(const fields of [{eventId:stale},{round:room.round-1},{code:'UNKNOWN'},{code:room.quotes[1].code},{side:'other'},{side:'sell'},
    ...[0,-1,1.5,'1',null,Number.MAX_SAFE_INTEGER,Math.floor(owner.cash/price)+1].map(lots=>({lots}))]){
    assert.throws(()=>send('trade',{...order,...fields}))
  }
  assert.deepEqual(room,before)
  pass()
  send('choose',{index:0})
  assert.equal(room.active,guest.seat)
  assert.equal(owner.cash,before.players[0].cash)
  assert.equal(owner.holdings.length,0)
})

test('行情翻开一次，全桌持仓同步按新价重估，卖出按现价入账并减少后续分红',()=>{
  const {room,players,order,send,stocks,land,pass,price,dividend}=game()
  const [owner,guest]=players
  for(const lots of [3,2]){
    stocks()
    send('trade',{...order,lots})
  }
  const before=structuredClone(players)
  const opening=structuredClone(room.quotes)
  land('行情')
  assert.deepEqual(room.quotes,opening)
  assert.throws(()=>send('trade',order))
  send('draw')
  assert.equal(room.event.title,news[rising].标题)
  const latest=structuredClone(room.quotes)
  const quote=latest.find(item=>item.code===order.code)
  assert.equal(quote.previous,price)
  assert(quote.price>price)
  assert.equal(quote.history.at(-1),quote.price)
  assert.deepEqual(view(room,guest).quotes,latest)
  for(const person of players){
    const previous=before[person.seat]
    const [asset]=person.holdings
    assert.equal(asset.cost,asset.lots*price)
    assert.equal(asset.worth,asset.lots*quote.price)
    assert.equal(person.worth,previous.worth+asset.lots*(quote.price-price))
    assert.equal(person.cash,previous.cash)
    assert.equal(person.income,previous.income)
  }
  assert.throws(()=>send('draw'))
  assert.throws(()=>send('trade',{...order,side:'sell',lots:4}))
  pass()
  send('trade',{...order,side:'sell',lots:2})
  assert.deepEqual(room.quotes,latest)
  assert.equal(owner.cash,before[0].cash+2*quote.price)
  assert.equal(owner.holdings[0].lots,1)
  assert.equal(owner.holdings[0].cost,price)
  assert.equal(owner.holdings[0].worth,quote.price)
  assert.equal(owner.income,dividend)
  assert.equal(owner.worth,before[0].worth+3*(quote.price-price))
  assert.equal(guest.income,2*dividend)
  stocks()
  send('trade',{...order,side:'sell',lots:2})
  assert.equal(guest.holdings.length,0)
  assert.equal(guest.income,0)
  assert.equal(guest.cash,before[1].cash+2*quote.price-fees.投资)
})

test('行情加仓按同一代码合并并保留原成本，另一桌和重开局都使用独立初始报价',()=>{
  const {room,players:[owner],send,stocks,land,pass,wait,order,price,dividend}=game()
  const other=game().room
  const initialQuotes=structuredClone(room.quotes)
  stocks()
  send('trade',order)
  wait(45000)
  land('行情')
  send('draw')
  pass()
  const quote=room.quotes.find(item=>item.code===order.code)
  send('trade',{...order,lots:2})
  assert.equal(owner.holdings.length,1)
  assert.equal(owner.holdings[0].lots,3)
  assert.equal(owner.holdings[0].cost,price+2*quote.price)
  assert.equal(owner.holdings[0].worth,3*quote.price)
  assert.equal(owner.income,3*dividend)
  assert.deepEqual(other.quotes,initialQuotes)
  const end=room.endsAt
  tick(room,end)
  replay(room)
  start(room,end+1)
  assert.deepEqual(room.quotes,initialQuotes)
  assert(room.players.every(person=>!person.holdings.length&&!person.income))
})

test('股票及行情超过原倒计时仍等待抽牌人确认，不自动交易或再次刷新报价',()=>{
  const {room,players:[owner,guest],send,land,stocks,order,price,dividend,pass,wait}=game()
  stocks()
  send('trade',order)
  const cash=guest.cash
  stocks()
  wait(45001)
  assert.deepEqual(view(room,guest).stockPending,[guest.seat])
  assert.equal(guest.cash,cash-fees.投资)
  assert.equal(guest.holdings.length,0)
  send('choose',{index:0})
  const balance=owner.cash
  land('行情')
  send('draw')
  pass()
  const latest=structuredClone(room.quotes)
  wait(45001)
  assert.deepEqual(view(room,owner).stockPending,[owner.seat])
  send('choose',{index:0})
  assert.deepEqual(room.quotes,latest)
  assert.equal(room.active,guest.seat)
  const quote=room.quotes.find(item=>item.code===order.code)
  assert(quote.price>price)
  assert.equal(owner.cash,balance)
  assert.equal(owner.holdings[0].lots,1)
  assert.equal(owner.holdings[0].worth,quote.price)
  assert.equal(owner.income,dividend)
})
