import {englishA} from './english-a.js'
import {englishB} from './english-b.js'
import {englishC} from './english-c.js'
import {englishUI} from './english-ui.js'

const glossary={...englishA,...englishB,...englishC,...englishUI}
const han=/[\u3400-\u9fff]/
const punctuation={'。':'. ','，':', ','、':', ','：':': ','；':'. ','！':'! ','？':'? ','「':' “','」':'” ','（':' (','）':') ','　':' '}
let root
function phraseIndex(){
  if(root) return root
  root=new Map()
  for(const [original,translation] of Object.entries(glossary)){
    if(original.includes('{')) continue
    let branch=root
    for(const letter of original){
      if(!branch.has(letter)) branch.set(letter,new Map())
      branch=branch.get(letter)
    }
    branch.text=translation
  }
  return root
}

const seatNumber=value=>'一二三四五六'.indexOf(value)+1
function formatGameText(value){
  return value
    .replace(/时间过得真快呀，一转眼我们就到了(\d+)岁。/g,'Time flies! We’re already $1. ')
    .replace(/一起翻开人生记录，回顾这四十年吧。/g,'Let’s look back on the last forty years together.')
    .replace(/([一二三四五六])号位，轮到你掷骰了。/g,(_,seat)=>'Seat '+seatNumber(seat)+', it’s your turn to roll.')
    .replace(/([一二三四五六])号位正在/g,(_,seat)=>'Seat '+seatNumber(seat)+' is now ')
    .replace(/请([^，。！？]{1,18}?)掷出第一颗骰子。/g,'$1, roll the first die.')
    .replace(/请([^，。！？]{1,18}?)掷骰，开始你的回合。/g,'$1, roll the dice to start your turn.')
    .replace(/请([^，。！？]{1,18}?)掷骰，精力偏低，留意补给。/g,'$1, roll the dice. Your energy is low, so look for a chance to recharge.')
    .replace(/请([^，。！？]{1,18}?)掷骰，可以用银翅膀掷三颗骰子。/g,'$1, it’s your turn. You can use a Silver Wing to roll three dice.')
    .replace(/请([^，。！？]{1,18}?)掷骰，朝梦想格出发。/g,'$1, roll the dice and head for a Dream space.')
    .replace(/请([^，。！？]{1,18}?)掷骰，往重启格走。/g,'$1, roll the dice and head for Restart.')
    .replace(/恭喜([^，。！？]{1,24})登记结婚！从今天起，两个人一起管这本家庭账。/g,'Congratulations, $1! You’re married and now share a household budget. ')
    .replace(/ 掷出 ([0-9 +]+)，落在「([^」]+)」/g,' rolled $1 and landed on $2')
    .replace(/掷出(\d+)点，精力恢复到了(-?\d+)点。/g,' rolled $1 and now has $2 energy. ')
    .replace(/这回合歇一歇，精力回到了(-?\d+)点。/g,' rested this turn and now has $1 energy. ')
    .replace(/现在精力是(-?\d+)点。/g,'you have $1 energy. ')
    .replace(/ 本轮休息，精力 \+(\d+)/g,' rested and gained $1 energy')
    .replace(/，你愿意([^，。！？]{1,22})吗？每月多一笔开销，还要留出精力照顾孩子。/g,', would you choose “$1”? You’ll need to budget for childcare and set aside some energy. ')
    .replace(/。对([^，。！？]{1,22})，你想买、卖还是观望？/g,'. Would you like to buy, sell or hold $1? ')
    .replace(/层 · (?:第 )?(\d+) 格 · /g,'层 · Space $1 · ')
    .replace(/第 (\d+) (?:次钟声|声钟)/g,'Bell $1')
    .replace(/开启 (\d+) 人旅程/g,'Start game · $1 players')
    .replace(/已有 (\d+) 位好友连上这台 Mac/g,'Connected to this Mac: $1')
    .replace(/(\d+) 位真人 · (\d+) 位电脑/g,'Players: $1 · Bots: $2')
    .replace(/(\d+) 类 · (\d+) 项/g,'$1 categories · $2 options')
    .replace(/(\d+) 号玩家的回合/g,'Player $1’s turn')
    .replace(/(\d+) 号玩家/g,'Player $1')
    .replace(/(\d+)号，(普通|逆流|平流)层第 (\d+) 格/g,'Player $1, $2层 · space $3')
    .replace(/(\d+) 号位/g,'Seat $1')
    .replace(/全局 (\d+) 分钟 · 每 5 年 /g,'$1 min · 5 years every ')
    .replace(/¥([\d,]+) 万/g,(_,amount)=>'¥'+(Number(amount.replaceAll(',',''))*10000).toLocaleString('en-US'))
    .replace(/(\d+) 万起/g,(_,amount)=>'¥'+(Number(amount)*10000).toLocaleString('en-US')+'+')
    .replace(/结算 (\d+) 个月现金流/g,(_,n)=>'Payday · '+n+(n==='1'?' month':' months'))
    .replace(/本次落在「(.{1,12}?)」，沿途共 (\d+) 个结算日。月现金流 ([-−+,\d]+) 元。/g,'Landed on $1. Paydays: $2. Monthly cash flow: ¥$3. ')
    .replace(/捐出家庭月总收入的 ([\d.]+)%，获得一枚银翅膀。下次掷骰时可用它换掷三枚骰子。/g,'Donate $1% of household income to earn a Silver Wing. Use it to roll three dice next turn.')
    .replace(/捐出 ([\d,]+) 元/g,'Donate ¥$1')
    .replace(/伴侣带来现金 ([\d,]+) 元，婚后合并收支。/g,'Your partner brings ¥$1. Marriage combines your household finances.')
    .replace(/([^。！？，]{1,40})，这是你 20 岁写在指南针上的方向。/g,'At 20, you set your compass toward $1. ')
    .replace(/你签下了(.{1,40}?)的合同，下一次结算开始计入收益。/g,'You signed the contract for $1. Earnings start on your next payday.')
    .replace(/已付 ([\d,]+) 元考察费。点击牌堆查看项目，再决定是否投资。/g,'Research fee paid: ¥$1. Tap the deck, then decide whether to invest.')
    .replace(/总价 ([\d,]+) 元，首付 ([\d,]+) 元。/g,'Price: ¥$1. Down payment: ¥$2. ')
    .replace(/本人持有的(.{1,12}?)项目月入([+−\d-]+)%，股票分红不变。/g,'Monthly income from $1: $2%. Stock dividends are unchanged.')
    .replace(/已支付 ([\d,]+) 元/g,'Paid ¥$1')
    .replace(/([0-9][0-9,]*) 元/g,'¥$1')
    .replace(/免费 · 剩 (\d+) 次/g,'Free · $1 left')
    .replace(/(\d+) 秒/g,'$1s')
    .replace(/(\d+) 个孩子/g,(_,n)=>n+(n==='1'?' child':' children'))
    .replace(/(\d+) 分钟/g,'$1 min')
    .replace(/(\d+) 岁/g,'Age $1')
    .replace(/(\d+) 点/g,(_,n)=>n+(n==='1'?' point':' points'))
    .replace(/(\d+) 次/g,(_,n)=>n==='1'?'once':n+' times')
    .replace(/(\d+) 手/g,(_,n)=>n+(n==='1'?' lot':' lots'))
    .replace(/(\d+) 格/g,(_,n)=>n+(n==='1'?' space':' spaces'))
    .replace(/(\d+) 人分摊/g,'Split $1 ways')
    .replace(/(\d+) 人/g,'$1 players')
}

