const seats=['一','二','三','四','五','六']
export const opening=['welcome','layout','route','reverse','goal','prepare']
export const lines=Object.freeze({
  welcome:'欢迎来到 Life Orbit，我是小星。二十岁这年，我们从港湾出发。',
  layout:'棋盘上方是人生时钟。左边看层级，右边看现金和精力。',
  route:'大家从普通层起步。被动月收入超过月总支出，就能升入平流层。',
  reverse:'在机会格抽到保障，可以买下它。到了逆流层，遇到对应的风险记得主动使用。',
  goal:'每三声钟，走过五年。六十岁前，去平流层的梦想格，实现你的心愿。',
  prepare:'选好职业和梦想，看看开局报表。你每月能存下多少钱？',
  ...Object.fromEntries(Array.from({length:8},(_,index)=>{
    const age=25+index*5
    return ['age'+age,'时间过得真快呀，一转眼我们就到了'+age+'岁。'+(age===60?'一起翻开人生记录，回顾这四十年吧。':'')]
  })),
  turnHigh:'轮到你了。朝梦想格出发，请掷骰。',
  turnReverse:'还在逆流层。请掷骰，往重启格走。',
  ...Object.fromEntries(seats.map((name,index)=>['turn'+index,name+'号位，轮到你掷骰了。'])),
  start:'看，港湾就在脚下。请一号位掷出第一颗骰子。',
  wings:'轮到你了。想走得更远，可以用银翅膀掷三颗骰子。',
  low:'轮到你了。精力偏低，掷骰之后留意补给。',
  enterReverse:'棋盘翻转，你进入了逆流层。点牌堆，看看这次怎么渡过难关。',
  reverseDraw:'请翻开逆流牌，留意现金和精力的代价。',
  restart:'出口到了。请点重启，重新核对晋层条件。',
  up:'恭喜，你的被动收入已经超过总支出。欢迎来到平流层，下一站是梦想格。',
  down:'支出追上了被动收入。你回到了普通层，先看看财务报表。',
  back:'你走出了逆流层，回到普通层。可以重新规划下一步了。',
  dream:'你到了梦想格。看一下手里的现金，准备好圆梦了吗？',
  chance:'机会来了。选一个方向，付费考察后，再决定要不要投。',
  coverDraw:'这次机会是提前准备一份保障。翻开看看吧，不收考察费。',
  cover:'看看这份保障能帮你应对哪些风险。现在买下，还是先留着现金？',
  inspect:'考察费已付。点牌堆，翻开最上面一张。',
  pay:'到了结算日，点击确认结算就能入账。',
  paydayRoll:'正好停在结算日。可以直接结算，也可以付月总收入的百分之十，掷骰补充精力。',
  loseCash:'现金流为负。看看本次要付多少，再点确认结算。',
  charity:'这次你愿意出钱，还是出力？捐款可以换一枚银翅膀。',
  rest:'补给时间。看看精力条，再选休息或付费恢复。',
  meet:'有人即将走进你的人生。请翻开伴侣牌。',
  marry:'看看对方的故事和收支。你愿意和这位伴侣一起生活吗？',
  anniversary:'又到纪念日了。想怎么度过这一天？',
  child:'养育孩子会增加月支出，也要花费精力。想好再决定。',
  marketDraw:'市场有新消息了，点牌堆看看行情。',
  market:'股价已更新。请大家看这只股票，各自交易或放弃，等全桌选好再继续。',
  stock:'抽到股票了。大家看一下自己的持仓，各自决定买卖或放弃。',
  insightDraw:'慢下来，给自己一点时间。请翻开觉察牌。',
  insight:'看看每个选择会改变什么，挑一个你愿意尝试的。',
  crisis:'先看看每种方案要花多少钱，再留意剩下的精力。',
  sideline:'这份副业能增加现金流。要自己做，还是邀请合伙人？',
  company:'企业分红计入被动收入。可以独资，也可以邀请合伙人。',
  realty:'买房前，记得把首付和每月利息一起算进去。',
  finance:'这笔投资能带来被动收入。别忘了留够周转现金。',
  takeover:'项目已经让出。想接手的同桌，请核对出资和精力，先确认的玩家接手。',
  partner:'有人邀你合伙。核对你的出资和收益，精力要自己承担。',
  proposed:'邀请已经发出。等所有合伙人点头，项目才会成交。',
  recap:'说说刚才的选择。',
  urgent:'还剩不到十秒，请尽快做决定。',
  urgentRoll:'时间快到了，请掷骰。',
  urgentDraw:'时间快到了，请点牌堆抽牌。',
  urgentPay:'请及时点击确认结算。',
  won:'恭喜你实现了最初的梦想！接下来，看看同行的人会怎么走。',
  lost:'你的精力耗尽了。先歇一歇，看看这一路留下了哪些选择。',
  finalWin:'恭喜你实现了梦想。打开人生记录，看看哪一步改变了这一生。',
  finalAge:'六十岁的钟声响了。翻开人生记录，你最想重来的是哪一次选择？',
  final:'这段旅程结束了。打开人生记录，回看你做过的选择。'
})

