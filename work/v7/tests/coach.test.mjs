import test from 'node:test'
import assert from 'node:assert/strict'
import {lines,opening,guidance,reminder,sceneKey,ageCue,turnReaction} from '../coach.mjs'
import {createCoach} from '../coach.js'

const person=(seat,extra={})=>({seat,flow:'普通',energy:4,monthly:2500,...extra})
const board=(extra={})=>({phase:'playing',round:1,startedAt:1,active:0,players:[person(0),person(1)],...extra})
const event=(kind,id=1,extra={})=>({kind,id,...extra})

test('开场介绍交代棋盘、三层和目标。没有可读昵称时使用座位号，电脑只留字幕',()=>{
  const intro=opening.map(key=>lines[key]).join('')
  for(const word of ['小星','人生时钟','普通层','逆流层','平流层','梦想格']) assert(intro.includes(word))
  assert.equal(guidance(board(),0).id,'start')
  for(let seat=0;seat<6;seat++){
    const game=board({round:8,active:seat,players:Array.from({length:6},(_,i)=>person(i))})
    assert.equal(guidance(game,seat).id,'turn'+seat)
    assert.match(guidance(game,0).text,/号位/)
    game.players[seat].bot=true
    assert.equal(guidance(game,(seat+1)%6).id,'')
  }
  for(const [flow,id] of [['逆流','turnReverse'],['平流','turnHigh']]){
    const room=board({round:2,players:[person(0,{flow}),person(1)]})
    assert.equal(guidance(room,0).id,id)
  }
})

test('普通、低精力、银翅膀与跨层交接都向同桌点名，电脑不报名字',()=>{
  const players=[person(0,{name:'小满'}),person(1,{name:'小雨☔'})]
  assert.equal(guidance(board({players}),1).text,'请小满掷出第一颗骰子。')
  for(const extra of [{},{energy:1},{wings:1},{flow:'平流'},{flow:'逆流'}]){
    const room=board({round:2,active:1,players:[players[0],{...players[1],...extra}]})
    for(const seat of [0,1]){
      const prompt=guidance(room,seat,board({players}))
      assert(prompt.named)
      assert.match(prompt.text,/^请小雨掷骰/)
    }
    room.players[1].bot=true
    assert(!guidance(room,0).named)
  }
})

test('每五年只报新年龄，不因同龄钟声、重新入桌或重开而误报',()=>{
  let previous=board({age:20})
  for(let age=25;age<=60;age+=5){
    const room=board({age,phase:age===60?'finished':'playing'})
    const line=ageCue(room,previous)
    assert.equal(line.id,'age'+age)
    assert(line.text.startsWith('时间过得真快呀，一转眼我们就到了'+age+'岁。'))
    assert(!ageCue(room,room))
    assert(!ageCue(room))
    assert(!ageCue(room,{...previous,startedAt:2}))
    previous=room
  }
})

test('翻牌前后、结算、合伙与层级播报均对应当前操作，不复述敏感牌面',()=>{
  const normal=board()
  for(const [kind,expected] of Object.entries({副业:'sideline',金融:'finance',企业:'company',房产:'realty',
    机会:'chance',保障:'cover',慈善:'charity',重启:'restart',梦想:'dream',结算日:'pay',生子:'child',觉察:'insight',
    行情:'market',逆流:'crisis',起点:'rest',精力补给:'rest',结婚:'anniversary'})){
    const game=board({event:event(kind,1,{title:'私人信息'})})
    assert.equal(guidance(game,0).id,expected)
    assert.equal(guidance(game,1).id,'')
    assert(!guidance(game,1).text.includes('私人信息'))
    assert(!reminder(game,1))
  }
  const date=board({event:event('结婚',1,{draw:true})})
  assert.equal(guidance(date,0).id,'meet')
  date.event=event('结婚',2,{candidate:{name:'私人资料'}})
  assert.equal(guidance(date,0).id,'marry')
  assert(!guidance(date,0).text.includes('私人资料'))
  const offer=board({event:event('副业'),partnership:{id:'p',owner:0,accepted:[0]}})
  const old=sceneKey(offer,1)
  assert.equal(guidance(offer,0).id,'proposed')
  assert.equal(guidance(offer,1).id,'partner')
  assert(!reminder(offer,0))
  assert(reminder(offer,1))
  offer.partnership.accepted.push(1)
  assert.notEqual(sceneKey(offer,1),old)
  assert(!guidance(offer,1).id)
  assert(!reminder(offer,1))
  const reverse=board({players:[person(0,{flow:'逆流'})],event:event('逆流',1,{draw:true})})
  const high=board({players:[person(0,{flow:'平流'})]})
  assert.equal(guidance(reverse,0,normal).id,'enterReverse')
  assert.equal(guidance(high,0,normal).id,'up')
  assert.equal(guidance(normal,0,high).id,'down')
  assert.equal(guidance(normal,0,reverse).id,'back')
  assert.equal(guidance(board({phase:'finished',age:60}),0).id,'finalAge')
})

