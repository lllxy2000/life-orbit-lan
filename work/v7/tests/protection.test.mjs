import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {catalog} from '../cards/loader.mjs'
import {act,drawHistory,player,profile,replay,start,tick,tracks,view} from '../game.mjs'

const original=crypto.randomInt
let chanceRoll=0
mock.method(crypto,'randomInt',(...args)=>{
  if(args.length===2&&args[0]===1&&args[1]===7) return 1
  if(args.length===1&&args[0]===100) return chanceRoll
  return original(...args)
})
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

const {牌:cards,保障:protections}=catalog.逆流
const illness=cards.find(card=>card.类别==='疾病')
const names=Object.keys(protections)
const empty=Object.fromEntries(names.map(name=>[name,false]))
const complete=Object.fromEntries(names.map(name=>[name,true]))
function game(context){
  context.after(()=>{catalog.逆流.牌=cards;chanceRoll=0})
  const players=['小雨','小夏'].map((name,seat)=>profile(player(name,seat),3,0))
  const room={phase:'waiting',players,target:2,duration:90}
  start(room,10000)
  const [owner,guest]=players
  function send(type,data={},actor=owner){
    const id=['roll','protect'].includes(type)?{}:{eventId:room.event?.id}
    return act(room,actor,{type,round:room.round,...id,...data},room.deadline-1)
  }
  function opportunity(){
    owner.position=tracks[owner.flow].indexOf('机会')-1
    send('roll')
  }
  function drawCover(){
    opportunity()
    assert.equal(room.event.kind,'保障')
    assert.equal(room.event.draw,true)
    send('draw')
    assert.equal(room.event.kind,'保障')
    assert.equal(room.event.options.length,2)
    const name=names.find(key=>protections[key].名称===room.event.title)
    assert(name,'保障牌必须对应唯一的保障定义')
    return name
  }
  function enter(){
    const index=tracks[owner.flow].indexOf('逆流入口')
    assert(index>0)
    owner.position=index-1
    send('roll')
    assert.equal(owner.flow,'逆流')
    assert.equal(owner.position,0)
    assert.equal(room.event.draw,true)
    return index
  }
  function reveal(card){
    catalog.逆流.牌=[card]
    send('draw')
    assert.equal(room.event.kind,'逆流')
    assert(room.event.title.includes(card.标题))
    return {eventId:room.event.id,round:room.round}
  }
  return {room,owner,guest,send,opportunity,drawCover,enter,reveal}
}

test('机会格按配置概率随机进入保障牌，达到概率边界时仍为普通机会',context=>{
  const {保障概率百分比:probability}=catalog.机会
  assert.equal(probability,20)
  const regular=game(context),special=game(context)
  chanceRoll=probability
  regular.opportunity()
  assert.equal(regular.room.event.kind,'机会')
  chanceRoll=probability-1
  special.opportunity()
  assert.equal(special.room.event.kind,'保障')
  assert.equal(special.room.event.draw,true)
})

test('不能直接指定保障或代抽，刷新保持同一张牌，确认后仅扣一次且仅本人能查持有情况',context=>{
  const {room,owner,guest,send,opportunity}=game(context)
  const {round,deadline}=room
  const balance=owner.cash
  assert.deepEqual(view(room,owner).players[0].covers,empty)
  assert.equal(view(room,guest).players[0].covers,undefined)
  assert.throws(()=>send('protect',{cover:'保险'},guest))
  assert.throws(()=>send('protect',{cover:'未知'}))
  assert.throws(()=>send('protect',{cover:'保险'}))
  assert.equal(room.active,owner.seat)
  assert.equal(room.round,round)
  assert.equal(room.deadline,deadline)
  opportunity()
  const pending=room.event.id
  assert.equal(room.event.kind,'保障')
  assert.equal(room.event.draw,true)
  assert.deepEqual(room.event.options,[])
  assert.throws(()=>send('choose',{index:0}))
  assert.throws(()=>send('draw',{},guest))
  assert.throws(()=>send('protect',{cover:'坡道'}))
  assert.equal(drawHistory(room,owner).total,0)
  send('draw')
  const card=structuredClone(view(room,owner).event)
  const name=names.find(key=>protections[key].名称===card.title)
  assert(name)
  assert.notEqual(card.id,pending)
  assert.deepEqual(view(room,owner).event,card)
  assert.deepEqual(view(room,guest).event.options,[])
  assert.throws(()=>send('draw'))
  assert.throws(()=>send('choose',{index:0,eventId:pending}))
  assert.throws(()=>send('choose',{index:0},guest))
  assert.throws(()=>send('choose',{index:2}))
  assert.throws(()=>send('protect',{cover:'保险'}))
  assert.equal(owner.cash,balance)
  assert.deepEqual(owner.covers,empty)
  send('choose',{index:0})
  assert.equal(room.active,guest.seat)
  assert.equal(room.round,round+1)
  assert.throws(()=>send('choose',{index:0,eventId:card.id,round}))
  assert.equal(owner.cash,balance-protections[name].费用)
  assert.deepEqual(view(room,owner).players[0].covers,{...empty,[name]:true})
  assert.equal(view(room,guest).players[0].covers,undefined)
  assert.deepEqual(guest.covers,empty)
  const history=drawHistory(room,owner)
  assert.equal(history.total,1)
  assert.equal(history.items[0].title,card.title)
  assert.equal(history.items[0].change,-protections[name].费用)
  assert.equal(drawHistory(room,guest).total,0)
})

