const fields={角色:'actor',主角:'actor',人物:'actor',形象:'actor',性别:'gender',
  发型:'hair',发长:'hair',头发:'hair',肤色:'skin',皮肤:'skin',职业:'career',工作:'career',梦想:'dream'}
const labels={actor:'角色',gender:'性别',hair:'发型',skin:'肤色',career:'职业',dream:'梦想'}
const digits='零一二三四五六七八九'
const normalized=value=>value.normalize('NFKC').replace(/\s+/gu,'').toLowerCase()
const reject=error=>({changes:{},error})
const maxLength=160

function ordinal(word){
  if(/^\d+$/.test(word)) return Number(word)-1
  const text=word.replaceAll('两','二').replaceAll('〇','零')
  if(/^[零一二三四五六七八九]+$/.test(text)) return Number([...text].map(char=>digits.indexOf(char)).join(''))-1
  const parts=/^(?:([一二三四五六七八九])百)?(?:([一二三四五六七八九]?)十|零)?([一二三四五六七八九]?)$/.exec(text)
  if(!parts) return -1
  const [,hundreds,tens,units]=parts
  return digits.indexOf(hundreds||'零')*100+(tens===undefined?0:digits.indexOf(tens||'一')*10)+digits.indexOf(units||'零')-1
}

function catalog({cast,tones,haircuts,careers,dreams}){
  const groups={actor:cast.map(item=>item[0]),skin:tones.map(item=>item[0]),hair:haircuts,
    career:careers.map(item=>item.name),dream:dreams.map(item=>item.name)}
  const options=Object.entries(groups).flatMap(([key,names])=>names.map((label,index)=>({key,index,label,word:normalized(label)})))
  return {groups,options:options.sort((a,b)=>b.word.length-a.word.length)}
}

function buildChanges(selection,{cast,look}){
  const {gender,actor,skin,hair,career,dream}=selection
  const changes={}
  if(career!==undefined) changes.career=career
  if(dream!==undefined) changes.dream=dream
  if(gender||actor!==undefined||skin!==undefined||hair!==undefined){
    const current=cast.find(person=>person[5]===look.actor)
    let person=current
    if(actor!==undefined) person=cast[actor]
    else if(gender&&current[1][0]!==gender){
      const position=cast.filter(item=>item[1]===current[1]).indexOf(current)
      person=cast.filter(item=>item[1][0]===gender)[position]
    }
    if(!person||gender&&person[1][0]!==gender) return null
    changes.gender=person[1][0]
    changes.look={actor:person[5],skin:skin??(person===current?look.skin:person[3]),hair:hair??(person===current?look.hair:person[2])}
  }
  return changes
}