const cue=(id,topic)=>({id,topic,text:lines[id]})
export function ageCue(room,previous){
  if(previous?.phase!=='playing'||room.startedAt!==previous.startedAt||room.age<=previous.age||
    !['playing','finished'].includes(room.phase)||!Object.hasOwn(lines,'age'+room.age)) return
  return cue('age'+room.age,'人生时钟 · '+room.age+' 岁')
}
function callTurn(actor,first,seat){
  const topic=first?'港湾起点':actor.seat===seat?'你的回合':'回合交接'
  const id=first?'start':actor.energy<=1?'low':actor.wings?'wings':
    actor.flow==='平流'?'turnHigh':actor.flow==='逆流'?'turnReverse':'turn'+actor.seat
  const prompt=cue(id,topic)
  const name=playerName(actor)
  if(!name) return prompt
  const action={start:'掷出第一颗骰子。',low:'掷骰，精力偏低，留意补给。',wings:'掷骰，可以用银翅膀掷三颗骰子。',
    turnHigh:'掷骰，朝梦想格出发。',turnReverse:'掷骰，往重启格走。'}
  return {...prompt,text:'请'+name+(action[id]||'掷骰，开始你的回合。'),named:true}
}
const quiet=(topic,text)=>({id:'',topic,text})
const project={副业:'sideline',企业:'company',金融:'finance',房产:'realty',股票:'stock'}
const choices={机会:'chance',保障:'cover',逆流:'crisis',重启:'restart',慈善:'charity',生子:'child',结婚:'anniversary',
  觉察:'insight',行情:'market',梦想:'dream',精力补给:'rest',起点:'rest',结算日:'pay',...project}

export function sceneKey(room,seat){
  if(room.tutorial) return 'tutorial/'+room.tutorial[seat]
  if(room.phase!=='playing') return room.phase
  const offer=room.partnership
  return [room.startedAt,room.round,room.active,room.event?.id,offer?.id,offer?.accepted.includes(seat),room.waitingForTable,room.participation?.mode].join('/')
}

export function reminder(room,seat){
  if(room.phase!=='playing'||room.waitingForTable||room.stockPending?.length) return
  if(room.partnership){
    if(room.partnership.accepted.includes(seat)) return
  }else if(room.active!==seat) return
  const prompt=cue(room.event?.draw?'urgentDraw':room.event?.kind==='结算日'?'urgentPay':room.event?'urgent':'urgentRoll','时间提醒')
  const actor=room.players.find(person=>person.seat===seat)
  if(!actor?.name) return prompt
  const action=room.event?.candidate?'还没选好？时间到还没确认，就算婉拒这次结婚了。':
    room.event?.draw&&room.event.kind==='结婚'?'快翻伴侣牌吧，时间到就错过这次相遇了。':prompt.text
  return {...prompt,text:spokenName(actor)+'，'+action,named:true}
}

