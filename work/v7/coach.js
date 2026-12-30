import {lines,opening,sceneKey,guidance,reminder,ageCue} from './coach.mjs'

const openingMs=35000,speechGapMs=300
const milestoneMs=6000
const field=id=>document.getElementById(id)
const waiting=()=>guidance({phase:'waiting',players:[]})
const introduction=index=>({id:opening[index],topic:'开场介绍 '+(index+1)+' / '+opening.length,text:lines[opening[index]]})

export function createCoach({context,notice,clear=()=>{}}){
  const slides=[]
  let scene='',phase='',cue=waiting(),active=false,finalId='',urgent
  let intro=false,reminded=false,available=false,enabled=true,needsTap=false
  let stopped=false,current='',speakingTimer,silentUntil=0
  let milestone,milestoneTimer,ageId='',recap=false

  function refresh(){
    const strip=field('coach')
    if(!strip) return
    strip.dataset.speaking=String(!!speakingTimer)
    const visible=milestone||cue
    strip.dataset.cue=visible.id
    field('coach-topic').textContent=visible.topic
    field('coach-line').textContent=visible.text
    field('coach-skip').hidden=!intro
    const button=field('coach-sound')
    button.hidden=!available
    needsTap=available&&enabled&&context()?.state!=='running'
    button.setAttribute('aria-pressed',String(enabled))
    button.dataset.active=String(enabled&&!needsTap)
    button.title=button.ariaLabel=needsTap?'点按收听主持提示':enabled?'静音主持提示':'开启主持提示'
    field('coach-mode').textContent=needsTap?'点按收听':enabled?'关闭播报':'开启播报'
  }
  function halt(){
    clearTimeout(speakingTimer)
    speakingTimer=null
    if(current){
      current=''
      clear()
    }
  }
  function endIntro(){
    intro=false
    for(const timer of slides) clearTimeout(timer)
    slides.length=0
  }
  function skip(){
    if(!intro) return
    endIntro()
    halt()
    cue=waiting()
    refresh()
  }
  function showIntro(){
    for(let index=1;index<opening.length;index++){
      slides.push(setTimeout(()=>{
        cue=introduction(index)
        refresh()
      },openingMs*index/opening.length))
    }
    slides.push(setTimeout(skip,openingMs))
  }
  function blocked(){
    return document.hidden||!cue.named&&(performance.now()<silentUntil||
      !!document.querySelector('dialog.life-film[open], [data-dictate][aria-pressed=true]'))
  }
  function endMilestone(){
    clearTimeout(milestoneTimer)
    milestone=null
  }
  function showMilestone(prompt,delay){
    endMilestone()
    milestone=prompt
    milestoneTimer=setTimeout(()=>{
      milestone=null
      refresh()
    },delay)
  }
  function talking(ms){
    if(milestone||cue.named) return
    interrupt(ms)
  }
  function interrupt(ms=0){
    if(milestone&&!document.hidden) return
    ageId=''
    silentUntil=Math.max(silentUntil,performance.now()+ms)
    stopped=true
    if(intro) return skip()
    if(!current) return
    halt()
    refresh()
  }
  function update(room,seat,previous){
    const next=sceneKey(room,seat)
    const online=room.autoGuide===true&&room.presenterState==='online'
    const birthday=ageCue(room,previous)
    if(room.phase==='waiting'||available&&!online||previous&&previous.startedAt!==room.startedAt){
      endMilestone()
      ageId=''
    }
    if(birthday){
      halt()
      ageId=online&&enabled&&!document.hidden?birthday.id:''
      showMilestone(birthday,milestoneMs)
    }
    if(next!==scene){
      const first=!scene
      endIntro()
      if(room.phase!=='playing'||!online||birthday) recap=false
      if((!ageId||current!==ageId)&&!(recap&&current==='recap')) halt()
      scene=next
      phase=room.phase
      active=room.active===seat
      finalId=phase==='finished'?guidance(room,0,previous).id:''
      urgent=reminder(room,seat)
      reminded=false
      intro=first&&phase==='waiting'&&!room.tutorial
      const prompt=intro?introduction(0):guidance(room,seat,previous)
      if(prompt.id==='recap') recap=true
      if(!recap||cue.id!=='recap'||prompt.id||prompt.topic!=='电脑回合') cue=prompt
      stopped=blocked()
    }else if(!available&&online&&room.useRealtime){
      stopped=blocked()
    }else if(available&&!online){
      stopped=true
      halt()
    }
    available=online
    if(intro&&!slides.length&&!['connecting','ready'].includes(room.presenterState)) showIntro()
    refresh()
  }
  function countdown(room,seat,remaining){
    if(milestone||remaining<=0||remaining>10||reminded||!urgent||sceneKey(room,seat)!==scene||blocked()) return
    reminded=true
    if(current!==urgent.id) halt()
    cue=urgent
    stopped=false
    refresh()
  }
  function matches(id){
    if(typeof id!=='string'||!id) return false
    if(intro) return id==='opening'||opening.includes(id)
    if(!Object.hasOwn(lines,id)||opening.includes(id)) return false
    if(phase==='finished') return id===finalId
    if(phase!=='playing'||id.startsWith('final')) return false
    if(id==='recap') return recap
    return !active||id===cue.id||id===urgent?.id
  }
  function accept(id){
    if(!available||!enabled) return false
    const birthday=!!ageId&&id===ageId
    if(!birthday&&(stopped||!matches(id)||id.startsWith('age'))) return false
    if(document.hidden||!birthday&&blocked()){
      interrupt()
      return false
    }
    if(context()?.state!=='running'){
      if(!needsTap) refresh()
      return false
    }
    if(needsTap) refresh()
    if(id!=='recap') recap=false
    if(current&&current!==id) halt()
    if(birthday&&!milestone){
      showMilestone({id,topic:'人生时钟 · '+id.slice(3)+' 岁',text:lines[id]},milestoneMs)
      refresh()
    }else if(!birthday&&milestone){
      endMilestone()
      ageId=''
      refresh()
    }
    current=id
    return true
  }
  function speaking(id){
    if(current!==id||!id) return
    if(milestone&&id===ageId) showMilestone(milestone,speechGapMs*3)
    clearTimeout(speakingTimer)
    const strip=field('coach')
    if(strip) strip.dataset.speaking='true'
    speakingTimer=setTimeout(()=>{
      speakingTimer=null
      const strip=field('coach')
      if(strip) strip.dataset.speaking='false'
    },speechGapMs)
  }
  async function toggle(){
    if(!available) return
    if(enabled&&!needsTap){
      enabled=false
      ageId=''
      stopped=true
      halt()
      return refresh()
    }
    enabled=true
    try{
      const audio=context()
      if(audio?.state!=='running') await audio?.resume()
    }catch{}
    refresh()
    if(needsTap) notice('浏览器无法播放语音，请查看字幕。')
  }
  function reset(){
    endIntro()
    endMilestone()
    ageId=''
    halt()
    scene=phase=finalId=''
    active=available=reminded=stopped=needsTap=recap=false
    urgent=null
    enabled=true
    silentUntil=0
    cue=waiting()
    refresh()
  }
  return {update,skip,toggle,countdown,interrupt,talking,reset,accept,speaking}
}