test('先结算再相遇，按昵称分别提示翻牌、选择和时间限制，不念候选资料',()=>{
  const players=[person(0,{name:'小南☀'}),person(1,{name:'小林'})]
  const pay=board({players,event:event('结算日',1,{story:'路过结算日，只结算不补精力。'})})
  const meet=board({players,event:event('结婚',2,{draw:true})})
  const marry=board({players,event:event('结婚',3,{candidate:{name:'私人名',job:'私人工作',story:'私人故事',cash:18888},
    options:[{name:'登记结婚'},{name:'暂不参加'}]})})
  assert.match(guidance(pay,0).text,/小南，路过结算日.*确认结算/)
  assert.match(guidance(meet,0,pay).text,/小南.*结婚格.*翻开伴侣牌/)
  assert.match(reminder(meet,0).text,/小南.*翻伴侣牌/)
  const question=guidance(marry,0,meet)
  assert(question.named&&question.interactive)
  assert.equal(question.id,'marry')
  assert.match(question.text,/小南.*结婚对象满意吗？.*登记结婚.*暂不参加/)
  assert.doesNotMatch(question.text,/私人|18888|☀/)
  assert.match(reminder(marry,0).text,/小南.*婉拒/)
  assert(!reminder(marry,1))
  assert.equal(guidance(board({players,event:event('结婚',4,{options:[{name:'重走旧路'}]})}),0).id,'anniversary')
})

test('两种登记方案都祝贺，婉拒、没确认、未抽取、纪念日各有区别，同一句接上下一人',()=>{
  const previous={seat:0,round:1,kind:'结婚',title:'两把钥匙',candidate:true}
  const actor=person(0,{name:'小南'})
  const response=(decision,change={},meta={})=>{
    actor.history=[{round:1,title:previous.title,decision,...change}]
    return turnReaction({...previous,...meta},actor)
  }
  for(const choice of ['登记结婚','登记结婚并安排旅行']){
    assert.match(response(choice,{moment:'marriage'}),/恭喜小南登记结婚/)
  }
  const handoff=response('暂不参加')
  assert.match(handoff,/小南拒绝.*结婚/)
  assert.match(response('超时跳过'),/时间到了.*小南没有确认.*婉拒/)
  assert.match(response('超时跳过',{},{draw:true,candidate:false}),/没翻开伴侣牌/)
  assert.doesNotMatch(response('重走旧路',{},{candidate:false}),/拒绝|登记/)
  assert.equal(response('暂不参加',{round:0}),'')
  assert.equal(response('暂不参加',{title:'另一张牌'}),'')
  const next=board({round:2,active:1,players:[actor,person(1,{name:'小林'})],handoff})
  for(const seat of [0,1]){
    const prompt=guidance(next,seat)
    assert(prompt.named&&!prompt.interactive)
    assert.match(prompt.text,/小南拒绝.*请小林掷骰/)
  }
})