const playerName=actor=>actor?.name?.replace(/[^\p{L}\p{M}\p{N}· -]/gu,'').trim()||''
const label=value=>typeof value==='string'?value.replace(/[^\p{L}\p{N}· ]/gu,'').trim().slice(0,22):''
const spokenName=actor=>playerName(actor)||seats[actor.seat]+'号位'
const question=(prompt,text)=>({...prompt,text,named:true,interactive:true})
const choiceTitle=event=>label(event.title?.split(' · ').at(-1))
function ask(room,actor,prompt){
  const {event}=room
  const name=spokenName(actor)
  const options=event.options?.filter(option=>!option.error)||[]
  const title=choiceTitle(event)
  const scene=title?'「'+title+'」':'这张牌'
  const quote=room.quotes?.find(item=>item.code===room.featured)
  const stock=label(quote?.name)||'这只股票'
  const invitation=options.find(option=>option.name!=='暂不参加')
  const actions=options.slice(0,2).map(option=>label(option.name)).filter(Boolean)
  switch(prompt.id){
    case 'meet': return name+'，你走到了结婚格。会遇见谁呢？点牌堆，亲手翻开伴侣牌吧。'
    case 'marry': {
      const questions=['你对这位结婚对象满意吗？','读完这个人的故事，你心动了吗？','如果明天就要一起过日子，你愿意吗？']
      const index=(room.age||20)%5===0?Math.floor(((room.age||20)-20)/5)%questions.length:0
      return name+'，'+questions[index]+'想牵手就点「'+(label(invitation?.name)||'登记结婚')+'」，不合适就选「暂不参加」。'
    }
    case 'anniversary': return name+'，又到结婚纪念日了。'+(invitation?'想和伴侣一起「'+label(invitation.name)+'」吗？':'这次想怎么过？')
    case 'child': return name+'，'+(invitation?'你愿意'+label(invitation.name)+'吗？每月多一笔开销，还要留出精力照顾孩子。':'这次条件不够，先选「暂不参加」吧。')
    case 'chance': {
      const directions=options.filter(option=>option.name!=='暂不参加').map(option=>label(option.name))
      return name+'，'+scene+'带来了机会。'+(directions.length?'你想先考察哪一项？可以选'+directions.join('、')+'。':'眼下考察费不够，先点「暂不参加」吧。')
    }
    case 'coverDraw': return name+'，这次机会是一张保障牌。点牌堆翻开看看，翻牌免费。'
    case 'cover': return name+'，你抽到了'+scene+'。'+(event.options?.[0]?.error?'手头现金不够，先放弃这次保障吧。':'要给未来留一份保障，还是先留着这笔钱？')
    case 'inspect': return name+'，你选了'+event.kind+'。考察费已经付了，点牌堆看看这笔钱能换来什么吧。'
    case 'marketDraw': return name+'，行情来了。点牌堆翻牌，看看今天的价格对谁有利？'
    case 'insightDraw': return name+'，这一格是觉察。请翻开牌堆，看看生活出了什么题。'
    case 'enterReverse': case 'reverseDraw': return name+'，你到了逆流层。先翻牌，看看要面对什么变故。'
    case 'insight': return name+'，碰上'+scene+'，'+(actions.length>=2?'你会选「'+actions.join('」还是「')+'」？':'你准备怎么选？')
    case 'crisis': return name+'，遇到'+scene+'，先想想有没有能用的保障。你打算怎么应对？'
    case 'charity': return name+'，'+scene+'需要帮手。'+(options.length===3?'你愿意捐款换一枚银翅膀，还是亲自出力？':'看看能选的方式，你想参与这次慈善吗？')
    case 'paydayRoll': return name+'，正好停在结算日！想直接结算，还是花月总收入的百分之十掷骰补精力？'
    case 'pay': case 'loseCash': return name+'，'+(event.story?.startsWith('路过')?'路过结算日。':'到结算日了。')+(prompt.id==='loseCash'?'这月现金流是负的。':'')+'核对净收支，点「确认结算」就能继续。'
    case 'rest': return name+'，现在精力是'+actor.energy+'点。'+(actions.length>1?'这次选「'+actions.join('」还是「')+'」？':'想怎么补给？')
    case 'stock': case 'market': return (actor.bot?'各位':name+'和各位同桌')+'，'+(prompt.id==='market'?'行情更新了。':'这次抽到股票了。')+'对'+stock+'，你想买、卖还是观望？请每个人都选一下。'
    case 'sideline': case 'company': return name+'，'+scene+'这个项目，'+(event.options?.[0]?.error?'独资条件还不够，看看能不能合伙，或者放弃？':'你想独资、找人合伙，还是让给同桌？')
    case 'realty': case 'finance': return name+'，'+scene+'这笔投资，'+(event.options?.[0]?.error?'现在条件还不够，先点放弃吧。':'看完投入和月收入，你愿意出手吗？')
    case 'dream': return name+'，梦想格就在脚下。'+(event.options?.[0]?.error?'还差一点，先选「暂不参加」，再攒一程吧。':'准备好一次付清，实现最初的梦想了吗？')
    case 'restart': return name+'，你走到逆流的出口了！点重启，看看能回到哪一层。'
    case 'proposed': return name+'发来了合伙邀请。收到邀请的朋友，出资和精力都合适吗？请各自确认或拒绝。'
    case 'takeover': return name+'把项目让出来了。想接手的朋友，请看看自己能不能独立承担，谁想试试？'
    default: return ''
  }
}

