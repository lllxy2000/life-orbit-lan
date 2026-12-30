const layers={普通:'小圈',平流:'大圈',逆流:'背面'}
const money=value=>'¥'+value.toLocaleString('zh-CN')
const noticeTime=2600
let notice

function emblem(flow){
  const levels=['逆流','普通','平流'].map((layer,index)=>{
    const selected=layer===flow
    return `<g transform="translate(28 ${40-index*14})" opacity="${selected?1:.35}">
      <path d="M-24 0 0-10 24 0 0 10Z" fill="currentColor" fill-opacity="${selected?.46:.08}" stroke="currentColor" stroke-width="${selected?2:1.3}"/>
      ${selected?'<path d="M-24 3 0 13 24 3M-6 0 0-3 6 0 0 3Z" fill="none" stroke="currentColor" stroke-width="2"/>':''}
    </g>`
  })
  return `<svg viewBox="0 0 56 56" aria-hidden="true">${levels.join('')}</svg>`
}

function target(room,me){
  if(me.flow==='逆流'){
    const remaining=room.tracks.逆流.indexOf('重启')-me.position
    return remaining>0?`再走 ${remaining} 格 · 重启出逆流`:'完成重启 · 走出逆流'
  }
  if(me.income>me.expense)return '已达标 · 超出 '+money(me.income-me.expense)
  return '升平流层还差 '+money(me.expense-me.income+1)
}

export function stage(room,me,labelHtml,diceHtml=''){
  const actor=room.players.find(person=>person.seat===room.active)
  const own=actor.seat===me.seat
  const watching=me.eliminated||me.won
  const turn=watching?`${actor.seat+1} 号玩家的回合`:own?labelHtml:
    labelHtml.replace(/^(.*) 的回合$/u,'<bdi>$1</bdi> 的回合')
  const cost=me.flow==='平流'&&!watching?room.dreams?.[me.dream]?.cost:0
  const progress=100*Math.min(1,Math.max(0,cost?me.cash/cost:me.income/(me.expense+1)))
  const goal=cost?(me.cash<cost?'圆梦还差 '+money(cost-me.cash):'现金已备齐 · 前往梦想格'):target(room,me)
  return `<aside class="stage" data-layer="${me.flow}" aria-label="我的位置与当前回合">
    <div class="stage-self">
      <div class="stage-heading">
        ${emblem(me.flow)}
        <div class="stage-place" role="status">我 · ${layers[me.flow]}</div>
        <h2>${me.flow}层</h2>
      </div>
      <div class="stage-budget">
        <span>被动月入<b>${money(me.income)}</b></span><span>月总支出<b>${money(me.expense)}</b></span>
      </div>
      <div class="stage-meter" style="--progress:${progress}%" aria-hidden="true"></div>
      <div class="stage-goal">${watching?labelHtml:goal}</div>
    </div>
    <div class="stage-turn" data-layer="${me.flow}">
      <div class="stage-actor"><b>${turn}</b>${(own&&!room.waitingForTable&&!room.stockPending?.length)||room.partnership?'<span id="turn-left"></span>':''}</div>
      <div class="stage-position">我在 <strong>${me.flow}层</strong> · ${me.position+1}/${room.tracks[me.flow].length} 格</div>
      ${own?diceHtml:''}
    </div>
  </aside>`
}

export function showLayerChange(room,previous,seat){
  const heading=document.querySelector('.stage-heading')
  if(!heading)return
  const before=previous?.players?.find(person=>person.seat===seat)?.flow
  const after=room.players.find(person=>person.seat===seat)?.flow
  if(!before||!after||previous.phase!=='playing'||previous.startedAt!==room.startedAt){
    notice=null
    return
  }
  if(before!==after){
    const message=after==='逆流'?'进入逆流层':after==='平流'?'升入平流层':before==='逆流'?'走出逆流层':'回到普通层'
    notice={message,seat,flow:after,startedAt:room.startedAt,until:performance.now()+noticeTime}
  }
  if(!notice||notice.seat!==seat||notice.startedAt!==room.startedAt||notice.flow!==after)return
  const remaining=notice.until-performance.now()
  if(remaining<=0)return
  const place=heading.querySelector('.stage-place')
  const original=place.textContent
  place.textContent='我 · '+notice.message
  heading.style.animationDelay=(remaining-noticeTime)+'ms'
  heading.classList.add('stage-change')
  setTimeout(()=>{
    heading.classList.remove('stage-change')
    place.textContent=original
  },remaining)
}
