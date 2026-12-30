let sequence=0
const star='M0 -10 Q1 -1 7 0 Q1 1 0 10 Q-1 1 -7 0 Q-1 -1 0 -10Z'
const corner=`<path d="M15 59V25L25 15H59M20 55V31L31 20H55M23 44l22-22m-18 28 24-24M15 68l5-6-5-6m53-41-6 5-6-5"/>
  <path d="M17 17l9 1-7 8Zm5 5 18 4-7 7-7 7Z" fill="currentColor" stroke="none"/>
  <path d="M60 25H35l-10 10v25m5-19q0-11 11-11" stroke-width=".9"/>
  <path d="${star}" fill="currentColor" stroke="none" transform="translate(45 45) scale(.83)"/>
  <circle cx="34" cy="55" r="1.6" fill="currentColor"/><circle cx="55" cy="34" r="1.6" fill="currentColor"/>`
const corners=['translate(0 0)','translate(216 0) scale(-1 1)','translate(0 300) scale(1 -1)','translate(216 300) scale(-1)']
  .map(transform=>`<g transform="${transform}">${corner}</g>`).join('')
const marks=Array.from({length:36},(_,index)=>{
  const radius=index%3===0?77:69
  return `<path transform="rotate(${index*10})" d="M-2 -57L0 -${radius} 2 -57Z"/>`
}).join('')
const sunrise=`<path stroke="none" fill="currentColor" d="M-22 6a22 22 0 0 1 44 0Z"/>
  <path d="M-40 8h80M-34 15h68M-23 22h46M-10 29h20" stroke-width="3"/>
  <g transform="translate(0 6)" stroke-width="2.8">${Array.from({length:11},(_,index)=>
    `<path transform="rotate(${index*15-75})" d="M0 -28V-${index%2===0?36:43}"/>`).join('')}</g>`
const emblems={
  机会:sunrise,
  保障:'<path d="M0-38Q17-26 32-25V-3Q31 23 0 40Q-31 23-32-3V-25Q-17-26 0-38Z" fill="currentColor" fill-opacity=".12"/><path d="M0-29Q12-21 24-19V-4Q24 16 0 31Q-24 16-24-4V-19Q-12-21 0-29Z" stroke-width="1.5"/><path d="M-13 0L-4 10 14-10" stroke-width="5"/>',
  股票:'<path d="M-24-27V-14M-24 13V32M0-34V-24M0 5V21M24-40V-21M24-3V12"/><path d="M-31-14h14v27h-14ZM-7-24H7V5H-7ZM17-21h14v18H17Z" fill="currentColor" fill-opacity=".35"/>',
  结婚:'<circle cx="-14" cy="4" r="22"/><circle cx="14" cy="4" r="22"/><path d="M-12-28 0-39 12-28 0-16Z"/>',
  生子:'<path d="M0 32V-5M0 5Q-32 4-35-24Q-5-26 0 5ZM0-5Q35-4 36-34Q4-35 0-5Z"/>',
  慈善:'<path d="M0 30C-9 23-40 2-36-18Q-30-42 0-22Q30-42 36-18C40 2 9 23 0 30Z"/>',
  精力补给:'<path d="M9-39-25 5H0L-10 40 26-7H2Z"/>',
  结算日:'<circle r="35"/><path d="M-14-18 0 0 14-18M0 0V22M-16 0H16M-16 10H16"/>',
  梦想:'<path d="M0-40 10-10 39 0 10 10 0 40-10 10-39 0-10-10Z"/>',
  觉察:`<path d="M-42 0Q0-43 42 0Q0 43-42 0ZM-24-18Q0-35 24-18M-24 18Q0 35 24 18"/>
    <circle r="17"/><path fill="currentColor" stroke="none" transform="scale(1.2)" d="${star}"/>
    <path d="M0-32v-7M-14-29l-2-6M14-29l2-6M0 32v7M-14 29l-2 6M14 29l2 6"/>`,
  逆流:`<path d="M-39 9C-17 5-22-25 3-29C22-32 33-21 32-6C25-18 12-14 11-2Q11 13 33 10C9 28-5 4-22 15L-30 22"/>
    <path d="M-23 28Q-10 19 2 24T25 24M-6 33l11 2M-25 6Q-13 2-10-8Q-3-26 16-22M-12 7Q-7 3-5-7Q0-17 8-17"/>
    <path fill="currentColor" stroke="none" d="${star}" transform="translate(-24 -22)"/>`,
  行情:`<path d="M-35 20L-14-9 5 2 28-25M12-23l16-2 2 16M-13 6v25M5 17v14M23-3v25"/>
    <circle cx="-14" cy="-9" r="4" fill="currentColor"/><circle cx="5" cy="2" r="4" fill="currentColor"/>
    <path fill="currentColor" stroke="none" d="${star}" transform="translate(-6 -27)"/>`,
  副业:`<path d="M-26 31L15-17M-17 21Q-33-16 27-32Q33-14 18 0L6 3L13 6Q4 21-17 21ZM-9 30H24"/>
    <path d="M-11 12l-1-13M-3 3l2-16M5-6l2-12M-6 11l12-1"/>
    <path fill="currentColor" stroke="none" d="${star}" transform="translate(-25 -21)"/>`,
  金融:`<circle r="29"/><circle r="34" stroke-width="1.6"/>
    <path d="M-10-10h20v20h-20Zm10-6v-7m0 39v7m-16-23h-7m39 0h7"/>
    <path fill="currentColor" stroke="none" d="${star}" transform="translate(24 -24) scale(1.4)"/>`,
  房产:`<path d="M-37 0L0-31 37 0M-29-5v30h58V-5M-37 31h74M-8 25V6H8v19M17-17v-7h7v14"/>
    <circle cy="-9" r="5"/><path d="M-21 6v9M21 6v9"/>`,
  企业:`<path d="M-35 27h70M-29 27V-6l16-8v41M-13-14v-10L0-33l13 9v51M13-14l16 8v33M0-22V8M-21 2v14M21 2v14M-5 27V15H5v12"/>`
}

