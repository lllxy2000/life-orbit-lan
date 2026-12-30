import {parseProfile} from './profile-commands.mjs'
import {toEnglish} from './english.js'

const fieldNames={character:'角色',avatar:'角色',gender:'性别',hair:'发型',hairstyle:'发型',skin:'肤色',career:'职业',job:'职业',profession:'职业',dream:'梦想',goal:'梦想'}
const genderNames={woman:'女',female:'女',girl:'女',man:'男',male:'男',boy:'男'}
const numbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const ordinals='zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split(' ')
const tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const numberWords=new Set([...numbers,...ordinals,...tens])
const maxLength=160
const randomFields=['职业','梦想']
const cycleFields=[...randomFields,'角色']
const invalid=()=>({changes:{},error:'Say one choice per field, using the name or number shown.'})
const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[’']/g,'').replace(/[-–—]/g,' ').replace(/\s+/g,' ').trim()
const starts=(text,word)=>text===word||text.startsWith(word+' ')

function numberAtStart(text){
  const rank=/^(?:number |#)?(\d+)(?:st|nd|rd|th)?\b/.exec(text)
  if(rank) return {index:Number(rank[1]),length:rank[0].length}
  const words=text.split(' ')
  let position=words[0]==='number'?1:0
  let index=0
  if(words[position]==='one'&&words[position+1]==='hundred'){
    index=100
    position+=2
    if(words[position]==='and'&&numberWords.has(words[position+1])) position++
  }
  const tensDigit=tens.indexOf(words[position]?.replace(/ieth$/,'y'))
  if(tensDigit>1){
    index+=tensDigit*10
    position++
  }
  const units=Math.max(numbers.indexOf(words[position]),ordinals.indexOf(words[position]))
  if(units>=0&&(tensDigit<2||units<10)){
    index+=units
    position++
  }else if(!index) return
  return {index,length:words.slice(0,position).join(' ').length}
}

function spokenOptions(context){
  const options=[]
  function add(name,word,group){
    const label=toEnglish(name)
    const phrase=normalize(label)
    if(phrase) options.push({phrase,label,word,group})
  }
  for(const [name] of context.cast) add(name,name,'角色')
  context.haircuts.forEach((name,index)=>add(name,'发型第'+(index+1)+'项','发型'))
  context.tones.forEach(([name],index)=>add(name,'肤色第'+(index+1)+'项','肤色'))
  for(const [field,items] of [['职业',context.careers],['梦想',context.dreams]]){
    items.forEach(({name},index)=>add(name,field+'第'+(index+1)+'项',field))
  }
  return options.sort((a,b)=>b.phrase.length-a.phrase.length)
}

export function parseEnglishProfile(text,context){
  if(typeof text!=='string'||!text.trim()||text.length>maxLength||/-\d/.test(text)) return invalid()
  const options=spokenOptions(context)
  const command=[]
  let field='',alternatives
  const parts=normalize(text).replace(/^(?:hey )?(?:star|xiaoxing|xiao xing)\b/,'').split(/[,.!?:;，。！？：；]+/).map(part=>part.trim()).filter(Boolean)
  for(let rest of parts){
    while(rest){
      const option=options.find(item=>(!field||item.group===field)&&starts(rest,item.phrase))
      const prefix=/^(?:please|help me|i want to be|i want|id like to be|id like|i am|im|choose|pick|select|go with|change to|switch to|set|as|the|a|an|my|to|is|with|then|and)\b/.exec(rest)
      const action=/^(?:(open|show) (?:the )?(?:character|avatar)(?: selection| picker)?|(confirm|done|save|choose$)(?: (?:my )?(?:character|avatar|selection|choice))?|(cancel|close|back)(?: (?:character|avatar)(?: selection)?)?)$/.exec(rest)
      const random=/^(?:re ?draw|re ?roll|random(?:ize)?|shuffle)(?: (?:a |my )?(career|job|profession|dream|goal))?\b/.exec(rest)
      const gender=/^(female|male|woman|man|girl|boy)(?: character| avatar)?\b/.exec(rest)
      const type=/^(skin(?: tone| color)?|hair(?: length| style)?|hairstyle|gender|character|avatar|job|career|profession|dream|goal)\b/.exec(rest)
      const step=/^(next|previous)(?: (character|avatar|career|job|dream|goal))?\b/.exec(rest)
      const number=numberAtStart(rest)
      let word='',length
      if(option){
        word=option.word
        length=option.phrase.length
        if(option.group==='肤色') length+=/^ skin(?: tone)?\b/.exec(rest.slice(length))?.[0].length||0
        if(option.group==='发型') length+=/^ hair\b/.exec(rest.slice(length))?.[0].length||0
      }else if(action){
        if(field) return invalid()
        word=action[1]?'打开选角':action[2]?'确认':'取消'
        length=action[0].length
      }else if(prefix){
        rest=rest.slice(prefix[0].length).trim()
        if(!rest) return invalid()
        continue
      }else if(gender){
        if(field&&field!=='角色'&&field!=='性别') return invalid()
        word=genderNames[gender[1]]
        length=gender[0].length
      }else if(type){
        if(field) return invalid()
        field=fieldNames[type[1].split(' ')[0]]
        rest=rest.slice(type[0].length).trim()
        continue
      }else if(random){
        const key=fieldNames[random[1]]||field
        if(!randomFields.includes(key)||field&&field!==key) return invalid()
        word='重抽'+key
        length=random[0].length
      }else if(step){
        const key=fieldNames[step[2]]||field||'角色'
        if(field&&field!==key||!cycleFields.includes(key)) return invalid()
        word=(step[1]==='next'?'下一个':'上一个')+key
        length=step[0].length
      }else if(number){
        const suffix=/^(?: (female|male|woman|man|girl|boy)\b)?(?: (character|avatar|career|job|dream|goal|hair|skin)\b)?/.exec(rest.slice(number.length))
        const key=fieldNames[suffix[2]]||field||'角色'
        if(field&&field!==key||key==='性别'||suffix[1]&&key!=='角色') return invalid()
        word='第'+number.index+'个'+(genderNames[suffix[1]]||'')+key
        length=number.length+suffix[0].length
      }else if(rest==='medium hair'||rest==='medium'){
        if(field&&field!=='发型') return invalid()
        word='及肩发'
        length=rest.length
      }else{
        if(!field||rest.length<3||alternatives||/^(?:the|and|with|for|not)$/.test(rest)) return invalid()
        const matches=options.filter(item=>item.group===field&&(' '+item.phrase+' ').includes(' '+rest+' '))
        if(!matches.length) return invalid()
        if(matches.length>1) alternatives={at:command.length,matches}
        word=matches[0].word
        length=rest.length
      }
      field=''
      command.push(word)
      rest=rest.slice(length).trim()
    }
  }
  if(field||!command.length) return invalid()
  const result=parseProfile(command.join('，'),context)
  if(result.error) return invalid()
  if(!alternatives) return result
  const choices=[]
  for(const {label,word} of alternatives.matches){
    command[alternatives.at]=word
    const choice=parseProfile(command.join('，'),context)
    if(!choice.error) choices.push({label,changes:choice.changes})
  }
  return choices.length?{changes:{},alternatives:choices}:invalid()
}