export function turnReaction(previous,actor){
  if(!actor||actor.bot||actor.left||previous?.seat!==actor.seat) return ''
  const record=actor.history.at(-1)
  if(record?.round!==previous.round) return ''
  const name=spokenName(actor)
  if(!previous.kind) return record.decision==='本轮不参加'?name+'这回合歇一歇，精力回到了'+actor.energy+'点。':''
  if(previous.title!==record.title) return ''
  if(record.moment==='marriage') return '恭喜'+name+'登记结婚！从今天起，两个人一起管这本家庭账。'
  if(record.moment==='birth') return '恭喜'+name+'，家里添了个小宝宝！记得给孩子留一份预算。'
  if(record.moment==='adoption') return name+'收养了一个孩子。欢迎这个家的新成员！'
  if(record.moment==='divorce') return name+'选择了离婚。接下来的日子，咱们重新安排。'
  if(record.decision==='超时跳过'){
    if(previous.candidate) return '时间到了，'+name+'没有确认，这次就算婉拒结婚啦。'
    if(previous.kind==='结婚'&&previous.draw) return '时间到了，'+name+'还没翻开伴侣牌，这次相遇就先错过了。'
    return '时间到了，'+name+'这次没有选择，先跳过。'
  }
  if(previous.candidate&&record.decision==='暂不参加') return name+'拒绝了这次结婚，等下一次心动吧。'
  if(actor.won) return '恭喜'+name+'实现了最初的梦想！'
  if(actor.eliminated) return name+'的精力耗尽了，先歇一歇吧。'
  if(record.energyRoll) return name+'掷出'+record.energyRoll+'点，精力恢复到了'+record.energy+'点。'
  if(record.decision==='结算超时') return name+'错过了这次结算，收入没领到，支出照常扣。'
  if(record.decision==='共同投资') return name+'找齐了合伙人，项目正式开张！'
  if(previous.kind==='逆流'&&record.decision.startsWith('使用')) return name+'用上了事先准备的保障，避开了这次损失。'
  if(previous.kind==='保障') return name+(record.change<0?'收好了「'+label(record.title)+'」，遇到对应的风险记得主动用哦。':'选择先留着现金，等下次机会。')
  if(previous.kind==='生子'&&record.decision==='暂不参加') return name+'决定暂时不要孩子，按自己的节奏来。'
  if(previous.kind==='觉察') return name+'选了「'+label(record.decision)+'」。'
  if(previous.kind==='结婚'&&!previous.draw) return name+(record.decision==='暂不参加'?'这次想平平淡淡地过纪念日。':'和伴侣一起过了个纪念日。')
  if(previous.kind==='慈善'){
    if(record.decision==='暂不参加') return name+'这次暂不参与慈善。'
    return record.decision.startsWith('捐出')?name+'捐了款，收下一枚银翅膀！':name+'选择了亲自出力。'
  }
  if(['副业','企业','房产','金融'].includes(previous.kind)&&!previous.waiting)
    return name+(record.decision===previous.first?'决定投资':'放弃了')+'「'+label(previous.title)+'」。'
  return ''
}