function translateParts(value){
  const index=phraseIndex()
  let output=''
  for(let start=0;start<value.length;){
    let node=index,keyEnd=start,text
    for(let end=start;end<value.length;end++){
      node=node.get(value[end])
      if(!node) break
      if(node.text!==undefined){
        keyEnd=end+1
        text=node.text
      }
    }
    if(keyEnd===start){
      const letter=value[start++]
      output+=punctuation[letter]??letter
    }else{
      if(text) output+=' '+text+' '
      start=keyEnd
    }
  }
  return output.replace(/\s+/g,' ').replace(/\s+([,.!?:%)”’])/g,'$1').replace(/([“(]) +/g,'$1')
    .replace(/([.!?])([A-Za-z])/g,'$1 $2').trim()
}

export function toEnglish(value,names=[]){
  if(typeof value!=='string'||!han.test(value)&&!/[「」。，！：？]/.test(value)) return value
  if(value==='等待 ') return 'Waiting for '
  if(value===' 掷骰') return ' to roll'
  if(value===' 的回合') return '’s turn'
  const original=value.trim()
  if(Object.hasOwn(glossary,original)) return value.replace(original,()=>glossary[original])
  const protectedNames=[]
  let source=original
  for(const name of names){
    if(!name||!han.test(name)||!source.includes(name)) continue
    const marker='\u0001'+protectedNames.length+'\u0002'
    protectedNames.push(name)
    source=source.replaceAll(name,marker)
  }
  const text=translateParts(formatGameText(source)).replace(/\u0001(\d+)\u0002/g,(_,index)=>protectedNames[index]??'')
  const joinSpace=/^(就能进入平流层|才能进入平流层|，就能实现)/.test(original)?' ':''
  return value.replace(original,()=>joinSpace+text)
}