test('牌面问题跟随实际可用选项，生子、合伙、投资、觉察和逆流均能接话',()=>{
  const actor=person(0,{name:'小南'}),players=[actor,person(1)]
  const ask=(kind,extra={})=>guidance(board({players,event:event(kind,2,extra)}),0)
  for(const [kind,pattern] of [['机会',/考察/],['慈善',/慈善/],['企业',/合伙/],['副业',/合伙/],['逆流',/保障/],['股票',/每个人/],['行情',/行情更新/]]){
    const prompt=ask(kind,{title:'周末小店',options:[{name:'副业'}]})
    assert(prompt.interactive)
    assert.match(prompt.text,/小南/)
    assert.match(prompt.text,pattern)
  }
  assert.match(ask('生子',{options:[{name:'收养一个孩子'}]}).text,/收养一个孩子/)
  const offer=ask('保障',{draw:true})
  assert.equal(offer.id,'coverDraw')
  assert.match(offer.text,/小南.*免费/)
  assert.match(ask('保障',{title:'行程中断险'}).text,/行程中断险.*留着/)
  assert.match(ask('保障',{options:[{name:'购买',error:'现金不足'}]}).text,/现金不够.*放弃/)
  const insight=ask('觉察',{title:'空出的周末',options:[{name:'看海'},{name:'登山',error:'精力不足'},{name:'读书'}]})
  assert.match(insight.text,/空出的周末.*看海.*读书/)
  assert.doesNotMatch(insight.text,/登山/)
  assert.match(turnReaction({kind:'生子',seat:0,title:'摇篮',round:2},{...actor,
    history:[{title:'摇篮',round:2,moment:'adoption',decision:'收养一个孩子'}]}),/小南收养/)
})

test('刚聊完天仍能听到提问，婚礼动画和电脑的连续动作不会截断回应',t=>{
  const {coach,page,field,cleared}=playback(t)
  const players=[person(0,{name:'小南'}),person(1,{bot:true})]
  const meet=online({players,event:event('结婚',2,{draw:true})})
  const marry=online({players,event:event('结婚',3,{candidate:{}})})
  coach.update(meet,0)
  coach.talking(1000)
  coach.update(marry,0,meet)
  assert(coach.accept('marry'))
  coach.speaking('marry')
  const next=online({players,active:1,round:2,handoff:'恭喜小南登记结婚！'})
  coach.update(next,0,marry)
  page.querySelector=selector=>selector.includes('life-film')?{}:null
  coach.talking(0)
  assert(coach.accept('recap'))
  coach.speaking('recap')
  const bot=online({players,round:2,active:1,event:event('机会',4)})
  coach.update(bot,0,next)
  assert.equal(field('coach-line').textContent,next.handoff)
  assert(coach.accept('recap'))
  assert.equal(cleared.length,1)
  coach.update(online({players,round:3}),0,bot)
  assert(coach.accept('turn0'))
  assert(!coach.accept('recap'))
  assert.equal(cleared.length,2)
})

function playback(t){
  const fields=new Map(),cleared=[],notices=[]
  const field=id=>{
    if(!fields.has(id)) fields.set(id,{dataset:{},setAttribute(){}})
    return fields.get(id)
  }
  const page={getElementById:field,querySelector:()=>null,hidden:false}
  globalThis.document=page
  t.after(()=>{delete globalThis.document})
  t.mock.timers.enable({apis:['setTimeout','Date']})
  t.mock.method(performance,'now',()=>Date.now())
  const audio={state:'running',resumes:0,async resume(){this.resumes++;this.state='running'}}
  const coach=createCoach({context:()=>audio,notice:text=>notices.push(text),clear:()=>cleared.push(true)})
  const tick=ms=>t.mock.timers.tick(ms)
  return {coach,field,tick,audio,page,cleared,notices}
}
const online=extra=>board({presenterState:'online',autoGuide:true,...extra})
const lobby=extra=>online({phase:'waiting',...extra})

