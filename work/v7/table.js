import {showLayerChange} from './stage.js'

const tau=Math.PI*2
const clamp=value=>Math.max(0,Math.min(1,value))
const smooth=value=>{const t=clamp(value);return t*t*(3-2*t)}
const tones={普通:'#8ed5ff',平流:'#ffd28a',逆流:'#ff776c'}
const layers={普通:'平流',平流:'普通'}
const sceneNames={
  普通:{起点:'port',机会:'stair',行情:'chance',结算日:'chance',觉察:'mind',精力补给:'port',慈善:'mind',结婚:'stair',生子:'port',逆流入口:'back'},
  平流:{梦想:'summit',机会:'chance',行情:'chance',结算日:'summit',觉察:'summit',精力补给:'port',慈善:'mind',结婚:'stair',生子:'port',逆流入口:'back'},
  逆流:{逆流:'back',觉察:'mind',精力补给:'port',结算日:'chance',重启:'stair'}
}
const landmarks={
  port:{name:'港湾初晓',footX:.40466,footY:.73295,figure:.24955},
  stair:{name:'云上之门',footX:.41521,footY:.75359,figure:.24654},
  chance:{name:'百业长街',footX:.37347,footY:.74532,figure:.238},
  mind:{name:'时间回廊',footX:.40725,footY:.7512,figure:.24302},
  summit:{name:'云端钟楼',footX:.47544,footY:.7786,figure:.24962},
  back:{name:'风暴断桥',footX:.43436,footY:.60194,figure:.21228}
}
const mixtures=[0,.19,.38,.56,.78,1]
const occupant=(room,seat=room.active)=>room.players.find(person=>person.seat===seat)
const sceneOf=(room,person)=>sceneNames[person.flow][room.tracks[person.flow][person.position]]||'port'
const reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
export function locationTitle(room,seat){
  const actor=occupant(room,seat)
  return actor?landmarks[sceneOf(room,actor)].name:''
}
export function table(room,seat){
  return `<canvas class="flight-table" data-viewer="${seat}" role="img" aria-label="${seat+1} 号玩家 · ${occupant(room,seat)?.flow}层 · ${locationTitle(room,seat)}"></canvas>`
}

function route(room,previous,seat){
  if(previous?.phase!=='playing'||room.phase!=='playing'||previous.startedAt!==room.startedAt) return null
  const from=occupant(previous,seat)
  const landed=occupant(room,seat)
  if(!from||!landed) return null
  const rolling=previous.active===seat&&room.active===seat&&previous.round===room.round&&!previous.event&&!!room.event
  const change=from.flow!==landed.flow
  if(!rolling&&!change) return null
  const track=room.tracks[from.flow]
  const count=rolling?room.dice.reduce((sum,die)=>sum+die,0):0
  const visits=[from]
  for(let i=1;i<=count;i++){
    const position=(from.position+i)%track.length
    visits.push({...from,position})
    if(track[position]==='重启') break
  }
  const steps=visits.length-1
  const lead=steps?from.bot?92:205:0
  const shift=change?from.bot?424:735:0
  const spin=steps?Math.min((from.bot?1310:2880)-shift-lead,steps*(from.bot?215:314)+125):0
  return {from,landed,visits,steps,lead,spin,shift,total:lead+spin+shift}
}
export function travelTime(room,previous,seat=room.active){
  return route(room,previous,seat)?.total||0
}
function scheduleTeeth(audio,plan,start){
  if(!plan?.steps||audio?.state!=='running') return []
  const click=audio.createBuffer(1,Math.ceil(.099*audio.sampleRate),audio.sampleRate)
  const samples=click.getChannelData(0)
  for(let i=0;i<samples.length;i++){
    const t=i/audio.sampleRate
    const snap=(Math.random()-.5)*.75*Math.exp(-450*t)
    const tap=.24*Math.sin(t*1740*tau)*Math.exp(-144*t)
    const lock=t<.019?0:.184*Math.sin((t-.019)*794*tau)*Math.exp(-90*(t-.019))
    samples[i]=(snap+tap+lock+.239*Math.sin(tau*t*131)*Math.exp(-64*t))*Math.min(1,t/.00052)
  }
  return Array.from({length:plan.steps},(_,i)=>{
    const source=audio.createBufferSource()
    source.buffer=click
    source.playbackRate.value=i===plan.steps-1?.83:1+.044*(i%3)
    const gain=audio.createGain()
    gain.gain.value=i===plan.steps-1?.54:.36
    source.connect(gain).connect(audio.destination)
    source.start(start+(plan.lead+plan.spin*(i+.85)/plan.steps)/1000)
    return source
  })
}