export function seal(kind){
  const detail=Object.hasOwn(emblems,kind)?emblems[kind]:sunrise
  return `<svg class="card-seal" viewBox="-100 -82 200 164" aria-hidden="true" fill="none" stroke="currentColor">
    <circle r="71"/><circle r="55"/><circle r="66" stroke-width="4" stroke-dasharray="1 5"/>
    <ellipse rx="95" ry="42" transform="rotate(-32)" opacity=".53"/><ellipse rx="95" ry="42" transform="rotate(32)" opacity=".53"/>
    <g stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${detail}</g>
    <path d="${star}" transform="translate(0 -71)" fill="currentColor"/><path d="${star}" transform="translate(0 71)" fill="currentColor"/>
  </svg>`
}
function engraving(id,label){
  const typeSize=label.length===4?28:label.length===3?32:36
  const titleWidth=label.length*typeSize+(label.length-1)*4
  return `<defs>
    <linearGradient id="${id}-foil" x1="0" y1="0" x2="1" y2=".7">
      <stop stop-color="#bb813c"/><stop offset=".22" stop-color="#ffefbc"/><stop offset=".51" stop-color="#d7a555"/>
      <stop offset=".76" stop-color="#ffeabb"/><stop offset="1" stop-color="#b07b36"/>
    </linearGradient>
    <radialGradient id="${id}-ink" cx=".3" cy=".1" r="1">
      <stop stop-color="#253751"/><stop offset=".53" stop-color="#101e37"/><stop offset="1" stop-color="#070e21"/>
    </radialGradient>
    <pattern id="${id}-weave" width="16" height="24" patternUnits="userSpaceOnUse">
      <path d="M0 0L16 24M16 0L0 24" fill="none" stroke="#88b0ca" stroke-opacity=".15" stroke-width=".8"/>
    </pattern>
    <g id="${id}-back" color="#d9ac68">
      <rect x="1" y="1" width="214" height="298" rx="15" fill="url(#${id}-ink)" stroke="url(#${id}-foil)" stroke-width="2"/>
      <rect x="8" y="8" width="200" height="284" rx="9" fill="url(#${id}-weave)"/>
      <g id="${id}-frame" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7">
        <rect x="9" y="9" width="198" height="282" rx="9" stroke-width="2"/>
        <path d="M15 78V222M201 78V222M74 15H142M74 285H142" opacity=".85"/>
        ${corners}
        <path d="M60 22h28l6 6h28l6-6h28M60 278h28l6-6h28l6 6h28"/>
        <path d="M104 22l4-5 4 5-4 5ZM104 278l4-5 4 5-4 5Z" fill="currentColor"/>
        <path d="M22 81v28l4 5v30l-4 5v60M194 81v28l-4 5v30l4 5v60" stroke-width="1.1"/>
      </g>
      <g transform="translate(108 126)">
        <circle r="75" fill="none" stroke="url(#${id}-foil)" stroke-width="1"/>
        <circle r="70.5" fill="none" stroke="#f4d19a" stroke-width="2.6" stroke-dasharray="1 7.86"/>
        <g fill="url(#${id}-foil)">${marks}</g>
        <circle r="56" fill="#0b172d" stroke="url(#${id}-foil)" stroke-width="3"/>
        <circle r="50.5" fill="none" stroke="#b58342" stroke-width="1.6"/>
        <g fill="none" color="#ffdd93" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${emblems[label==='投资'?'金融':label]||sunrise}</g>
        <g fill="#ffe4a7">${[0,90,180,270].map(angle=>`<path d="${star}" transform="rotate(${angle}) translate(0 -77) scale(1.15)"/>`).join('')}</g>
      </g>
      <path d="M34 214H81l7-4h40l7 4h47M34 258h47l7 4h40l7-4h47" fill="none" stroke="url(#${id}-foil)" stroke-width="1.5"/>
      <text x="110" y="${236+Math.round(typeSize*.35)}" font-family="Songti SC,STSong,Noto Serif CJK SC,serif" text-anchor="middle" font-size="${typeSize}" font-weight="700" letter-spacing="4" fill="#ffe6ae">${label}</text>
      ${titleWidth<112?`<g fill="#d7aa65"><path d="${star}" transform="translate(42 236) scale(.75)"/><path d="${star}" transform="translate(174 236) scale(.75)"/></g>`:''}
    </g>
  </defs>`
}

