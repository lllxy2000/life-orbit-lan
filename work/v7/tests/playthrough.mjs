import {start,player,act,tick,view} from '../game.mjs'
import assert from 'node:assert/strict'
const decks=new Set(['副业','金融','房产','企业','觉察','行情','逆流','结婚','股票','保障'])
const tested=new Set()
function declineOffers(room,now){
 const {event,round}=room
 for(const person of room.players){
  if(!view(room,person).participation) continue
  act(room,person,{type:'participate',action:'pass',round,eventId:event.id},now)
 }
}
function drawOnce(room,person,card,now){
 const request={type:'draw',round:room.round,eventId:card.id}
 const observer=room.players.find(item=>item!==person)
 const balance=[person.cash,person.energy,person.income,person.holdings.length]
 assert(card.kind==='投资'||decks.has(card.kind))
 assert.equal(card.options.length,0)
 assert(!card.drawn&&!card.joint)
 const verify=card.kind==='投资'||!tested.has(card.kind)
 if(verify){
  const pending=view(room,observer).event
  assert(pending.draw&&!pending.drawn&&!pending.joint)
  assert.equal(pending.options.length,0)
  assert.throws(()=>act(room,person,{...request,type:'choose',index:0},now),/选项|抽牌/)
 }
 act(room,person,request,now)
 const revealed=room.event
 assert(revealed.drawn&&!revealed.draw&&revealed.options.length)
 if(card.kind==='投资') assert(['股票','金融'].includes(revealed.kind))
 else assert.equal(revealed.kind,card.kind)
 assert.notEqual(revealed.id,card.id)
 assert.equal(room.active,person.seat)
 assert.equal(room.round,request.round)
 assert.deepEqual([person.cash,person.energy,person.income,person.holdings.length],balance)
 if(verify){
  const visible=view(room,observer).event
  assert(visible.drawn&&!visible.draw&&!visible.joint)
  assert.equal(visible.options.length,0)
  const copy=structuredClone(revealed)
  assert.throws(()=>act(room,person,request,now),/事件已变更/)
  assert.throws(()=>act(room,person,{...request,eventId:revealed.id},now),/待抽|已抽/)
  assert.deepEqual(room.event,copy)
  tested.add(revealed.kind)
 }
}
for(const size of [2,4,6]){
 for(const seconds of [5,10]){
  const tries=25, totals={wins:0,free:0,crash:0,turns:0}
  for(let trial=0;trial<tries;trial++){
   const room={phase:'waiting',players:Array.from({length:size},(_,i)=>player('模拟'+i,i)),duration:90,target:size}
   let now=1000
   start(room,now)
   while(room.phase==='playing'){
    const person=room.players.find(p=>p.seat===room.active)
    const card=room.event
    now+=1000*(card?.draw?1:card?seconds:2)
    if(now>=room.endsAt){tick(room,now);break}
    if(card?.draw){
      drawOnce(room,person,card,now)
      continue
    }
    if(card) assert.equal(!!card.drawn,decks.has(card.kind)&&!(card.kind==='结婚'&&person.married))
    const data={type:card?'choose':'roll',round:room.round,wings:person.wings>0,phrase:card?.phrase,eventId:card?.id}
    if(card){
      let choices=card.options.flatMap((item,index)=>item.error?[]:[index])
      data.index=choices[0]
      if(card.kind==='机会'){
       const ranking=person.cash>53000&&person.skill>=3&&person.social>=3&&person.energy>3?[3,2,0,1]:person.energy>1?[0,2,1]:[1]
       data.index=ranking.find(value=>choices.includes(value))??choices.at(-1)
      }
      if(['结婚','生子'].includes(card.kind)||(['副业','金融','房产','企业'].includes(card.kind)&&person.free)) data.index=choices.at(-1)
      assert(choices.includes(data.index))
    }
    act(room,person,data,now)
    if(card&&['行情','股票','企业','副业'].includes(card.kind)) declineOffers(room,now)
    assert(person.monthly===person.totalIncome-person.expense)
    assert(person.free===(person.income>person.expense))
   }
   totals.wins+=room.winners.length
   totals.free+=room.players.filter(person=>person.free).length
   totals.crash+=room.players.filter(person=>person.eliminated).length
   totals.turns+=room.round
  }
  console.log(size,seconds,tries*size,totals)
 }
}
const fees={副业:100,投资:100,房产:500,企业:500}
const coverage={phase:'waiting',players:[player('甲',0),player('乙',1)],target:2,duration:90}
start(coverage,1000)
for(let now=2000;now<500000&&tested.size<decks.size;now+=1000){
 const person=coverage.players[coverage.active]
 const {event,round}=coverage
 if(!event) act(coverage,person,{type:'roll',round},now)
 else if(event.draw) drawOnce(coverage,person,event,now)
 else{
  const desired=event.kind==='机会'?event.options.findIndex(({name,error})=>!error&&fees[name]&&(name==='投资'?!tested.has('金融')||!tested.has('股票'):!tested.has(name))):-1
  const index=desired>=0?desired:event.options.findLastIndex(option=>!option.error)
  const previous=person.cash
  act(coverage,person,{type:'choose',index,round,eventId:event.id,phrase:event.phrase},now)
  declineOffers(coverage,now)
  if(desired>=0){
   assert.equal(coverage.event.kind,event.options[index].name)
   assert(coverage.event.draw)
   assert.equal(previous-person.cash,fees[coverage.event.kind])
  }
 }
}
assert.deepEqual(tested,decks)
console.log('七类待抽牌均完成手动翻牌、重复请求拦截与旁观视图验证')