test('离线或未支持主动引导时只显示固定字幕，开场轮播约 35 秒，反复渲染不会重置',t=>{
  const {coach,field,tick}=playback(t)
  coach.update(lobby({presenterState:'offline',autoGuide:false}),0)
  assert.equal(field('coach-sound').hidden,true)
  assert(!coach.accept('opening'))
  for(const [index,id] of opening.entries()){
    const time=Math.ceil(index*35000/opening.length)
    tick(time-Math.ceil(Math.max(0,index-1)*35000/opening.length))
    coach.update(lobby({autoGuide:false,difficulty:5}),0)
    assert.equal(field('coach-line').textContent,lines[id])
    assert.equal(field('coach').dataset.speaking,'false')
    assert.equal(field('coach-sound').hidden,true)
    assert(!coach.accept('opening'))
  }
  tick(6000)
  assert(field('coach-skip').hidden)
  assert.equal(field('coach-topic').textContent,'等候入座')
  coach.update(online({autoGuide:false}),0)
  assert.equal(field('coach-line').textContent,lines.start)
  assert(!coach.accept('start'))
})

test('连接期间保留开场，实时音频驱动说话状态，跳过后迟到音频与字幕均无效',t=>{
  const {coach,field,tick,cleared}=playback(t)
  coach.update(lobby({presenterState:'connecting',autoGuide:false}),0)
  tick(38000)
  assert(!coach.accept('opening'))
  assert(!field('coach-skip').hidden)
  coach.update(lobby(),0)
  assert(!field('coach-sound').hidden)
  assert(coach.accept('opening'))
  assert(!coach.accept('start'))
  assert.equal(field('coach').dataset.speaking,'false')
  coach.speaking('opening')
  tick(280)
  coach.speaking('opening')
  coach.update(lobby({difficulty:4}),0)
  tick(280)
  assert.equal(field('coach').dataset.speaking,'true')
  tick(20)
  assert.equal(field('coach').dataset.speaking,'false')
  coach.skip()
  assert.equal(cleared.length,1)
  assert(!coach.accept('opening'))
  assert(!coach.accept('prepare'))
  coach.speaking('opening')
  tick(36000)
  assert(field('coach-skip').hidden)
  assert.equal(field('coach-topic').textContent,'等候入座')
  coach.update(online(),0,lobby())
  assert(coach.accept('start'))
})

test('开局立即停止引导，旧场景及过期牌面不播放，倒计时仅替换一次',t=>{
  const {coach,field,tick,cleared}=playback(t)
  const waiting=lobby(),playing=online(),pay=online({event:event('结算日',2)})
  coach.update(waiting,0)
  assert(coach.accept('opening'))
  coach.speaking('opening')
  coach.update(playing,0,waiting)
  assert.equal(cleared.length,1)
  assert.equal(field('coach').dataset.speaking,'false')
  assert(!coach.accept('opening'))
  assert(coach.accept('start'))
  coach.update(pay,0,playing,1800)
  assert.equal(cleared.length,2)
  assert(!coach.accept('start'))
  assert(coach.accept('pay'))
  tick(36000)
  assert.equal(field('coach-line').textContent,lines.pay)
  coach.countdown(pay,0,11)
  assert.equal(field('coach').dataset.cue,'pay')
  coach.countdown(pay,0,10)
  assert.equal(field('coach').dataset.cue,'urgentPay')
  assert(!coach.accept('pay'))
  assert(coach.accept('urgentPay'))
  coach.speaking('urgentPay')
  coach.countdown(pay,0,5)
  assert.equal(cleared.length,3)
  coach.interrupt()
  assert(!coach.accept('urgentPay'))
  assert.equal(field('coach').dataset.speaking,'false')
})

