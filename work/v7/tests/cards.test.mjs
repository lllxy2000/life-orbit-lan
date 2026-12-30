import test,{after,mock} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
import {copyFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {catalog} from '../cards/loader.mjs'
import {careers,dreams,player,profile,replay,start,view} from '../game.mjs'

mock.method(crypto,'randomInt',(...args)=>args.length===1?(args[0]===100?99:0):args[0])
syncBuiltinESMExports()
after(()=>{mock.restoreAll();syncBuiltinESMExports()})

function fixture(context,edit){
  const folder=mkdtempSync(join(tmpdir(),'orbit-cards-'))
  context.after(()=>rmSync(folder,{recursive:true,force:true}))
  const game=join(folder,'演示.app','Contents','Resources','game')
  const external=join(folder,'牌库')
  mkdirSync(join(game,'cards'),{recursive:true})
  for(const file of ['game.mjs','cards.mjs','economy.mjs','cards/loader.mjs'])
    copyFileSync(new URL('../'+file,import.meta.url),join(game,file))
  for(const name of Object.keys(catalog))
    copyFileSync(new URL('../cards/'+name+'.json',import.meta.url),join(game,'cards',name+'.json'))
  if(edit){
    const cards=structuredClone(catalog)
    edit(cards)
    mkdirSync(external)
    for(const [name,value] of Object.entries(cards))
      writeFileSync(join(external,name+'.json'),typeof value==='string'?value:JSON.stringify(value))
  }
  return import(pathToFileURL(join(game,'game.mjs')).href)
}

function table(game){
  const item=game.profile(game.player('甲',0),0,0,'女')
  const other=game.player('乙',1)
  const room={phase:'waiting',players:[item,other]}
  game.start(room,100)
  function send(type,index=0){
    game.act(room,item,{type,index,round:room.round,eventId:room.event?.id},room.deadline-1)
    return room.event
  }
  function land(position){
    if(room.active===1) game.tick(room,room.deadline)
    item.position=position-1
    return send('roll')
  }
  return {room,item,other,land,send}
}

test('职业行业和梦想主题沿用全局序号，起始现金低于最低梦想费用',()=>{
  assert.equal(careers.length,120)
  assert.equal(dreams.length,144)
  assert.equal(new Set(careers.map(job=>job.category)).size,12)
  assert.equal(new Set(dreams.map(goal=>goal.category)).size,11)
  for(const [index,job] of careers.entries()){
    const data=catalog.职业[index]
    assert.deepEqual([job.name,job.category,job.salary],[data.名称,data.分类,data.月薪])
  }
  const startingCash=Math.max(...catalog.职业.map(job=>job.现金))
  for(const [index,goal] of dreams.entries()){
    const data=catalog.梦想.目标[index]
    assert.deepEqual([goal.name,goal.category,goal.cost],[data.名称,data.分类,data.费用])
    assert(goal.cost>startingCash)
    if(index>=120) assert(goal.vision.length>0)
  }
  assert.equal(careers[116].name,'产品经理')
  assert.equal(dreams[119].name,'给听障孩子办夏令营')
})

test('无外置目录时使用包内文件，外置目录缺少文件时不混用',async context=>{
  const game=await fixture(context)
  assert.deepEqual(game.careers.map(job=>job.name),catalog.职业.map(job=>job.名称))
  await assert.rejects(fixture(context,data=>{delete data.结婚}),/结婚.json.*无法读取/)
})

test('错误定位到具体文件、条目和字段',async context=>{
  const invalid=[
    [data=>{data.企业='['},/企业.json.*JSON 格式错误/],
    [data=>{data.金融=[]},/金融.json.*至少|金融.json.*应有/],
    [data=>{data.副业[0].精力消耗=-1},/副业.json 第 1 项.精力消耗/],
    [data=>{data.房产[0].贷款比例=100},/房产.json 第 1 项.贷款比例/],
    [data=>{data.职业[0].名称='甲'.repeat(17)},/职业.json 第 1 项.名称/],
    [data=>{data.职业[0].分类='   '},/职业.json 第 1 项.分类/],
    [data=>{data.梦想.目标[0].分类='<标签>'},/梦想.json.目标 第 1 项.分类/],
    [data=>{data.梦想.目标[0].愿景='甲'.repeat(81)},/梦想.json.目标 第 1 项.愿景/],
    [data=>{data.梦想.目标.splice(3)},/梦想.json.目标/],
    [data=>{data.觉察[0].选项[0].变化.未知属性=1},/觉察.json 第 1 项.选项 第 1 项.变化.未知属性/],
    [data=>{data.生子.精力消耗='1'},/生子.json.精力消耗/],
    [data=>{data.结婚.伴侣.现金={最低:1,最高:10,间隔:2}},/结婚.json.伴侣.现金/],
    [data=>{data.慈善.牌[0].精力消耗=0},/慈善.json.牌 第 1 项.精力消耗/],
    [data=>{data.结算日.牌[0].变化={现金:-10}},/结算日.json.牌 第 1 项.*行动/],
    [data=>{data.机会.牌[0].月入修正百分比=-120},/机会.json.牌/],
    [data=>{data.机会.保障概率百分比=101},/机会.json.保障概率百分比/],
    [data=>{data.逆流.牌[0].保障='不存在'},/逆流.json.牌.*保障/],
    [data=>{data.逆流.保障.保险.可重复='是'},/逆流.json.保障.保险.可重复/],
    [data=>{data.生子.牌[0].变化={现金:100}},/生子.json.牌/],
    [data=>{data.慈善.故事='{金额}'},/慈善.json.故事/],
    [data=>{data.逆流.牌.forEach(card=>{card.需有子女=true})},/逆流.json.牌.*至少/]
  ]
  for(const [edit,message] of invalid) await assert.rejects(fixture(context,edit),message)
})

test('外置职业、梦想、考察费、项目、觉察参与实际结算，旧牌库口令不再生效',async context=>{
  const game=await fixture(context,data=>{
    data.职业=[{名称:'新职业',月薪:6000,月支出:3000,现金:5000,负债:0,精力:9,能力:4,人脉:3}]
    data.梦想.目标[0]={名称:'新梦想',费用:999}
    data.机会.考察费.副业=0
    data.机会.月入浮动百分比=0
    data.机会.牌[0].月入修正百分比=0
    data.副业=[{标题:'新副业',故事:'新故事',总价:222,基础月入:35,精力消耗:2,能力要求:4,人脉要求:3}]
    data.觉察=[{标题:'新觉察',故事:'两个选择',选项:[
      {名称:'甲',变化:{月薪:200,月支出:-15,精力:2,人脉:-1,能力:1,现金:3}},{名称:'乙',变化:{快乐:1}}]}]
    data.结算日.口令='核对新收支'
  })
  const {item,land,send}=table(game)
  assert.equal(game.careers[0].name,'新职业')
  assert.equal(game.dreams[0].name,'新梦想')
  assert.equal(game.careers[0].category,'其他')
  assert.equal(game.dreams[0].category,'其他')
  assert.equal(game.dreams[0].cost,999)
  assert.match(land(1).options[0].desc,/考察费 0 元/)
  assert.equal(send('choose').draw,true)
  const card=send('draw')
  assert.equal(card.title,'新副业')
  assert.deepEqual(card.joint,{cost:222,income:35,energy:2,requireSkill:4,requireSocial:3})
  send('choose')
  assert.deepEqual([item.cash,item.energy,item.sideIncome,item.income],[4778,7,35,0])
  land(2)
  assert.equal(send('draw').options[0].name,'甲')
  send('choose')
  assert.deepEqual([item.salary,item.living,item.energy,item.social,item.skill,item.cash],[6200,2985,9,2,5,4781])
  assert(!Object.hasOwn(land(4),'phrase'))
  send('choose')
  assert.equal(item.cash,4781+6200-2985+35)
})

test('回到起点和精力补给可以分别改牌',async context=>{
  const game=await fixture(context,data=>{
    data.起点.标题='回来歇一歇'
    data.起点.休息.精力恢复=1
    data.精力补给.标题='给自己一天假'
    data.精力补给.休息.精力恢复=4
    data.职业[0].精力=2
  })
  const {item,land,send}=table(game)
  assert.equal(land(game.tracks.普通.length).title,'回来歇一歇 · '+catalog.起点.牌[0].标题)
  send('choose')
  assert.equal(item.energy,3)
  assert.equal(land(8).title,'给自己一天假 · '+catalog.精力补给.牌[0].标题)
  send('choose')
  assert.equal(item.energy,7)
})

test('改名后结婚、生育、离婚、收养仍只在确认时生成自己的回忆',async context=>{
  const game=await fixture(context,data=>{
    data.结婚.登记='一起生活'
    data.结婚.伴侣.现金={最低:100,最高:100,间隔:1}
    data.结婚.过场台词='一起回家'
    data.生子={标题:'新成员',故事:'新故事',生育:'迎接',收养:'抱回家',生育台词:'早安',收养台词:'到家啦',每个孩子月支出:501,精力消耗:1,快乐增加:1}
    data.逆流.牌=[{标题:'新抉择',故事:'要怎样生活',类别:'婚变'},{标题:'修车',故事:'车坏了',类别:'意外',费用:100}]
    data.逆流.婚变.离婚.名称='分别'
    data.逆流.婚变.离婚.有子女台词='明天来接'
    data.职业[0].精力=8
  })
  const {room,item,other,land,send}=table(game)
  const cash=item.cash
  assert.equal(land(6).draw,true)
  const marriage=send('draw')
  send('choose',marriage.options.findIndex(choice=>choice.name==='暂不参加'))
  assert.equal(item.history.at(-1).moment,undefined)
  assert.equal(land(6).draw,true)
  assert.equal(send('draw').options[0].name,'一起生活')
  send('choose')
  assert.equal(item.cash,cash+100)
  assert.equal(item.history.at(-1).moment,'marriage')
  assert.equal(item.history.at(-1).line,'一起回家')
  land(6)
  send('choose')
  assert.equal(item.history.at(-1).moment,undefined)
  assert.equal(land(13).options[0].name,'迎接')
  send('choose')
  assert.equal(item.childExpense,501)
  assert.equal(item.history.at(-1).moment,'birth')
  assert.equal(item.history.at(-1).line,'早安')
  land(10)
  assert.equal(send('draw').options[1].name,'分别')
  send('choose',1)
  assert.equal(item.history.at(-1).moment,'divorce')
  assert.equal(item.history.at(-1).line,'明天来接')
  assert.equal(item.cash,cash)
  assert.equal(item.childExpense,501)
  assert.equal(item.married,false)
  land(7)
  send('choose')
  assert.equal(land(13).options[0].name,'抱回家')
  send('choose')
  assert.equal(item.childExpense,1002)
  assert.equal(game.view(room,item).players[0].history.at(-1).moment,'adoption')
  assert.equal(game.view(room,item).players[0].history.at(-1).line,'到家啦')
  assert.equal(game.view(room,other).players[0].history,undefined)
})

test('行情的首选项被改为负担不起的支出时，超时不强制消费',async context=>{
  const game=await fixture(context,data=>{
    data.职业[0].现金=1
    data.行情.观望.变化={现金:-2}
  })
  const {room,item,land}=table(game)
  land(9)
  game.tick(room,room.deadline)
  assert.equal(item.cash,1)
  assert.equal(room.active,1)
})

test('形象校验、同一性别保留外观、公开显示和再来一局',()=>{
  const item=player('甲',0)
  for(let actor=0;actor<12;actor++){
    const gender=[0,1,2,6,7,8].includes(actor)?'女':'男'
    for(let skin=0;skin<=5;skin++) for(let hair=0;hair<=2;hair++){
      const look={actor,skin,hair}
      profile(item,0,0,gender,look)
      profile(item,0,0,gender)
      assert.deepEqual(item.look,look)
    }
  }
  for(const look of [null,{},[],{actor:0,skin:0,hair:0},{actor:12,skin:0,hair:0},
    {actor:3,skin:6,hair:0},{actor:3,skin:1.5,hair:0},{actor:3,skin:0,hair:'0'},{actor:3,skin:0,hair:3}])
    assert.throws(()=>profile(item,0,0,'男',look),/形象/)
  const other=player('乙',1)
  const room={phase:'waiting',players:[item,other]}
  start(room,100)
  assert.deepEqual(view(room,other).players[0].look,{actor:11,skin:5,hair:2})
  room.phase='finished'
  replay(room)
  assert.deepEqual(room.players[0].look,{actor:11,skin:5,hair:2})
})

test('考察方向只影响本次项目的月入，费用和其他项目保持独立',async context=>{
  const game=await fixture(context,data=>{
    data.机会.月入浮动百分比=0
    data.机会.牌=[{标题:'顺风',故事:'客源涌入。',方向:'副业',月入修正百分比:20}]
    data.副业[0].基础月入=1000
    data.金融[0].基础月入=1000
  })
  const {land,send,room,other}=table(game)
  assert.match(land(1).options[0].desc,/\+20%/)
  send('choose')
  const project=send('draw')
  assert.equal(project.joint.income,1200)
  assert.match(project.story,/本项目月入 1,000 元 × 120% → 1,200 元（\+20%）/)
  send('choose',1)
  if(game.view(room,other).participation)
    game.act(room,other,{type:'participate',action:'pass',round:room.round,eventId:room.event.id},room.deadline-1)
  assert.equal(land(1).options[1].name,'投资')
  assert.equal(send('choose',1).kind,'投资')
  const fund=send('draw')
  assert.equal(fund.kind,'金融')
  assert.match(fund.options[0].desc,/被动月入\+1,000/)
  assert.doesNotMatch(fund.story,/本项目月入/)
})

test('临时收支逐次入账，超时不能免除意外开销',async context=>{
  const game=await fixture(context,data=>{
    delete data.结算日.口令
    data.结算日.牌=[{标题:'补缴',故事:'管道维修',额外收支:-550},{标题:'退款',故事:'退回押金',额外收支:700}]
  })
  const {item,land,send,room}=table(game)
  const before=item.cash
  const bill=land(4)
  assert.match(bill.story,/-550/)
  assert.equal(bill.options.length,2)
  assert.equal(bill.options[1].name,'结算并掷骰补精力')
  const energy=item.energy
  game.tick(room,room.deadline)
  assert.equal(item.cash,before-550)
  assert.equal(item.energy,energy)
  land(4)
  send('choose')
  assert.equal(item.cash,before-550+700+item.monthly)
})

test('自选支出以同次结算后余额为准，不为额外消费借债',async context=>{
  const game=await fixture(context,data=>{
    data.结算日.牌=[{标题:'课程',故事:'报名。',额外收支:0,行动:'参加课外学习',变化:{现金:-180,能力:1}}]
  })
  const {item,land,send}=table(game)
  item.cash=0
  const monthly=item.monthly,skill=item.skill
  const credit=land(4)
  assert.equal(credit.options[0].name,catalog.结算日.名称)
  assert.equal(credit.options[0].desc,'净收支 +'+monthly.toLocaleString('zh-CN')+' 元')
  assert.equal(credit.options[1].error,'')
  assert.match(credit.options[1].name,/可选.*参加课外学习/)
  assert.match(credit.options[1].desc,/另付 180 元.*能力 5 → 6.*项目有能力要求/)
  assert(credit.options[1].desc.includes('净收支 +'+(monthly-180).toLocaleString('zh-CN')+' 元'))
  send('choose',1)
  assert.equal(item.cash,monthly-180)
  assert.equal(item.skill,skill+1)
  assert.equal(item.history.at(-1).story,credit.options[1].desc)
  assert.equal(item.draws.at(-1).result,credit.options[1].desc)
  item.cash=300
  item.monthly=-3800
  const loss=land(4)
  assert.ok(loss.options[1].error)
  assert.throws(()=>send('choose',1),/还差|现金/)
  assert.equal(item.cash,300)
})

test('额外活动按上限预览实际效果，收益全满不能多扣现金或精力',async context=>{
  const game=await fixture(context,data=>{
    data.结算日.牌=[
      {标题:'聚会',故事:'老友相聚。',额外收支:50,行动:'参与筹备',变化:{精力:-1,人脉:2,快乐:1}},
      {标题:'休整',故事:'去山里散心。',额外收支:0,行动:'休息',变化:{现金:-120,精力:3}},
      {标题:'再聚',故事:'再次相聚。',额外收支:0,行动:'组织活动',变化:{现金:-180,精力:-1,快乐:1}}
    ]
  })
  const {item,land,send}=table(game)
  Object.assign(item,{energy:10,social:10,joy:9})
  const gathering=land(4).options[1]
  assert.equal(gathering.error,'')
  assert.match(gathering.desc,/精力 10 → 9（消耗 1 点）.*人脉 10 → 10（已满）.*快乐 9 → 10.*不增加收入/)
  send('choose',1)
  assert.deepEqual([item.energy,item.social,item.joy],[9,10,10])
  assert.equal(item.history.at(-1).change,item.monthly+50)
  const rest=land(4)
  assert.equal(rest.options.length,2)
  assert.equal(rest.options[1].name,'结算并掷骰补精力')
  assert.match(rest.options[1].desc,/另付月总收入 10%（1,080 元）.*恢复 1–6 点/)
  send('choose',1)
  assert.equal(item.energy,10)
  assert.equal(item.history.at(-1).energyRoll,1)
  assert.equal(item.history.at(-1).change,item.monthly-1080)
  const before=item.cash
  assert.match(land(4).options[1].error,/已达上限/)
  assert.throws(()=>send('choose',1),/已达上限/)
  send('choose')
  assert.equal(item.cash,before+item.monthly)
  assert.equal(item.energy,10)
})

test('婚育额外方案与基础结算同时生效，按最终精力显示风险',async context=>{
  const game=await fixture(context,data=>{
    data.结婚.伴侣.现金={最低:500,最高:500,间隔:1}
    data.结婚.牌=[{标题:'小礼物',故事:'礼物',行动:'挑一枚戒指',变化:{现金:-120,快乐:1}}]
    data.生子.牌=[{标题:'休息',故事:'有人帮忙',行动:'委托照护',变化:{现金:-180,精力:2}}]
  })
  const {item,land,send}=table(game)
  item.cash=0
  assert.equal(land(6).draw,true)
  assert.equal(send('draw').options[1].error,'')
  send('choose',1)
  assert.equal(item.cash,380)
  assert.equal(item.history.at(-1).moment,'marriage')
  item.energy=-1
  const baby=land(13)
  assert.match(baby.options[0].desc,/出局/)
  assert.doesNotMatch(baby.options[1].desc,/出局/)
  send('choose',1)
  assert.equal(item.energy,0)
  assert.equal(item.cash,200)
  assert.equal(item.history.at(-1).moment,'birth')
  assert.equal(item.children,1)
  assert.equal(item.eliminated,false)
})