test('24 种保障全部可抽取，已经持有的不会再发，购买费用按牌库逐张计算',context=>{
  const {room,owner,guest,send,drawCover,opportunity}=game(context)
  assert.equal(names.length,24)
  assert.equal(new Set(Object.values(protections).map(cover=>cover.名称)).size,names.length)
  owner.cash=Object.values(protections).reduce((total,cover)=>total+cover.费用,0)
  const expected={...empty}
  for(let index=0;index<names.length;index++){
    const balance=owner.cash
    const name=drawCover()
    assert.equal(expected[name],false,'重复抽到 '+name)
    assert.equal(owner.cash,balance)
    assert.equal(room.event.options[0].error,'')
    send('choose',{index:0})
    expected[name]=true
    assert.deepEqual(owner.covers,expected)
    assert.equal(owner.cash,balance-protections[name].费用)
    assert.equal(room.active,guest.seat)
    tick(room,room.deadline)
    assert.equal(room.active,owner.seat)
  }
  assert.equal(owner.cash,0)
  assert.deepEqual(owner.covers,complete)
  assert.deepEqual(guest.covers,empty)
  opportunity()
  assert.equal(room.event.kind,'机会')
  assert.equal(owner.cash,0)
  assert.deepEqual(owner.covers,complete)
})

test('现金不足时购买不可用，强行提交不扣费也不发放，仍可选择放弃',context=>{
  const {room,owner,guest,send,drawCover}=game(context)
  Object.assign(owner.covers,complete,{保险:false})
  const balance=owner.cash=protections.保险.费用-1
  assert.equal(drawCover(),'保险')
  assert(room.event.options[0].error)
  assert.throws(()=>send('choose',{index:0}))
  assert.equal(room.active,owner.seat)
  assert.equal(owner.cash,balance)
  assert.equal(owner.covers.保险,false)
  send('choose',{index:1})
  assert.equal(room.active,guest.seat)
  assert.equal(owner.cash,balance)
  assert.deepEqual(owner.covers,{...complete,保险:false})
})

for(const action of ['翻牌前超时','翻牌后超时','主动放弃']) test('保障牌'+action+'不扣费、不发放，不能补买',context=>{
  const {room,owner,guest,opportunity,drawCover,send}=game(context)
  const {cash,energy,debt}=owner
  if(action==='翻牌前超时') opportunity()
  else drawCover()
  assert.equal(room.event.kind,'保障')
  const event={eventId:room.event.id,round:room.round}
  if(action==='主动放弃') send('choose',{index:1})
  else tick(room,room.deadline)
  assert.equal(room.active,guest.seat)
  assert.throws(()=>send('choose',{...event,index:0}))
  assert.deepEqual([owner.cash,owner.energy,owner.debt],[cash,energy,debt])
  assert.deepEqual(owner.covers,empty)
})

test('逆流入口不能事后补买，翻牌前也不能预先使用',context=>{
  const {owner,send,enter,reveal}=game(context)
  owner.covers.保险=true
  const balance=owner.cash
  enter()
  assert.throws(()=>send('protect',{cover:'坡道'}))
  assert.throws(()=>send('claim',{cover:'保险'}))
  reveal(illness)
  assert.throws(()=>send('protect',{cover:'坡道'}))
  assert.equal(owner.cash,balance)
  assert.deepEqual(owner.covers,{...empty,保险:true})
})

