import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog,format} from '../cards/loader.mjs'
import {guidance,lines,reminder,turnReaction} from '../coach.mjs'
import {toEnglish} from '../english.js'
import {careers,dreams} from '../game.mjs'

const placeholder=/\{[^{}]+\}/gu
function checkEnglish(source,names=[]){
  const result=toEnglish(source,names)
  assert.equal(typeof result,'string')
  assert.deepEqual((result.match(placeholder)||[]).sort(),(source.match(placeholder)||[]).sort(),source)
  let text=result.replace(placeholder,'')
  for(const name of names) text=text.replaceAll(name,'')
  assert.match(text,/[a-z]/i,source)
  assert.doesNotMatch(text,/\p{Script=Han}|[，。！？、《》]/u,source+' → '+result)
  return result
}

test('18 组默认牌库的每个字符串都有英文，保留模板变量、股票代码、中文数据与数值',()=>{
  assert.equal(Object.keys(catalog).length,18)
  function visit(value){
    if(typeof value==='string'){
      const english=checkEnglish(value)
      if(!/\p{Script=Han}/u.test(value)) assert.equal(english,value)
    }else if(value&&typeof value==='object'){
      Object.values(value).forEach(visit)
    }else{
      assert.equal(toEnglish(value),value)
    }
  }
  for(const [deck,cards] of Object.entries(catalog)){
    const source=new URL('../cards/'+deck+'.json',import.meta.url)
    const original=JSON.parse(readFileSync(source,'utf8'))
    visit(cards)
    assert.deepEqual(cards,original,deck)
  }
})

test('职业和梦想在英文列表中能分别辨认，分类、详情和愿景均可阅读',()=>{
  for(const group of [careers,dreams]){
    const names=new Set()
    for(const item of group){
      const name=checkEnglish(item.name).trim().toLowerCase()
      assert(!names.has(name),name)
      names.add(name)
      checkEnglish(item.category)
      checkEnglish(item.desc)
      if(item.vision) checkEnglish(item.vision)
    }
  }
  assert.equal(toEnglish('产品经理'),'Product Manager')
  assert.match(toEnglish('环球旅行'),/world/i)
})

test('项目、结算和捐赠故事拼接后保留金额、百分比与抽到的牌名',()=>{
  const project=catalog.房产[0]
  const story=checkEnglish(project.故事+'总价 130,000 元，首付 26,000 元。 本项目月入 1,200 元 × 105% → 1,260 元（+5%）。')
  assert(story.includes(toEnglish(project.故事)))
  for(const amount of ['130,000','26,000','1,200','105%','1,260','+5%']) assert(story.includes(amount))
  const result=checkEnglish(format(catalog.机会.投资.结果,{标题:project.标题}))
  assert(result.includes(toEnglish(project.标题)))
  const payday=format(catalog.结算日.故事,{落点:'机会',月数:2,月现金流:'-1,350'})
  const settled=checkEnglish(payday+catalog.结算日.牌[0].故事)
  assert.match(settled,/Opportunity.*2.*[-−]¥?1,350/)
  assert.match(checkEnglish(format(catalog.慈善.故事,{比例:10})),/10%.*Silver Wing/i)
})

test('主持人静态台词和报时涵盖全部座位与每个五年节点',()=>{
  Object.values(lines).forEach(line=>checkEnglish(line))
  assert.match(toEnglish(lines.welcome),/Nova/)
  for(let age=25;age<=60;age+=5) assert(toEnglish(lines['age'+age]).includes(String(age)))
  for(let seat=0;seat<6;seat++) assert(toEnglish(lines['turn'+seat]).includes(String(seat+1)))
})

test('混合语言同桌保留昵称，区分地图编号、步数和主持人交接',()=>{
  assert.equal(toEnglish('普通层 · 1 格 · 起点'),'Standard · Space 1 · Start')
  assert.equal(toEnglish('1 格'),'1 space')
  assert.equal(toEnglish('Alex这回合歇一歇，精力回到了6点。'),'Alex rested this turn and now has 6 energy.')
  assert.equal(toEnglish('Alex掷出2点，精力恢复到了5点。'),'Alex rolled 2 and now has 5 energy.')
  assert.equal(toEnglish('Alex，现在精力是1点。想怎么补给？'),'Alex, you have 1 energy. How would you like to recharge?')
  assert.equal(toEnglish('等待 ')+'小岚'+toEnglish(' 掷骰'),'Waiting for 小岚 to roll')
  assert.equal(toEnglish('小岚 掷出 6，落在「结婚」',['小岚']),'小岚 rolled 6 and landed on Marriage')
  const handoff=toEnglish('恭喜小岚登记结婚！从今天起，两个人一起管这本家庭账。请Alex掷骰，精力偏低，留意补给。',['小岚'])
  assert.match(handoff,/Congratulations, 小岚!.*Alex, roll the dice\. Your energy is low/)
  assert.match(toEnglish('来自本人和伴侣的工资。'),/^ includes /)
  assert.match(toEnglish('，就能实现「环球旅行」。'),/^ in cash to achieve “Travel the world”/)
})

test('主持人动态提问和倒计时保留中文昵称，并翻译其余内容',()=>{
  const name='小岚'
  const actor={seat:0,name,energy:4,monthly:2500,flow:'普通'}
  const room={phase:'playing',age:20,round:2,active:0,players:[actor,{...actor,name:'Alex',seat:1}]}
  const reflection=catalog.觉察[0]
  const events=[
    {kind:'结婚',draw:true},
    {kind:'结婚',candidate:{},options:[{name:'登记结婚'},{name:'暂不参加'}]},
    {kind:'生子',options:[{name:'收养一个孩子'}]},
    {kind:'机会',title:catalog.机会.牌[0].标题,options:[{name:'副业'},{name:'投资'}]},
    {kind:'保障',title:'医疗保险'},
    {kind:'结算日',story:'路过结算日，只结算不补精力。'},
    {kind:'结算日',options:[{name:'结算并掷骰补精力'}]},
    {kind:'股票',title:catalog.行情.股票[0].名称},
    {kind:'觉察',title:reflection.标题,options:reflection.选项.map(item=>({name:item.名称}))},
    {kind:'逆流',title:catalog.逆流.牌[0].标题},
    {kind:'企业',title:catalog.企业[0].标题},
    {kind:'梦想'}
  ]
  for(const event of [undefined,...events]){
    const state={...room,event}
    for(const prompt of [guidance(state,0),reminder(state,0)]){
      checkEnglish(prompt.topic)
      assert(checkEnglish(prompt.text,[name]).includes(name))
    }
    checkEnglish(guidance(state,1).text,[name])
  }
  const previous={seat:0,round:2,kind:'结婚',title:catalog.结婚.牌[0].标题}
  const response=turnReaction(previous,{...actor,history:[{...previous,moment:'marriage',decision:'登记结婚'}]})
  const handoff=guidance({...room,handoff:response,active:1},1)
  assert.match(checkEnglish(handoff.text,[name]),/小岚.*Alex/)
})
