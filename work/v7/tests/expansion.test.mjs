import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {catalog} from '../cards/loader.mjs'
import {act,player,profile,start,tracks,view} from '../game.mjs'

const seats=6,visits=20,minimum=seats*visits,stepMs=1000
const direct=['慈善','结婚','生子','起点','精力补给','重启','结算日','机会']
const groups=[...direct,'副业','金融','房产','企业','行情','觉察','逆流','梦想','职业']
const random=crypto.randomInt
mock.method(crypto,'randomInt',(...args)=>args[0]===1&&args[1]===7?1:args.length===1&&args[0]===100?99:random(...args))
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

test('默认的十七组牌各至少够六人每人二十次，标题、故事及名称不重复',()=>{
  const seen={标题:new Set(),故事:new Set()}
  for(const kind of groups){
    const data=catalog[kind]
    const cards=Array.isArray(data)?data:data.目标??data.牌
    assert.ok(cards?.length>=minimum,kind+'.json 的牌数不足')
    const fields=['职业','梦想'].includes(kind)?{名称:new Set()}:seen
    for(const card of cards) for(const [key,values] of Object.entries(fields)){
      const value=card[key]?.trim()
      assert.ok(value,kind+'.json 缺少'+key)
      assert.ok(!values.has(value),kind+'.json 的'+key+'重复，'+value)
      values.add(value)
    }
  }
})

function table(){
  let now=10000
  const players=Array.from({length:seats},(_,seat)=>profile(player('玩家'+seat,seat),2,0,'女'))
  const room={phase:'waiting',duration:90,players,target:seats}
  start(room,now)
  function send(type,data={}){
    now+=stepMs
    assert.ok(now<room.deadline)
    act(room,players[room.active],{type,round:room.round,eventId:room.event?.id,...data},now)
  }
  function visit(kind){
    const person=players[room.active]
    person.flow=kind==='重启'?'逆流':'普通'
    const route=tracks[person.flow],index=route.indexOf(kind)
    assert.notEqual(index,-1)
    person.position=(index+route.length-1)%route.length
    send('roll')
    if(kind==='结婚'&&!person.married) send('draw')
    const {event}=view(room,person)
    assert.equal(event.kind,kind)
    assert.ok(!event.draw&&event.options.length)
    const card=catalog[kind].牌.find(entry=>event.title.includes(entry.标题))
    assert.ok(card,'找不到对应的'+kind+'牌，'+event.title)
    const observer=players[(person.seat+1)%seats]
    assert.equal(view(room,observer).event.title,event.title)
    assert.equal(view(room,observer).event.options.length,0)
    return {person,event,card}
  }
  const choose=index=>send('choose',{index})
  return {room,visit,choose}
}

for(const kind of direct) test(kind+'由六人共用一副牌，一轮抽完不重复，跨轮不连抽同一张',()=>{
  const {room,visit,choose}=table()
  const seen=new Set()
  const count=catalog[kind].牌.length
  let last
  for(let turn=0;turn<count;turn++){
    const {person,event,card}=visit(kind)
    assert.equal(person.seat,turn%seats)
    assert.ok(!seen.has(card.标题),'本轮重复，'+card.标题)
    seen.add(card.标题)
    last=card.标题
    const index=['起点','精力补给','重启','结算日'].includes(kind)?0:event.options.length-1
    assert.ok(!event.options[index].error)
    if(kind==='结算日'){
      assert(!Object.hasOwn(event,'phrase'))
      const activityAllowed=card.行动&&!(card.变化.精力>0)
      assert.equal(event.options.length,activityAllowed?3:2)
      assert.match(event.options.at(-1).name,/掷骰补精力/)
      assert.match(event.options.at(-1).desc,/月总收入 10%/)
      assert.equal(event.options[0].name,catalog.结算日.名称)
      if(activityAllowed){
        const activity=event.options[1]
        assert.ok(activity.name.includes(card.行动))
        assert.match(activity.desc,/净收支/)
        for(const [attribute,amount] of Object.entries(card.变化)){
          if(attribute==='现金') assert.ok(activity.desc.includes('另付 '+(-amount)+' 元'))
          else assert.ok(activity.desc.includes(attribute+' '))
        }
      }
    }
    const before=person.cash,monthly=person.monthly
    choose(index)
    if(kind==='结算日') assert.equal(person.cash,before+monthly+card.额外收支)
    assert.equal(room.event,null)
    if(turn+1===minimum) for(const owner of room.players) assert.equal(owner.history.length,visits)
  }
  assert.equal(seen.size,count)
  assert.notEqual(visit(kind).card.标题,last)
})

test('慈善可用个人精力参与，按牌面增加人脉、能力和快乐，不扣款也不获银翅膀',()=>{
  const {room,visit,choose}=table()
  const {person,event,card}=visit('慈善')
  assert.equal(event.options.length,3)
  assert.ok(event.options[1].name.includes(card.行动))
  assert.ok(!event.options[1].error)
  const {cash,wings,energy,social,skill,joy}=person
  const others=room.players.slice(1).map(owner=>owner.energy)
  choose(1)
  assert.equal(person.cash,cash)
  assert.equal(person.wings,wings)
  assert.equal(person.energy,energy-card.精力消耗)
  assert.equal(person.social,Math.min(10,social+card.人脉增加))
  assert.equal(person.skill,Math.min(10,skill+card.能力增加))
  assert.equal(person.joy,Math.min(10,joy+card.快乐增加))
  assert.deepEqual(room.players.slice(1).map(owner=>owner.energy),others)
})

test('慈善行动精力不足时禁用，强行提交无效，仍可跳过',()=>{
  const {room,visit,choose}=table()
  room.players[0].energy=0
  const {person,event}=visit('慈善')
  const before=structuredClone(person)
  assert.match(event.options[1].error,/精力/)
  assert.throws(()=>choose(1),/精力/)
  assert.deepEqual(person,before)
  assert.equal(room.active,0)
  choose(2)
  assert.equal(person.energy,before.energy)
  assert.equal(person.cash,before.cash)
  assert.equal(person.wings,before.wings)
  assert.equal(room.active,1)
})