const images=new Map()
function load(key){
  if(!images.has(key)){
    if(images.size>=20)images.delete(images.keys().next().value)
    const img=new Image()
    img.src='/media/'+key+'.webp'
    images.set(key,img.decode().then(()=>img).catch(()=>{
      images.delete(key)
      return null
    }))
  }
  return images.get(key)
}
const makeCanvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height})
async function figure(person){
  const {actor,skin,hair}=person.look||{actor:person.gender==='女士'?0:3,skin:1,hair:1}
  const base='actors/'+actor+hair
  const [bright,dark]=await Promise.all([load(base+'a'),load(base+'b')])
  if(!bright||!dark) return bright||dark
  const combined=makeCanvas(288,424)
  const brush=combined.getContext('2d')
  brush.imageSmoothingQuality='high'
  brush.globalAlpha=1-mixtures[skin]
  brush.drawImage(bright,0,0,288,424)
  brush.globalCompositeOperation='lighter'
  brush.globalAlpha=mixtures[skin]
  brush.drawImage(dark,0,0,288,424)
  return combined
}
const sparks=Array.from({length:190},(_,index)=>({
  x:(index*.6194+.721)%1,y:(index*.4337+.081)%1,z:(index*.1877+.347)%1
}))
function lamp(ctx,x,y,w,h,color){
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(w,h)
  const glow=ctx.createRadialGradient(0,0,0,0,0,1)
  glow.addColorStop(0,color)
  glow.addColorStop(.32,color.slice(0,7)+'44')
  glow.addColorStop(1,color.slice(0,7)+'00')
  ctx.fillStyle=glow
  ctx.fillRect(-1,-1,2,2)
  ctx.restore()
}
function line(ctx,x,y,u,v,color,weight=1){
  ctx.strokeStyle=color
  ctx.lineWidth=weight
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()
}
function arc(ctx,x,y,rx,ry,start,end,color,weight=1){
  ctx.strokeStyle=color;ctx.lineWidth=weight
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,start,end);ctx.stroke()
}
function skyDial(ctx,tone,time){
  const x=800,y=371,radius=292
  ctx.save()
  ctx.globalCompositeOperation='lighter'
  lamp(ctx,x,y,476,361,tone+'20')
  for(const r of [radius,radius+8,radius+16])arc(ctx,x,y,r,r,Math.PI,2*Math.PI,tone+'65')
  for(let j=-32;j<=32;j++){
    const a=j*.047,r=radius+(j%5?5:14)
    line(ctx,x+Math.sin(a)*radius,y-Math.cos(a)*radius,x+Math.sin(a)*r,y-Math.cos(a)*r,tone+'85',1.14)
  }
  const a=1.29*Math.sin(time*.22)
  const u=x+300*Math.sin(a),v=y-300*Math.cos(a)
  lamp(ctx,u,v,56,25,tone+'cd')
  line(ctx,u-19,v,u+19,v,'#fff5c5',1.4)
  line(ctx,u,v-9,u,v+9,'#fff5c5',1.4)
  ctx.restore()
}
function projection(ctx,time,tone,progress,impact,fullWidth){
  const radius=Math.max(1450,fullWidth*.63)
  const height=437,center=302
  const pt=(a,dy=0)=>[800+radius*Math.sin(a),center+height*Math.cos(a)+dy]
  for(const [offset,weight,alpha] of [[-54,.85,'44'],[-21,1,'9a'],[-10,1.5,'a9'],[0,2.2,'ff'],[5,.7,'75'],[27,.9,'72'],[45,.7,'4b']]){
    arc(ctx,800,center+offset,radius,height,.48,Math.PI-.48,tone+alpha,weight)
  }
  const span=Math.asin(422/radius)
  for(let i=-162;i<162;i++){
    const a=(i-(progress%1)*54)*span/27
    if(Math.abs(a)>1.085) continue
    const major=i%6===0
    line(ctx,...pt(a,23),...pt(a,major?5:i%3===0?13:17),tone+(major?'cc':'77'),major?2:1)
    if(major){
      const [u,v]=pt(a,-10)
      ctx.fillStyle=tone+'ae';ctx.fillRect(u-1.6,v-1.6,3.2,3.2)
    }
  }
  for(const sign of [-1,1]){
    const a=sign*span
    line(ctx,...pt(a,-21),...pt(a,14),tone,1.2)
    lamp(ctx,...pt(a),72,12,tone+'a1')
  }
  ctx.save()
  ctx.globalCompositeOperation='lighter'
  const glowY=739
  lamp(ctx,800,glowY,393,16,tone+'96')
  lamp(ctx,800,glowY,131,5,'#fffded')
  lamp(ctx,800,glowY,96,45,tone+'a8')
  for(const p of sparks){
    const dx=(p.x-.5)*760
    const endY=678-dx*dx*.00026
    const thickness=.4+1.18*p.z
    line(ctx,800+.092*dx,glowY,800+dx,endY,tone+(p.y<.8?'14':'48'),thickness)
    const lift=(time*(p.z+.5)*.247+p.y)%1
    const y=endY-lift*(54+p.z*316)
    ctx.fillStyle=tone+'87'
    ctx.fillRect(800+dx,y,thickness,thickness+1)
    if(p.y>.92)line(ctx,800+dx,endY,800+dx,y,tone+'1f',1.17)
  }
  if(impact>0){
    ctx.globalAlpha=impact
    lamp(ctx,800,682,426,64,tone+'a2')
    arc(ctx,800,672,415-283*impact,55-36*impact,0,tau,tone,2)
  }
  ctx.restore()
  ctx.fillStyle='#ffedcf'
  ctx.beginPath();ctx.moveTo(800,720);ctx.lineTo(816,745);ctx.lineTo(800,739);ctx.lineTo(784,745);ctx.fill()
}
function distantCity(ctx,far,flow,time,small){
  if(!far||small||!layers[flow]) return
  const above=flow==='普通'
  const x=above?1167:1234,y=(above?178:620)+Math.sin(time)*3
  const width=above?172:132
  const tone=tones[layers[flow]]
  ctx.save()
  ctx.globalAlpha*=above?.9:.71
  lamp(ctx,x,y,width,width*.76,tone+'42')
  ctx.drawImage(far,x-width/2,y-width*.375,width,width*.75)
  lamp(ctx,x,y+width*.24,width*.73,9,tone+'cb')
  for(let i=0;i<29;i++){
    const t=(i+time*.54)%29/29
    const u=x-width*.28-108*t,v=y+width*(above?.24:-.18)+(above?158:-164)*t
    line(ctx,u,v,u+6+t*14,v,tone+'9a',1.56)
  }
  ctx.restore()
}
function weather(ctx,time){
  ctx.save()
  ctx.globalCompositeOperation='lighter'
  const a=-.047-.113*Math.sin(time*1.32)
  ctx.translate(925,202);ctx.rotate(a)
  const gradient=ctx.createLinearGradient(0,0,-548,0)
  gradient.addColorStop(0,'#ffe8bb83');gradient.addColorStop(1,'#ffa57700')
  ctx.fillStyle=gradient
  ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(-512,-65);ctx.lineTo(-512,114);ctx.lineTo(0,10);ctx.fill()
  lamp(ctx,0,0,78,53,'#ffac72b0')
  ctx.restore()
  for(const p of sparks){
    const v=(p.y+time*(.58+p.z))%1
    const x=222+p.x*1220-v*243,y=v*794
    line(ctx,x,y,x-4,y+13,'#c4d0ff38',.9)
  }
}
function platform(ctx,color){
  ctx.fillStyle='#10142b'
  ctx.beginPath();ctx.ellipse(800,606,339,66,0,0,tau);ctx.fill()
  for(const dy of [0,8,24])arc(ctx,800,606+dy,339,66,0,dy?Math.PI:tau,color,2)
  for(let j=-18;j<=18;j++){
    const a=j*.075,x=800+339*Math.sin(a),y=606+66*Math.cos(a)
    line(ctx,x,y+12,x,y+20,color+'c3',2)
  }
}
function renderTile(ctx,scene,subject,color,art,time){
  const tile=art.get(scene)
  if(!tile){platform(ctx,color);return}
  const marker=landmarks[scene]
  const width=scene==='summit'?819:scene==='back'?852:921
  const height=width*.75
  const x=800-width/2,y=(scene==='summit'?379:408)-height/2
  ctx.save()
  ctx.globalAlpha*=.952
  ctx.drawImage(tile,x,y,width,height)
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation='lighter'
  const baseY=y+height*.853
  const beam=baseY-(time*.21%1)*512
  lamp(ctx,800,baseY,370,35,color+'52')
  lamp(ctx,800,beam,287,3,color+'3d')
  for(const p of sparks.slice(32,87)){
    const px=(p.x-.5)*width*.75
    const v=(time*.35+p.y)%1
    ctx.fillStyle=color+'8b'
    ctx.fillRect(800+px,baseY-88*v-34*(px/360)**2,1.35,2)
  }
  ctx.restore()
  if(subject){
    const fx=x+marker.footX*width,fy=y+marker.footY*height
    const h=height*marker.figure,w=h*subject.width/subject.height
    ctx.fillStyle='#1d0f2f88'
    ctx.beginPath();ctx.ellipse(fx,fy,w*.21,h*.031,0,0,tau);ctx.fill()
    ctx.drawImage(subject,fx-.5*w,fy-.967*h,w,h)
  }
  if(scene==='back')weather(ctx,time)
}
function frameAt(actor,plan,elapsed){
  const result={actor,shift:0,spin:0,impact:0,angle:0,scale:1,alpha:1,flip:false}
  if(!plan||elapsed>=plan.total) return result
  const {visits,steps,from,landed,lead,spin,shift}=plan
  const slide=elapsed-lead
  const stage=slide-spin
  if(stage<0&&steps){
    const step=Math.max(0,slide)*steps/spin
    const fraction=step%1
    const position=Math.floor(step)+smooth(fraction/.85)
    const index=Math.round(position)
    result.actor=visits[index]
    result.spin=position
    result.angle=.69*(index-position)
    result.alpha=1-smooth((Math.abs(index-position)-.22)/.28)
    const since=step-index+.15
    result.impact=index>0&&since>=0?Math.exp(-6.61*since):0
  }else if(shift&&stage<shift){
    const t=smooth(stage/shift)
    result.actor=t<.5?visits[steps]:landed
    if(from.flow==='逆流'||landed.flow==='逆流'){
      result.flip=true
      result.angle=t*Math.PI
      result.alpha=1-smooth((Math.min(t,1-t)-.025)/.226)
    }else{
      const lift=Math.sin(t*Math.PI)*(landed.flow==='平流'?1:-1)*(t<.5?1:-1)
      result.scale=1+lift*.36
      result.shift=lift*248
      result.alpha=1-smooth((Math.abs(lift)-.65)/.345)
    }
  }
  return result
}
function renderWorld(ctx,room,art,frame,time){
  const {canvas}=ctx
  const actor=frame.actor
  const flow=actor.flow
  const tone=tones[flow]
  const scene=sceneOf(room,actor)
  const scale=Math.min(canvas.height/1000,canvas.width/1056)
  const width=canvas.width/scale
  const y=Math.max(0,(canvas.height-1000*scale)*.48)
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.setTransform(scale,0,0,scale,canvas.width*.5-800*scale,y)
  ctx.imageSmoothingQuality='medium'
  ctx.lineCap='round'
  ctx.save()
  ctx.globalAlpha=frame.alpha
  skyDial(ctx,tone,time)
  distantCity(ctx,art.get(flow==='普通'?'summit':'port'),flow,time,width<1400)
  ctx.restore()
  projection(ctx,time,tone,frame.spin,frame.impact,width)
  ctx.save()
  if(frame.flip){
    ctx.save()
    ctx.translate(800,586)
    ctx.scale(1,Math.cos(frame.angle))
    ctx.translate(-800,-586)
    ctx.globalAlpha=1-frame.alpha
    platform(ctx,tone)
    ctx.restore()
    lamp(ctx,800,586,560,23,tone+'8a')
  }else{
    const turn=frame.angle
    ctx.translate(800+879*Math.sin(turn),605+frame.shift-274*(1-Math.cos(turn))-5*frame.impact)
    ctx.transform(Math.cos(turn)*frame.scale,-.302*Math.sin(turn),0,frame.scale,0,0)
    ctx.translate(-800,-605)
  }
  if(frame.alpha>0){
    ctx.globalAlpha=frame.alpha
    renderTile(ctx,scene,art.get(actor.seat),tone,art,time)
  }
  ctx.restore()
}
let animation,observer,request
export function orient(room,previous,milliseconds,audioContext){
  cancelAnimationFrame(request)
  observer?.disconnect()
  const canvas=document.querySelector('.flight-table')
  if(!canvas) return
  const seat=Number(canvas.dataset.viewer)
  const actor=occupant(room,seat)
  if(!actor) return
  showLayerChange(room,previous,seat)
  const still=reduced()
  const key=[room.startedAt,seat,actor.flow,actor.position].join('/')
  const now=performance.now()
  const continued=animation?.key===key&&animation.plan&&now-animation.started<animation.plan.total
  if(!continued||still){
    if(animation)for(const source of animation.sounds)source.stop()
    const plan=!still&&milliseconds?route(room,previous,seat):null
    animation={key,plan,started:now,sounds:scheduleTeeth(audioContext,plan,audioContext?.currentTime)}
  }
  const {started,plan}=animation
  const ctx=canvas.getContext('2d')
  const art=new Map()
  let last=-Infinity
  function paint(timestamp){
    if(!canvas.isConnected||observer!==watcher){watcher.disconnect();return}
    const elapsed=timestamp-started
    const moving=plan&&elapsed<plan.total
    if(canvas.width&&canvas.height&&(moving||timestamp-last>=52||last<started+(plan?.total||0))){
      renderWorld(ctx,room,art,frameAt(actor,plan,elapsed),still?0:timestamp/1000)
      last=timestamp
    }
    if(!still)request=requestAnimationFrame(paint)
  }
  function redraw(){
    if(!canvas.isConnected||observer!==watcher)return
    last=-Infinity
    cancelAnimationFrame(request)
    request=requestAnimationFrame(paint)
  }
  function resize(){
    const ratio=Math.min(2,Math.max(devicePixelRatio,1),2752/Math.max(1,canvas.clientWidth))
    const width=Math.round(canvas.clientWidth*ratio)
    const height=Math.round(canvas.clientHeight*ratio)
    if(width===canvas.width&&height===canvas.height&&last!==-Infinity)return
    canvas.width=width;canvas.height=height
    redraw()
  }
  const watcher=new ResizeObserver(resize)
  observer=watcher
  watcher.observe(canvas)
  resize()
  figure(actor).then(img=>{art.set(seat,img);redraw()})
  const current=sceneOf(room,actor)
  for(const id of new Set([current,...Object.keys(landmarks)]))load('tiles/'+id).then(img=>{art.set(id,img);redraw()})
}