export function guidance(room,seat,previous){
  const prompt=sceneGuidance(room,seat,previous)
  if(room.phase!=='playing') return prompt
  const actor=room.players.find(person=>person.seat===room.active)
  if(room.handoff&&!room.event){
    if(actor.bot) return {id:'recap',topic:'刚才的选择',text:room.handoff,named:true}
    return {...prompt,text:room.handoff+prompt.text,named:true}
  }
  if(!actor.bot&&room.active===seat&&room.event&&prompt.id&&(actor.name||room.event.options)){
    const text=ask(room,actor,prompt)
    if(text) return question(prompt,text)
  }
  return prompt
}

function sceneGuidance(room,seat,previous){
  const {phase,active,event,partnership,players}=room
  const me=players.find(person=>person.seat===seat)
  if(phase==='finished') return cue(me.won?'finalWin':room.age===60?'finalAge':'final','人生复盘')
  if(room.tutorial){
    const step=room.tutorial[seat]
    if(step==='choose') return quiet('开局准备','第一次来吗？先看看怎么玩，熟悉规则也可以直接跳过。')
    if(Number.isInteger(step)) return quiet('新手教学 · '+step+'/4','慢慢看，教学不计时，等大家都准备好再出发。')
    return quiet('等待同桌','你已准备好。等其他人完成或跳过教学，旅程就会自动开始。')
  }
  if(phase==='waiting') return quiet('等候入座','选好人物、工作和梦想，等房主开启旅程。')
  const actor=players.find(person=>person.seat===active)
  const before=previous?.phase==='playing'&&previous.players.find(person=>person.seat===seat)
  if(!event&&!actor.bot&&actor.name) return callTurn(actor,room.round===1&&active===0,seat)
  if(room.participation?.mode==='stocks') return cue(event.kind==='股票'?'stock':'market','全桌交易')
  if(room.stockPending?.length&&!room.stockPending.includes(seat)&&!actor.bot)
    return quiet('等待确认','还有 '+room.stockPending.length+' 位玩家未确认，全部选好后继续。')
  if(room.waitingForTable){
    if(['副业','企业'].includes(event.kind)&&(seat===active||room.participation)) return cue('takeover','同桌接手')
    return quiet('同桌选择','等待其他玩家做决定。')
  }
  if(event?.drawn&&['行情','股票'].includes(event.kind)&&room.stockPending?.length&&actor.bot&&active===seat)
    return cue(event.kind==='股票'?'stock':'market','全桌交易')
  if(before&&!before.won&&me.won) return cue('won','梦想实现')
  if(before&&!before.eliminated&&me.eliminated) return cue('lost','精力耗尽')
  if(partnership){
    if(partnership.owner===seat) return cue('proposed','合伙邀请')
    if(partnership.accepted.includes(seat)) return quiet('合伙邀请','你已确认，等待其他合伙人。')
    return cue('partner','合伙邀请')
  }
  if(before&&before.flow!==me.flow&&me.flow!=='逆流'){
    return cue(me.flow==='平流'?'up':before.flow==='逆流'?'back':'down','层级变化')
  }
  if(actor.bot) return quiet('电脑回合',seats[active]+'号位正在'+(event?'处理「'+event.kind+'」':'掷骰')+'，下一位真人行动时我会提醒。')
  if(!event) return callTurn(actor,room.round===1&&active===0,seat)
  if(active!==seat) return quiet('同桌行动',seats[active]+'号位正在处理「'+event.kind+'」。')
  const kind=event.kind
  if(event.draw){
    if(kind==='逆流') return cue(before&&before.flow!=='逆流'?'enterReverse':'reverseDraw','逆流层')
    const draw={保障:'coverDraw',行情:'marketDraw',觉察:'insightDraw',结婚:'meet'}
    return cue(draw[kind]||'inspect',kind==='结婚'?'相遇':kind+'牌')
  }
  if(event.candidate) return cue('marry','伴侣牌')
  if(kind==='结算日'&&event.options?.some(option=>option.name==='结算并掷骰补精力'&&!option.error)) return cue('paydayRoll','结算日')
  if(kind==='结算日'&&me.monthly<0) return cue('loseCash','结算日')
  if(Object.hasOwn(choices,kind)) return cue(choices[kind],kind)
  return quiet('行动提示','请查看牌面，选择你的下一步。')
}
