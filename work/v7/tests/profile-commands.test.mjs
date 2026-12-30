import test from 'node:test'
import assert from 'node:assert/strict'
import {cast,tones,haircuts} from '../cast.js'
import {careers,dreams} from '../game.mjs'
import {parseProfile} from '../profile-commands.mjs'

const context={cast,tones,haircuts,careers,dreams,career:1,dream:2,gender:'男',look:{actor:4,skin:4,hair:2}}
const parse=(text,extra={})=>parseProfile(text,{...context,...extra})
const manager=careers.findIndex(item=>item.name==='产品经理')

test('同一句修改角色、发长、工作和梦想，标点、空格和语序均可变',()=>{
  const expected={changes:{gender:'女',look:{actor:0,hair:2,skin:1},career:manager,dream:0}}
  assert.deepEqual(parse('选林晚，长发，职业产品经理，梦想环岛远航。'),expected)
  assert.deepEqual(parse('小星，帮我选长发角色林晚工作是产品经理梦想环岛远航'),expected)
  assert.deepEqual(parse('梦想选环岛远航。我要做产品经理，选林 晚，然后选长发'),expected)
  assert.deepEqual(parse('选女角色，职业产品经理'),{changes:{gender:'女',look:{actor:1,hair:0,skin:2},career:manager}})
  assert.deepEqual(parse('选第二个男生，短发，小麦色'),{changes:{gender:'男',look:{actor:4,hair:0,skin:3}}})
  assert.deepEqual(context.look,{actor:4,hair:2,skin:4})
})

test('同一位主角只改所说外观，男女均可设置所有发长肤色',()=>{
  for(const text of ['选林晚','女生第一位','角色一号','第一位女主角']){
    assert.deepEqual(parse(text).changes,{gender:'女',look:{actor:0,hair:1,skin:1}})
  }
  for(const [index,[name,title,hair,skin,,actor]] of cast.entries()){
    const extra={look:{actor:actor===4?0:4,skin:5,hair:1}}
    const expected={gender:title[0],look:{actor,hair,skin}}
    for(const text of [name,'第'+(index+1)+'位','第'+(index%6+1)+'个'+title]){
      assert.deepEqual(parse(text,extra).changes,expected)
    }
    for(const [tone,[label]] of tones.entries()) for(const [cut,style] of haircuts.entries()){
      assert.deepEqual(parse(name+'，'+label+'色，'+style).changes.look,{actor,skin:tone,hair:cut})
    }
  }
  assert.deepEqual(parse('发型换成短头发').changes.look,{actor:4,skin:4,hair:0})
  assert.deepEqual(parse('皮肤换成深棕色').changes.look,{actor:4,skin:5,hair:2})
  assert.equal(parse('上一位',{look:{actor:0,skin:0,hair:0}}).changes.look.actor,11)
  assert.equal(parse('下一位主角',{look:{actor:11,skin:0,hair:0}}).changes.look.actor,0)
})

test('职业、梦想按实际牌库名称、关键字、中文或阿拉伯序号选择，不改其他资料',()=>{
  for(const [field,key,items] of [['职业','career',careers],['梦想','dream',dreams]]){
    for(const [index,{name}] of items.entries()){
      const expected={changes:{[key]:index}}
      assert.deepEqual(parse(name),expected)
      assert.deepEqual(parse(field+name),expected)
      assert.deepEqual(parse(field+'第'+(index+1)+'项'),expected)
    }
  }
  assert.deepEqual(parse('我想做产品经理'),{changes:{career:manager}})
  assert.deepEqual(parse('工作第一百一十七个'),{changes:{career:116}})
  assert.deepEqual(parse('梦想第一百二十项'),{changes:{dream:119}})
  assert.deepEqual(parse('第１２份工作'),{changes:{career:11}})
  assert.deepEqual(parse('梦想看极光'),{changes:{dream:4}})
  assert.deepEqual(parse('职业星际厨师',{careers:[{name:'星际厨师'}]}),{changes:{career:0}})
  assert.deepEqual(parse('职业随机，重抽梦想'),{changes:{career:-1,dream:-1}})
  assert.deepEqual(parse('再抽一个工作'),{changes:{career:-1}})
})

test('多个候选不代选，保留同句其他修改，不能静默应用半条指令',()=>{
  const result=parse('选林晚，工作设计师，梦想第二个')
  assert.deepEqual(result.changes,{})
  assert.equal(result.alternatives.length,careers.filter(item=>item.name.includes('设计师')).length)
  for(const {label,changes} of result.alternatives){
    assert.match(label,/设计师/)
    assert.equal(careers[changes.career].name,label)
    assert.deepEqual(changes.look,{actor:0,hair:1,skin:1})
    assert.equal(changes.dream,1)
  }
  for(const text of ['','？','选第十三位','男生第七位','肤色第七项','梦想第零项','职业一百二十一号',
    '女生，江屿','职业产品经理，职业建筑师','取消选角，林晚','选林晚，职业','不要选林晚','给三号玩家选林晚',
    '林晚和陌生人','选林晚，职业太空旅行家','选林晚，立即开启游戏','隐藏摄像头','我要开麦','开启游戏','重抽']){
    const result=parse(text)
    assert(result.error,text)
    assert.deepEqual(result.changes,{})
    assert(!result.action&&!result.alternatives)
  }
})

test('选角面板动作与游戏操作分离',()=>{
  assert.deepEqual(parse('打开选角'),{changes:{},action:'open'})
  assert.deepEqual(parse('确认选择'),{changes:{},action:'confirm'})
  assert.deepEqual(parse('返回'),{changes:{},action:'cancel'})
  assert.deepEqual(parse('选林晚，选定主角'),{changes:{gender:'女',look:{actor:0,skin:1,hair:1}},action:'confirm'})
})
