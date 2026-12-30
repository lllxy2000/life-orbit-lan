const cast=[
 ['林晚','女士',1,1,'#9c523466',0],['小夏','女士',0,2,'#3c75af76',1],['知遥','女士',2,4,'#9a382f73',2],
 ['诗禾','女士',2,0,'#be456871',6],['云舒','女士',1,3,'#a888ec77',7],['麦子','女士',0,5,'#d18a367d',8],
 ['江屿','男士',0,3,'#5b699883',3],['阿远','男士',1,5,'#9e673876',4],['陆辰','男士',2,0,'#86517b77',5],
 ['启明','男士',0,2,'#7799c984',9],['向阳','男士',1,1,'#474fb68c',10],['山野','男士',2,4,'#b6633780',11]
]
const tones=[['浅瓷','#ffdabf',0],['杏仁','#f0b589',.19],['暖蜜','#d69061',.38],['小麦','#b96e44',.56],['栗棕','#915032',.78],['深棕','#653622',1]]
const haircuts=['短发','及肩发','长发']

export {cast,tones,haircuts}

export function likeness({actor,hair,skin}){
  const base='/media/actors/'+actor+hair
  return '<span class="portrait" style="--mix:'+tones[skin][2]+'"><img alt="" src="'+base+'a.webp"><img alt="" src="'+base+'b.webp"></span>'
}
export function openCast(look,commit,controls){
  const panel=document.createElement('dialog')
  panel.className='casting'
  panel.setAttribute('aria-labelledby','heroTitle')
  panel.innerHTML=`<div id="scene">
<button type="button" id="cancel-cast" aria-label="关闭选角">×</button>
<div class="casting-grid">
<section class="preview" aria-label="主角形象">
<canvas class="skyline" aria-hidden="true"></canvas>
<svg id="plinth" viewBox="0 0 700 170" aria-hidden="true">
<defs>
 <radialGradient id="light"><stop stop-color="#fff3ce"/><stop offset=".25" stop-color="#ffbe6b" stop-opacity=".52"/><stop offset="1" stop-color="#ffb445" stop-opacity="0"/></radialGradient>
 <linearGradient id="projection" x1="0" x2="0" y1="1" y2="0"><stop stop-color="#f7c277" stop-opacity=".51"/><stop offset="1" stop-color="#efbc6a" stop-opacity="0"/></linearGradient>
 <linearGradient id="trim"><stop stop-color="#8b602d"/><stop offset=".21" stop-color="#ffe4a6"/><stop offset=".35" stop-color="#a25330"/><stop offset=".5" stop-color="#fff4cf"/><stop offset=".68" stop-color="#bc8542"/><stop offset=".86" stop-color="#ffe4a3"/><stop offset="1" stop-color="#865b22"/></linearGradient>
</defs>
<ellipse cx="350" cy="108" rx="345" ry="56" fill="url(#light)" opacity=".36"/>
<path fill="#150f1f" stroke="url(#trim)" stroke-width="2" d="M96 83v13a254 42 0 0 0 508 0V83Z"/>
<ellipse cx="350" cy="88" rx="254" ry="41" fill="none" stroke="url(#trim)" stroke-width="4"/>
<ellipse cx="350" cy="82" rx="257" ry="42" fill="#161628" stroke="url(#trim)" stroke-width="2"/>
<ellipse cx="350" cy="81" rx="243" ry="38" fill="none" stroke="#e2a758" stroke-dasharray="1 7" stroke-width="4"/>
<ellipse cx="350" cy="81" rx="218" ry="35" fill="#49352d" stroke="#ffcd75" stroke-width="1.5"/>
<ellipse cx="350" cy="82" rx="205" ry="33" fill="url(#light)"/>
<path d="M143-45H557L541 85Q350 141 159 85Z" fill="url(#projection)"/>
<ellipse cx="350" cy="84" rx="310" ry="51" stroke="#ffd278" stroke-opacity=".68" fill="none"/>
<path d="M338 131l12-8 12 8-12 11Z" stroke="#ffe3a7" fill="#423025"/>
<path d="M344 131l6-6 6 6-6 6Z" fill="#ffe6ac"/>
</svg>
<div class="hologram"><div class="portrait" id="actor"></div></div>
<div class="caption">
<button type="button" id="prev" aria-label="上一位主角"><svg viewBox="0 0 24 24"><path d="M16 4l-8 8 8 8"/></svg></button>
<output aria-live="polite"><h2 id="actor-name"></h2><small id="details"></small></output>
<button type="button" id="next" aria-label="下一位主角"><svg viewBox="0 0 24 24"><path d="M8 4l8 8-8 8"/></svg></button>
</div>
</section>
<section class="choices">
<div class="title"><h2 id="heroTitle">选择主角</h2><i class="ornament"></i></div>
<div id="cast-commands"></div>
<div id="cast" role="group" aria-labelledby="heroTitle"></div>
<div class="group"><h3 id="skinTitle">肤色<output id="colorName"></output></h3><div role="group" id="skin" aria-labelledby="skinTitle"></div></div>
<div class="group"><h3 id="hairTitle">发长</h3><div role="group" id="hair" aria-labelledby="hairTitle"></div></div>
<button type="button" id="confirm-cast" class="primary full">选定主角</button>
</section></div></div>`
  document.body.append(panel)
  const el=id=>panel.querySelector('#'+id)
  let selected=cast.findIndex(person=>person[5]===look.actor)
  let {skin,hair}=look
  let changedSkin=skin!==cast[selected][3],changedHair=hair!==cast[selected][2]
  function drawPortrait(container,index,cut,tone){
   const key=String(cast[index][5])+cut
   if(container.dataset.key!==key){
    container.dataset.key=key
    container.replaceChildren(...['a','b'].map(suffix=>{
     const img=new Image()
     img.alt=''
     img.src='/media/actors/'+key+suffix+'.webp'
     return img
    }))
   }
   container.style.setProperty('--mix',tones[tone][2])
  }
  function setSelection(id,index){
   el(id).querySelectorAll('button').forEach((button,i)=>button.setAttribute('aria-pressed',String(index===i)))
  }
  function refresh(){
   const [name,gender]=cast[selected]
   const actor=el('actor')
   const update=actor.dataset.key!==String(cast[selected][5])+hair
   drawPortrait(actor,selected,hair,skin)
   if(update){
    actor.classList.remove('shimmer')
    void actor.offsetWidth
    actor.classList.add('shimmer')
   }
   el('cast').querySelectorAll('button').forEach((button,i)=>{
    const [, ,length,tone]=cast[i]
    drawPortrait(button.firstElementChild,i,changedHair?hair:length,changedSkin?skin:tone)
   })
   el('actor-name').textContent=name
   el('details').textContent=[gender,tones[skin][0],haircuts[hair]].join(' · ')
   el('colorName').textContent=tones[skin][0]
   setSelection('cast',selected)
   setSelection('hair',hair)
   setSelection('skin',skin)
  }
  function choose(index){
   selected=index
   if(!changedSkin)skin=cast[index][3]
   if(!changedHair)hair=cast[index][2]
   refresh()
  }
  function option(id,cls,action){
   const b=document.createElement('button')
   b.type='button'
   b.className=cls
   b.addEventListener('click',action)
   el(id).append(b)
   return b
  }
  cast.forEach(([name,gender,cut,tone,shade],index)=>{
   if(index===0||gender!==cast[index-1][1]){
    const category=document.createElement('span')
    category.className='category'
    category.textContent=gender
    el('cast').append(category)
   }
   const b=option('cast','person',()=>choose(index))
   b.setAttribute('aria-label',name+'，'+gender)
   b.style.setProperty('--shade',shade)
   b.innerHTML='<span class="portrait"></span><b>'+name+'</b>'
  })
  tones.forEach(([name,color],i)=>{
   const b=option('skin','tint',()=>{changedSkin=true;skin=i;refresh()})
   b.style.setProperty('--tone',color)
   b.style.setProperty('--mark',i>2?'#ffefd1':'#522514')
   b.title=name
   b.setAttribute('aria-label',name)
  })
  haircuts.forEach((name,i)=>{
   option('hair','length',()=>{changedHair=true;hair=i;refresh()}).textContent=name
  })
  el('prev').onclick=()=>choose((selected+cast.length-1)%cast.length)
  el('next').onclick=()=>choose((selected+1)%cast.length)
  function orbits(){
   const c=panel.querySelector('.skyline'),p=c.getContext('2d')
   const w=c.clientWidth,h=c.clientHeight
   const d=Math.min(2,devicePixelRatio||1)
   c.width=w*d;c.height=h*d
   p.scale(d,d)
   const cx=w/2,cy=h*.412,r=Math.min(w*.392,h*.374)
   let seed=304
   const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296)
   for(let j=0;j<3;j++){
    p.beginPath()
    p.strokeStyle=['#ffdfa859','#fff6c878','#ffdcaf48'][j]
    p.arc(cx,cy,r*(1+.038*j),.735*Math.PI,2.265*Math.PI)
    p.stroke()
   }
   for(let k=-38;k<=38;k++){
    const t=k*Math.PI/50
    const x=cx+Math.sin(t)*r*1.038,y=cy-Math.cos(t)*r*1.038
    p.beginPath();p.moveTo(x,y)
    const length=k%5?r*.014:r*.041
    p.lineTo(x+length*Math.sin(t),y-length*Math.cos(t))
    p.strokeStyle=k%5?'#fff8d377':'#ffebbccd'
    p.stroke()
   }
   p.globalCompositeOperation='lighter'
   for(let j=0;j<395;j++){
    const x=rnd()*w,y=rnd()*h*.841
    const size=rnd()*1.775+.3
    p.fillStyle='rgba(255,202,131,'+(.23+rnd()*.63)+')'
    p.fillRect(x,y,size,size)
    if(j%7===1){
     const halo=p.createRadialGradient(x,y,0,x,y,size*7)
     halo.addColorStop(0,'#ffcb8770');halo.addColorStop(1,'#ffcf6a00')
     p.fillStyle=halo;p.fillRect(x-16,y-16,32,32)
    }
   }
  }
  
  const observer=new ResizeObserver(orbits)
  observer.observe(panel.querySelector('.preview'))
  const pending={}
  const selection=()=>({...pending,gender:cast[selected][1][0],look:{actor:cast[selected][5],skin,hair}})
  function preview(changes){
    if(changes.career!==undefined) pending.career=changes.career
    if(changes.dream!==undefined) pending.dream=changes.dream
    if(!changes.look) return
    selected=cast.findIndex(person=>person[5]===changes.look.actor)
    skin=changes.look.skin
    hair=changes.look.hair
    changedSkin=skin!==cast[selected][3]
    changedHair=hair!==cast[selected][2]
    refresh()
  }
  el('cancel-cast').onclick=()=>panel.close()
  el('confirm-cast').onclick=()=>{
    panel.close()
    commit(cast[selected][1][0],{actor:cast[selected][5],skin,hair},pending)
  }
  panel.addEventListener('close',()=>{
    observer.disconnect()
    controls?.closed(panel)
    panel.remove()
  },{once:true})
  refresh()
  panel.showModal()
  controls?.opened({panel,field:el('cast-commands'),selection,preview,
    confirm:()=>el('confirm-cast').click(),cancel:()=>panel.close()})
}