for(const layer of ['普通','平流']) test(layer+'层入口遇疾病，保险免一次损失并留在原入口',context=>{
  const {room,owner,guest,send,enter,reveal}=game(context)
  if(layer==='平流'){
    owner.holdings.push({kind:'金融',name:'稳定收入',worth:100000,income:owner.expense+1})
    send('rest')
    tick(room,room.deadline)
  }
  Object.assign(owner.covers,{保险:true,坡道:true})
  assert.equal(owner.flow,layer)
  const {cash,energy,debt}=owner
  const position=enter()
  const event=reveal(illness)
  assert.throws(()=>send('claim',{cover:'保险'},guest))
  assert.throws(()=>send('claim',{cover:'保险',eventId:event.eventId-1}))
  assert.throws(()=>send('claim',{cover:'坡道'}))
  assert.deepEqual(owner.covers,{...empty,保险:true,坡道:true})
  send('claim',{cover:'保险'})
  assert.equal(room.active,guest.seat)
  assert.equal(owner.flow,layer)
  assert.equal(owner.position,position)
  assert.equal(owner.cash,cash)
  assert.equal(owner.energy,energy)
  assert.equal(owner.debt,debt)
  assert.deepEqual(owner.covers,{...empty,坡道:true})
  const [record]=drawHistory(room,owner).items
  assert.equal(record.change,0)
  assert.equal(record.after,layer)
  assert(record.decision.includes(protections.保险.名称))
  assert.throws(()=>send('claim',{cover:'保险',...event}))
  tick(room,room.deadline)
  enter()
  reveal(illness)
  assert.throws(()=>send('claim',{cover:'保险'}))
})

for(const name of names) test(protections[name].名称+'有对应风险，主动使用只消耗所选保障',context=>{
  const applicable=cards.filter(card=>name==='保险'?card.类别==='疾病':card.保障===name)
  assert(applicable.length>0,name+' 缺少对应逆流牌')
  for(const card of applicable){
    const {room,owner,guest,send,enter,reveal}=game(context)
    if(card.需有子女) owner.children=1
    if(card.类别==='婚变') Object.assign(owner,{married:true,spouse:{cash:10000,salary:6000,living:3000}})
    Object.assign(owner.covers,complete)
    const {cash,debt,energy,salary,married}=owner
    const position=enter()
    reveal(card)
    assert.equal(room.active,owner.seat)
    assert.deepEqual(owner.covers,complete)
    send('claim',{cover:name})
    assert.equal(room.active,guest.seat)
    assert.deepEqual([owner.flow,owner.position],['普通',position])
    assert.deepEqual([owner.cash,owner.debt,owner.energy,owner.salary,owner.married],[cash,debt,energy,salary,married])
    const reusable=protections[name].可重复===true
    assert.deepEqual(owner.covers,{...complete,[name]:reusable})
    assert.equal(drawHistory(room,owner).items[0].change,0)
  }
})

test('安装坡道一次可覆盖两种改造事件，在逆流中仅免当前损失，重开后清空',context=>{
  const {room,owner,send,enter,reveal,drawCover}=game(context)
  const cost=protections.坡道.费用
  const balance=owner.cash-cost
  Object.assign(owner.covers,complete,{坡道:false})
  assert.equal(drawCover(),'坡道')
  send('choose',{index:0})
  assert.equal(owner.cash,balance)
  tick(room,room.deadline)
  const position=enter()
  reveal(cards.find(card=>card.标题==='扶手和坡道'))
  send('claim',{cover:'坡道'})
  assert.equal(owner.flow,'普通')
  assert.equal(owner.position,position)
  assert.equal(owner.cash,balance)
  tick(room,room.deadline)
  assert.throws(()=>send('protect',{cover:'坡道'}))
  enter()
  reveal(illness)
  assert.throws(()=>send('claim',{cover:'坡道'}))
  send('choose',{index:0})
  assert.equal(owner.flow,'逆流')
  tick(room,room.deadline)
  const {cash,energy}=owner
  owner.position=tracks.逆流.indexOf('逆流',1)-1
  send('roll')
  const inside=owner.position
  reveal(cards.find(card=>card.标题==='屋里的斜坡'))
  send('claim',{cover:'坡道'})
  assert.equal(owner.flow,'逆流')
  assert.equal(owner.position,inside)
  assert.equal(owner.cash,cash)
  assert.equal(owner.energy,energy)
  assert.equal(owner.covers.坡道,true)
  tick(room,room.endsAt)
  replay(room)
  assert.deepEqual(room.players[0].covers,empty)
})

for(const timeout of [false,true]) test((timeout?'超时':'自行选择')+'处理疾病后不得补用保险',context=>{
  const {room,owner,guest,send,enter,reveal}=game(context)
  owner.covers.保险=true
  enter()
  const event=reveal(illness)
  const {cash,energy}=owner
  if(timeout) tick(room,room.deadline)
  else send('choose',{index:0})
  assert.equal(room.active,guest.seat)
  assert.equal(owner.flow,'逆流')
  assert.equal(owner.cash,cash-illness.费用)
  assert.equal(owner.energy,energy-catalog.逆流.疾病.治疗.精力消耗)
  assert.throws(()=>send('claim',{cover:'保险',...event}))
  assert.equal(owner.covers.保险,true)
  assert.equal(owner.cash,cash-illness.费用)
})
