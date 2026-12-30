import test from 'node:test'
import assert from 'node:assert/strict'
import {tracks} from '../game.mjs'
import {board} from '../board.js'
import {locationTitle,table,travelTime} from '../table.js'
import {showLayerChange,stage} from '../stage.js'

function scene(fields={},active=0){
  const me={seat:0,flow:'普通',position:0,income:0,expense:7500,...fields}
  const other={seat:1,flow:'平流',position:tracks.平流.indexOf('梦想')}
  const room={phase:'playing',startedAt:100,active,tracks,players:[me,other]}
  return {room,me}
}

test('只计算被动月入，恰好持平还差一元',()=>{
  const {room,me}=scene({income:7500,mainIncome:10000,sideIncome:3000})
  const html=stage(room,me,'轮到你了')
  assert.match(html,/我 · 小圈/)
  assert.match(html,/升平流层还差 ¥1</)
  assert.equal(html.match(/id="turn-left"/g).length,1)
  me.flow='平流'
  me.income++
  const promoted=stage(room,me,'轮到你了')
  assert.match(promoted,/我 · 大圈/)
  assert.match(promoted,/已达标 · 超出 ¥1</)
})

test('平流层按已选梦想显示现金缺口，资金备齐后仍需抵达梦想格',()=>{
  const {room,me}=scene({flow:'平流',dream:1,cash:400000,income:7600})
  room.dreams=[{cost:150000},{cost:800000}]
  const halfway=stage(room,me,'轮到你了')
  assert.match(halfway,/圆梦还差 ¥400,000/)
  assert.match(halfway,/--progress:50%/)
  me.cash=800000
  assert.match(stage(room,me,'轮到你了'),/现金已备齐 · 前往梦想格/)
  me.flow='逆流'
  assert.doesNotMatch(stage(room,me,'轮到你了'),/梦想格|圆梦还差/)
})

test('逆流层以重启格为出口，达标时也不能直接跨层',()=>{
  const restart=tracks.逆流.indexOf('重启')
  const {room,me}=scene({flow:'逆流',income:9999,position:restart-2})
  const html=stage(room,me,'轮到你了')
  assert.match(html,/我 · 背面/)
  assert.match(html,/再走 2 格 · 重启出逆流/)
  assert.doesNotMatch(html,/已达标/)
  me.position=restart
  assert.match(stage(room,me,'轮到你了'),/完成重启 · 走出逆流/)
})

test('同桌行动时保留本人的盘面、目标和位置，回合名及合伙倒计时仍跟随行动者',()=>{
  const {room,me}=scene({},1)
  const label='&lt;同行者&gt; · 电脑 的回合'
  const html=stage(room,me,label,'<div class="dice-row"></div>')
  assert.match(html,/class="stage" data-layer="普通"/)
  assert.match(html,/class="stage-turn" data-layer="普通"/)
  assert.match(html,/我在 <strong>普通层<\/strong> · 1\/24 格/)
  assert.match(html,/&lt;同行者&gt; · 电脑<\/bdi> 的回合/)
  assert.match(html,/升平流层还差 ¥7,501/)
  assert.doesNotMatch(html,/class="dice-row"/)
  assert.doesNotMatch(html,/turn-left/)
  room.partnership={owner:1}
  assert.match(stage(room,me,label),/id="turn-left"/)
  assert.match(board(room,0),/我是1号，普通层第 1 格。当前行动者2号，平流层第 5 格/)
  assert.match(table(room,0),/1 号玩家 · 普通层 · 港湾初晓/)
  assert.match(table(room,1),/2 号玩家 · 平流层 · 云端钟楼/)
  assert.equal(locationTitle(room,0),'港湾初晓')
  assert.equal(locationTitle(room,1),'云端钟楼')
})

test('仅掷骰本人有走格动效，交接回合不移动任何人的圆盘',()=>{
  const previous=scene({},1).room
  const room=scene({},1).room
  room.players[1].position+=2
  room.dice=[2]
  room.event={kind:'结算日'}
  assert.equal(travelTime(room,previous,0),0)
  assert.ok(travelTime(room,previous,1)>0)
  const next={...room,active:0,round:2,event:null}
  assert.equal(travelTime(next,room,0),0)
  assert.equal(travelTime(next,room,1),0)
  assert.equal(table(next,0),table(previous,0))
})

test('交接时升层或进入逆流只在发生变化的玩家本机转场',()=>{
  const previous=scene().room
  for(const flow of ['平流','逆流']){
    const {room}=scene({flow},1)
    room.round=2
    assert.ok(travelTime(room,previous,0)>0)
    assert.equal(travelTime(room,previous,1),0)
    assert.equal(travelTime(room,room,0),0)
    assert.equal(travelTime(room,{...previous,startedAt:0},0),0)
  }
})

test('三层所有棋格均有场景，进出逆流和升降层保留转场',()=>{
  const {room,me}=scene()
  for(const [flow,route] of Object.entries(tracks)){
    me.flow=flow
    for(const position of route.keys()){
      me.position=position
      assert.ok(locationTitle(room))
    }
    for(const other of Object.keys(tracks)){
      const previous=scene({flow:other}).room
      assert.equal(travelTime(room,previous)>0,flow!==other)
    }
  }
})

test('入层提示仅对本人显示，刷新和切换新局不会误报',context=>{
  let finish
  context.mock.method(globalThis,'setTimeout',callback=>{finish=callback})
  const place={textContent:'我 · 大圈'}
  const heading={style:{},querySelector:()=>place,classList:{add(){},remove(){}}}
  globalThis.document={querySelector:()=>heading}
  try{
    const {room}=scene({flow:'平流'})
    const previous=scene().room
    showLayerChange(room,null,0)
    assert.equal(finish,undefined)
    showLayerChange(room,previous,1)
    assert.equal(finish,undefined)
    showLayerChange(room,previous,0)
    assert.equal(place.textContent,'我 · 升入平流层')
    finish()
    assert.equal(place.textContent,'我 · 大圈')
    room.startedAt++
    showLayerChange(room,previous,0)
    assert.equal(place.textContent,'我 · 大圈')
  }finally{
    delete globalThis.document
  }
})