export function parseProfile(text,context){
  if(typeof text!=='string'||!text.trim()||text.length>maxLength) return reject('请说出角色、职业或梦想。')
  const {cast,look}=context
  const {groups,options}=catalog(context)
  const selection={}
  let pending='',action,ambiguous
  const parts=normalized(text).replace(/^小星[,。]?/,'').split(/[,。.!?;、:]+/u).filter(Boolean)
  for(let rest of parts){
    while(rest){
      const control=/^(?:(打开选角|打开角色选择|打开选择主角|打开主角选择|选择主角|选择角色|选主角|选角色|选角)|(选定主角|确认选角|确定主角|确认选择|确认|确定)|(取消选角|取消|返回|关闭选角))$/.exec(rest)
      if(control){
        if(pending||action) return reject('请一次说一个选角操作。')
        action=control[1]?'open':control[2]?'confirm':'cancel'
        break
      }
      let matches=options.filter(item=>(!pending||item.key===pending)&&rest.startsWith(item.word))
      let key=pending,value,length
      if(matches.length){
        length=matches[0].word.length
        matches=matches.filter(item=>item.word.length===length)
        key=matches[0].key
        value=matches[0].index
        if(key==='skin') length+=/^(?:色)?(?:皮肤|肤色)?/.exec(rest.slice(length))[0].length
      }else{
        const prefix=/^(?:请|帮我|给我|我想要|我想|我要|我的|我|想要|然后|再(?!抽)|选择|选取|选一个|选个|选|换成|换为|改成|改为|设为|切换到|换一个|换个|换|是)/.exec(rest)
        if(prefix){
          rest=rest.slice(prefix[0].length)
          if(!rest) return reject('请说出要选择的内容。')
          continue
        }
        const field=/^(角色|主角|人物|形象|性别|发型|发长|头发|肤色|皮肤|职业|工作|梦想)/.exec(rest)
        if(field&&!pending){
          pending=fields[field[1]]
          rest=rest.slice(field[0].length)
          continue
        }
        const job=/^(?:成为|从事|做|当)(?:一名|一个|个)?/.exec(rest)
        if(job&&(!pending||pending==='career')){
          pending='career'
          rest=rest.slice(job[0].length)
          continue
        }
        const gender=/^([男女])(?:生|性|士|孩|的)?(?:主角|角色|人物)?/.exec(rest)
        const hair=/^(长头发|短头发|齐肩发?|及肩长发|中长发)/.exec(rest)
        const random=/^(?:随机(?:选择|选取|抽取|选|抽|换)?|重新抽取|重抽|再抽)(?:一个|个|一份|份)?(职业|工作|梦想)?/.exec(rest)
        const rank=/^(?:第)?([0-9零〇一二三四五六七八九十百两]+)(?:号位|号|个|位|名|项|种|份)?(?:的)?([男女](?:生|性|士|孩)?)?(角色|主角|人物|形象|发型|发长|肤色|职业|工作|梦想)?/.exec(rest)
        const step=/^([上下])一?(?:个|位|名|项|份)(角色|主角|人物|职业|工作|梦想)?/.exec(rest)
        if(gender){
          if(pending&&pending!=='gender'&&pending!=='actor') return reject('请检查性别和选项名称。')
          key='gender'
          value=gender[1]
          length=gender[0].length
        }else if(hair){
          key='hair'
          value=hair[1]==='短头发'?0:hair[1]==='长头发'?2:1
          length=hair[0].length
        }else if(random){
          key=fields[random[1]]||pending
          if(key!=='career'&&key!=='dream') return reject('请说明要重抽职业还是梦想。')
          value=-1
          length=random[0].length
        }else if(rank||step){
          const match=rank||step
          key=fields[rank?rank[3]:step[2]]||pending||'actor'
          const sex=rank?.[2]?.[0]||selection.gender
          if(!groups[key]||rank?.[2]&&key!=='actor') return reject('请检查序号对应的选项。')
          const indexes=groups[key].map((_,index)=>index).filter(index=>key!=='actor'||!sex||cast[index][1][0]===sex)
          const current=key==='actor'?cast.findIndex(person=>person[5]===look.actor):look[key]??context[key]
          const position=rank?ordinal(rank[1]):(indexes.indexOf(current)+(step[1]==='上'?-1:1)+indexes.length)%indexes.length
          value=indexes[position]
          if(value===undefined) return reject(labels[key]+'序号应在 1 到 '+indexes.length+' 之间。')
          length=match[0].length
        }else{
          const keyword=rest.split(/(?=职业|工作|梦想|发型|肤色|角色|主角)/u)[0]
          if(keyword.length>=2) matches=options.filter(item=>(!pending||item.key===pending)&&item.word.includes(keyword))
          if(!matches.length) return reject('没找到对应的'+(labels[pending]||'选项')+'，请说完整名称或序号。')
          key=matches[0].key
          value=matches[0].index
          length=keyword.length
        }
      }
      if(pending&&key!==pending&&key!=='gender') return reject('请检查'+labels[pending]+'的选择。')
      if(key in selection||ambiguous?.some(item=>item.key===key)) return reject('一次只能选择一个'+labels[key]+'。')
      if(matches.length>1){
        if(ambiguous) return reject('有多项重名，请分开选择。')
        ambiguous=matches
      }else selection[key]=value
      pending=''
      rest=rest.slice(length)
    }
  }
  if(pending) return reject('请说出'+labels[pending]+'名称。')
  if(action==='cancel'&&(ambiguous||Object.keys(selection).length)) return reject('请单独说“取消选角”。')
  if(ambiguous){
    const alternatives=ambiguous.map(({key,index,label})=>({label,changes:buildChanges({...selection,[key]:index},context)}))
      .filter(item=>item.changes)
    return alternatives.length?{changes:{},alternatives}:reject('没有符合条件的选项。')
  }
  const changes=buildChanges(selection,context)
  if(!changes) return reject('角色和性别不一致，请重新选择。')
  if(!action&&!Object.keys(changes).length) return reject('请说出角色、职业或梦想。')
  return action?{action,changes}:{changes}
}
