const palette=['#ffd281','#84bdff','#f495bf','#bd9aff','#ff927a','#aeb9ff']
const routes=[
  {name:'平流',radius:300,hue:'#ffcd80'},
  {name:'普通',radius:214,hue:'#8ad8ff'},
  {name:'逆流',radius:128,hue:'#ff9088'}
]
const escapeText=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const round=value=>Math.round(value*10)/10
const coords=(radius,angle)=>[round(radius*Math.sin(angle*Math.PI/180)),round(-radius*Math.cos(angle*Math.PI/180))]
const placed=player=>!player.left&&!player.eliminated
const star='M0-24Q3-3 21 0Q3 3 0 24Q-3 3-21 0Q-3-3 0-24Z'
function compass(direction){
  return `<g fill="none" stroke="#efc886">
    <circle r="63" stroke-dasharray="1.6 6.65" stroke-width="6" opacity=".55"/>
    <circle r="52" opacity=".36"/>
    <path d="M0-48 9-9 40 0 9 9 0 48-9 9-40 0-9-9Z" fill="#ffe6b3" fill-opacity=".25"/>
    <g transform="rotate(${direction})"><path d="M0-80 9 0 0 39-9 0Z" fill="#9e6c42"/>
    <path d="M0-80V0H-9Z" fill="#fff5cd"/></g>
    <circle r="9" fill="#171529" stroke-width="3"/>
  </g>`
}
const mapLabels={起点:'Start',机会:'Chance',觉察:'Reflect',结算日:'Payday',慈善:'Give',结婚:'Marry',精力补给:'Rest',行情:'Market',逆流入口:'Setback',生子:'Child',梦想:'Dream',逆流:'Risk',重启:'Restart'}
function cellMark(name,radius,angle,target,small){
  const focus=name==='梦想'
  const important=focus||name==='结算日'||name==='逆流入口'||name==='重启'
  const point=coords(radius,angle)
  if(small){
    if(focus) return `<path transform="translate(${point}) scale(${target?.93:.64})" d="${star}" fill="${target?'#fff8d6':'#ffc573'}"/>`
    return `<circle cx="${point[0]}" cy="${point[1]}" r="${important?7:4}" fill="${name==='逆流入口'?'#ff988b':'currentColor'}" opacity="${important?1:.64}"/>`
  }
  const [first,second]=name.length>3?[name.slice(0,2),name.slice(2)]:[name,'']
  const color=target?'#211526':name==='逆流入口'?'#ffa19a':focus?'#ffd48f':'currentColor'
  return `<g transform="translate(${point})" fill="${color}" font-weight="${important?650:500}">
    ${target?'<rect x="-26" y="-18" width="52" height="36" rx="12" fill="#ffda95"/>':''}
    <text class="tile-en" translate="no" y="4" font-size="12">${escapeText(mapLabels[name]??name)}</text>
    <text class="tile-zh" translate="no" y="${second?-2:6}" font-size="${name.length===3?15.8:17}">${escapeText(first)}</text>
    ${second?`<text class="tile-zh" translate="no" y="16" font-size="17">${escapeText(second)}</text>`:''}
  </g>`
}
function marker(group,seat,active,radius,angle,small){
  const own=group.some(p=>p.seat===seat),acting=group.some(p=>p.seat===active)
  const count=group.length
  const offset=small?0:29
  const point=coords(radius+offset,angle)
  const size=small?24:13
  const badges=group.map((p,index)=>{
    const pos=small?0:(index%3-(Math.min(3,count-Math.floor(index/3)*3)-1)/2)*(count>1?18:0)
    const row=small||count<=3?0:Math.floor(index/3)*18-9
    const badge=count>1?9:size
    const token=small?(count===1?`<circle r="${own?13:16}" fill="${palette[p.seat]}"/>`:
      `<circle r="21" pathLength="100" transform="rotate(${index*360/count-90})" fill="none" stroke="${palette[p.seat]}" stroke-width="9" stroke-dasharray="${100/count-1} 100"/>`):
      `<circle r="${badge}" fill="${palette[p.seat]}" stroke="${p.seat===seat?'white':'#151525'}" stroke-width="1.6"/>
      <text y=".36em" fill="#0a1025" font-size="${badge*1.35}" font-weight="750">${p.seat+1}</text>`
    return `<g data-seat="${p.seat}" data-pos="${p.flow}:${p.position}" transform="translate(${pos} ${row})">${token}</g>`
  }).join('')
  return `<g transform="translate(${point})">
    ${small?`<circle r="27" fill="#0b1127" stroke="${own?'#fff':'#1b2037'}" stroke-width="${own?5:2}"/>`:''}
    ${badges}
    ${count>1&&small?`<text y="11" font-size="32" fill="white" font-weight="700">${count}</text>`:''}
    ${acting?`<path d="M-11 0H11L0 13Z" transform="rotate(${angle}) translate(0 -${small?45:32})" fill="#ffd079" stroke="#533927" stroke-width="1.5"/>`:''}
  </g>`
}
function drawing(room,seat,small){
  const viewer=room.players.find(person=>person.seat===seat)
  const active=room.players.find(person=>person.seat===room.active)
  const dream=room.dreams?.[viewer?.dream]?.position??room.tracks.平流.indexOf('梦想')
  const describe=person=>person?`${person.seat+1}号，${person.flow}层第 ${person.position+1} 格`:''
  const layers=[],markers=[]
  for(const {name,hue,radius} of routes){
    const track=room.tracks[name],step=360/track.length
    const here=room.players.filter(person=>placed(person)&&person.flow===name)
    const cells=track.map((tile,index)=>{
      const angle=step*index
      const people=here.filter(person=>person.position===index)
      const target=name==='平流'&&index===dream
      if(people.length) markers.push(marker(people,seat,room.active,radius,angle,small))
      const accent=people.some(person=>person.seat===seat)
      return `<g><title>${name}层 · 第 ${index+1} 格 · ${escapeText(tile)}</title>
        ${!small&&accent?`<circle cx="${coords(radius,angle)[0]}" cy="${coords(radius,angle)[1]}" r="26" stroke="#fff" fill="#ffffff12" stroke-width="1.7"/>`:''}
        ${cellMark(tile,radius,angle,target,small)}</g>`
    }).join('')
    layers.push(`<g color="${hue}">
      <circle r="${radius}" stroke="currentColor" fill="none" pathLength="${track.length}" stroke-width="${small?16:65}"
        stroke-dasharray=".94 .06" stroke-dashoffset=".47" opacity="${small?.24:name===viewer?.flow?.17:.085}"/>
      <circle r="${small?radius:radius-34}" fill="none" stroke="currentColor" stroke-width="${small?3:1}" opacity=".58"/>
      ${cells}</g>`)
  }
  return `<svg class="orbit-drawing" xmlns="http://www.w3.org/2000/svg" viewBox="-360 -360 720 720" role="img" text-anchor="middle" aria-label="全局地图，指针指向你的梦想。我是${describe(viewer)}。当前行动者${describe(active)}">
    <circle r="343" fill="#0d1228" stroke="#efcc8644" stroke-width="2"/>
    <circle r="337" fill="none" stroke="#efcc86" stroke-width="5" stroke-dasharray="1 13.1" opacity=".48"/>
    ${layers.join('')}${compass(dream*360/room.tracks.平流.length)}${markers.join('')}</svg>`
}
export function miniMap(room,seat){
  return `<button type="button" class="mini-map" data-do="map" aria-label="展开全局地图，白圈代表我，金色三角代表行动者">
    <span class="map-head">全局地图<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3H8M12 3H17V8M17 12V17H12M8 17H3V12"/></svg></span>
    ${drawing(room,seat,true)}
    <span class="map-counts">${routes.map(({name,hue})=>`<span style="color:${hue}">${name}<b>${room.players.filter(person=>placed(person)&&person.flow===name).length}</b></span>`).join('')}</span>
  </button>`
}
export function board(room,seat){
  const players=room.players.filter(placed).map(person=>{
    const color=routes.find(layer=>layer.name===person.flow).hue
    const own=person.seat===seat,acting=person.seat===room.active
    return `<div class="map-person" style="--seat:${palette[person.seat]};--track:${color}">
      <b>${person.seat+1}</b><span>${own?'我 · ':''}<bdi${person.bot?'':' translate="no"'}>${escapeText(person.name)}</bdi>${acting?' ▾':''}</span>
      <small>${person.flow}层 · ${person.position+1} 格 · ${escapeText(room.tracks[person.flow][person.position])}</small></div>`
  }).join('')
  return `${drawing(room,seat,false)}<div class="map-people">${players}</div>`
}
