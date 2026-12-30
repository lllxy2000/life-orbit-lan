import {likeness} from './cast.js'

const stories={marriage:'结婚',birth:'生子',adoption:'收养',divorce:'离婚'}
const timeoutMs=7500
let activeChapter

function portrait(container,look){
  const {actor,hair,skin}=look||{}
  if(![actor,hair,skin].every(Number.isInteger)||actor<0||actor>11||hair<0||hair>2||skin<0||skin>5){
    container.remove()
    return
  }
  container.addEventListener('error',()=>container.remove(),true)
  container.innerHTML=likeness(look)
}

export function stopChapter(){
  activeChapter?.()
}

export function playChapter(record,person,handoff){
  const moment=record?.moment
  if(!Object.hasOwn(stories,moment)||!person||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  stopChapter()
  if(!window.HTMLDialogElement||document.querySelector('dialog[open]'))return
  const story=stories[moment]
  const dialog=document.createElement('dialog')
  dialog.className='life-film'
  dialog.dataset.moment=moment
  dialog.setAttribute('aria-labelledby','life-player life-age life-title')
  dialog.setAttribute('aria-describedby','life-line')
  dialog.innerHTML=`<video playsinline disablepictureinpicture disableremoteplayback aria-hidden="true"></video>
    <div class="life-player"><span class="life-portrait face"></span><bdi id="life-player"></bdi></div>
    <div class="life-title"><span id="life-age"></span><span id="life-title"></span></div>
    <div id="life-line"><span></span><small></small></div>
    <div class="life-controls">
      <button type="button" class="life-audio" aria-label="过场声音" aria-pressed="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3z"/><path class="life-on" d="M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/><path class="life-off" d="m16 9 6 6m0-6-6 6"/>
        </svg>
      </button>
      <button type="button" class="life-skip" autofocus>跳过<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M2 2v10l7-5zM10 2h1.5v10H10z"/></svg></button>
    </div>
    <div class="life-progress"></div>`
  const find=selector=>dialog.querySelector(selector)
  const video=find('video'),audio=find('.life-audio')
  portrait(find('.life-portrait'),person.look)
  find('#life-player').textContent=person.name
  find('#life-age').textContent=Number.isFinite(record.age)?record.age+' 岁':''
  find('#life-title').textContent=story
  find('#life-line span').textContent=record.line||''
  if(handoff) find('#life-line small').textContent='小星 · '+handoff

  function finish(){
    if(activeChapter!==finish)return
    activeChapter=undefined
    clearTimeout(timeout)
    document.removeEventListener('visibilitychange',finish)
    video.pause()
    video.removeAttribute('src')
    video.load()
    if(dialog.open)dialog.close()
    dialog.remove()
  }
  async function play(){
    try{
      await video.play()
    }catch(error){
      if(activeChapter!==finish)return
      if(error.name!=='NotAllowedError'||video.muted)return finish()
      video.muted=true
      try{await video.play()}catch{finish()}
    }
  }
  video.onvolumechange=()=>audio.setAttribute('aria-pressed',String(!video.muted))
  video.ontimeupdate=()=>{
    dialog.classList.toggle('speaking',video.currentTime>=1.35&&video.currentTime<5.1)
    if(video.duration)find('.life-progress').style.transform='scaleX('+video.currentTime/video.duration+')'
  }
  video.onended=video.onerror=dialog.onclose=dialog.oncancel=find('.life-skip').onclick=finish
  audio.onclick=()=>{
    video.muted=!video.muted
    if(video.paused)play()
  }
  const timeout=setTimeout(finish,timeoutMs)
  activeChapter=finish
  document.addEventListener('visibilitychange',finish)
  document.body.append(dialog)
  try{dialog.showModal()}catch{return finish()}
  video.src='/media/scenes/'+moment+'.mp4'
  play()
}