export function deck(kind,enabled=false,mode='rest'){
  const label=typeof kind==='string'&&/^[\u3400-\u9fff]{2,4}$/.test(kind)?kind:'机会'
  const id='tide-print-'+(++sequence)
  const drawing=mode==='drawing'
  const tag=enabled?'button':'span'
  const attributes=enabled?'type="button" data-do="draw"'+(drawing?' disabled':''):'role="img"'
  const back=(defs='')=>`<svg viewBox="0 0 216 300" aria-hidden="true">${defs}<use href="#${id}-back"/></svg>`
  return `<${tag} class="tide-deck${drawing?' tide-drawing':''}" ${attributes} aria-label="${enabled?'抽取':''}${label}牌">
    <span class="tide-shadow"></span>
    <span class="tide-bundle tide-bottom">${back(engraving(id,label))}</span>
    <span class="tide-bundle tide-lower">${back()}</span>
    <span class="tide-bundle tide-upper">${back()}</span>
    <span class="tide-flight">
      <span class="tide-flip">
        <span class="tide-obverse">${back()}</span>
        <span class="tide-reverse"><svg viewBox="0 0 216 300" aria-hidden="true">
          <rect x="1" y="1" width="214" height="298" rx="15" fill="#f8e5c2" stroke="#c39151" stroke-width="2"/>
          <use href="#${id}-frame" color="#976739"/>
          <g transform="translate(108 150)" fill="none" stroke="#a5793d" stroke-width="2">
            <circle r="56"/><circle r="51"/><g fill="#bf9452" stroke="none">${marks}</g>
            <path d="${star}" fill="#a87838" transform="scale(3.5)"/>
          </g>
        </svg></span>
      </span>
    </span>
  </${tag}>`
}