test('报时优先于真人讲话、换场及倒计时，结束后继续点名，静音仍生效',async t=>{
  const {coach,tick,field,cleared}=playback(t)
  const young=online({age:20}),older=online({age:25})
  const next=online({age:25,active:1,round:2,players:[person(0),person(1,{name:'小夏'})]})
  coach.update(young,0)
  coach.talking(1200)
  coach.update(older,0,young)
  assert.equal(field('coach-line').textContent,lines.age25)
  assert(!coach.accept('age30'))
  assert(coach.accept('age25'))
  coach.speaking('age25')
  coach.talking(600)
  coach.countdown(older,0,5)
  coach.update(next,0,older)
  assert.equal(cleared.length,0)
  assert(coach.accept('age25'))
  tick(1000)
  assert.match(field('coach-line').textContent,/请小夏/)
  coach.talking(380)
  assert(coach.accept('turn1'))
  await coach.toggle()
  coach.update(online({age:60,phase:'finished'}),0,next)
  assert(!coach.accept('age60'))
  assert.equal(field('coach-line').textContent,lines.age60)
})

test('同桌能收听当前玩家的引导，个人字幕独立，结局采用房主语音',t=>{
  const {coach,field}=playback(t)
  coach.update(online({event:event('结算日')}),1)
  assert.equal(field('coach-topic').textContent,'同桌行动')
  assert(coach.accept('loseCash'))
  assert(coach.accept('urgentPay'))
  assert(!coach.accept('opening'))
  assert(!coach.accept('welcome'))
  assert(!coach.accept('finalAge'))
  assert(!coach.accept('未知指令'))
  assert(!coach.accept(''))
  coach.update(online({phase:'finished',age:60,players:[person(0,{won:true}),person(1)]}),1)
  assert(coach.accept('finalWin'))
  assert(!coach.accept('urgentPay'))
  assert.equal(field('coach-line').textContent,lines.finalAge)
})

test('关闭播报只清理自动引导，恢复后不补播，下一场景仍可收听',async t=>{
  const {coach,field,cleared}=playback(t)
  coach.update(online(),0)
  assert(coach.accept('start'))
  coach.speaking('start')
  await coach.toggle()
  assert.equal(cleared.length,1)
  assert.equal(field('coach-mode').textContent,'开启播报')
  assert.equal(field('coach-line').textContent,lines.start)
  assert(!coach.accept('start'))
  await coach.toggle()
  assert(!coach.accept('start'))
  coach.update(online({round:2}),0)
  assert(coach.accept('turn0'))
  coach.reset()
  assert.equal(cleared.length,2)
  assert(!coach.accept('turn0'))
  coach.update(lobby(),0)
  assert(coach.accept('opening'))
})

test('听写、离开页面、播放剧情和临时打断后，不再续播该场景',t=>{
  const {coach,page,tick,cleared}=playback(t)
  coach.update(online(),0)
  assert(coach.accept('start'))
  page.querySelector=selector=>selector.includes('[data-dictate]')?{}:null
  assert(!coach.accept('start'))
  page.querySelector=()=>null
  assert(!coach.accept('start'))
  assert.equal(cleared.length,1)
  coach.update(online({round:2}),0)
  assert(coach.accept('turn0'))
  page.hidden=true
  assert(!coach.accept('turn0'))
  page.hidden=false
  assert(!coach.accept('turn0'))
  coach.update(online({round:3}),0)
  page.querySelector=selector=>selector.includes('life-film')?{}:null
  assert(!coach.accept('turn0'))
  page.querySelector=()=>null
  coach.interrupt(600)
  coach.update(online({round:4}),0)
  tick(650)
  assert(!coach.accept('turn0'))
  coach.update(online({round:5}),0)
  assert(coach.accept('turn0'))
  coach.update(online({round:5,presenterState:'offline'}),0)
  assert(!coach.accept('turn0'))
  coach.update(online({round:5}),0)
  assert(!coach.accept('turn0'))
})

test('浏览器暂停声音时可点按收听，只恢复实时声道，不产生本地朗读',async t=>{
  const {coach,audio,field,notices}=playback(t)
  audio.state='suspended'
  coach.update(lobby(),0)
  assert(!coach.accept('opening'))
  assert.equal(field('coach-mode').textContent,'点按收听')
  assert.equal(audio.resumes,0)
  await coach.toggle()
  assert.equal(audio.resumes,1)
  assert(coach.accept('opening'))
  assert.equal(field('coach-mode').textContent,'关闭播报')
  assert.deepEqual(notices,[])
})
