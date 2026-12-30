import {likeness} from './cast.js'

const lessons=['收支','三层棋盘','掷骰与选择','精力']
const maxEnergy=10
const money=amount=>(amount<0?'−':'')+'¥'+Math.abs(amount).toLocaleString('zh-CN')
const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button=(action,text,style='soft')=>`<button type="button" class="${style}" data-do="${action}">${text}</button>`
const skip=()=>button('skip-tutorial','跳过教学','soft')

function harbour(me){
  return `<div class="tutorial-harbour" aria-hidden="true">
    <img src="/media/tiles/port.webp" alt="">${likeness(me.look)}
  </div>`
}

function welcome(me){
  return `<section class="tutorial-page tutorial-home" aria-labelledby="tutorial-heading">
    ${harbour(me)}
    <div class="tutorial-intro">
      <div class="kicker">序章　/　新手教学</div>
      <h2 id="tutorial-heading">第一次玩？</h2>
      <p>用你的角色看懂第一张账单，再试着走一回合。教学期间不计时，也不会改变你的开局。</p>
      <ol class="tutorial-route">${lessons.map(title=>`<li>${title}</li>`).join('')}</ol>
      <div class="tutorial-buttons">${button('learn','开始教学','primary')}${skip()}</div>
      <small>每人单独选择。全桌完成或跳过后，一起开局。</small>
    </div>
  </section>`
}

function waiting(room,me){
  const status=player=>room.tutorial[player.seat]
  const ready=player=>player.online&&['done','skipped'].includes(status(player))
  const count=room.players.filter(ready).length
  const roster=room.players.map(player=>{
    const state=status(player)
    const progress=state==='done'?'已完成':state==='skipped'?'已跳过':state==='choose'?'正在选择':'学习中 '+state+' / '+lessons.length
    return `<li data-ready="${ready(player)}" data-online="${player.online}">
      <span class="avatar face">${likeness(player.look)}</span>
      <bdi translate="no">${escapeText(player.name)}</bdi>${player===me?'<em>我</em>':''}
      <span>${player.online?progress:'已断线，等待重连'}</span>
    </li>`
  }).join('')
  return `<section class="tutorial-page tutorial-home" aria-labelledby="tutorial-heading">
    ${harbour(me)}
    <div class="tutorial-intro">
      <div class="kicker">新手教学　/　${status(me)==='done'?'已完成':'已跳过'}</div>
      <h2 id="tutorial-heading">等待同桌准备好</h2>
      <p>等所有人完成或跳过教学后，自动开局。</p>
      <div class="tutorial-wait" role="status">
        <strong>已准备　${count} / ${room.players.length}</strong>
        <ul>${roster}</ul>
      </div>
    </div>
  </section>`
}

function finances(room,me){
  const job=escapeText(room.careers[me.career].name)
  const streams=[['主业',me.mainIncome,'本人和伴侣的工资'],['副业',me.sideIncome,'副业项目分成'],['被动收入',me.income,'金融、房产、企业和股票分红']]
  return {
    heading:'每月能留下多少钱？',
    visual:`<div class="tutorial-ledger">
      <small>${job} · 开局月现金流</small>
      <strong>${money(me.monthly)}</strong>
      <div>月总收入 ${money(me.totalIncome)} − 月总支出 ${money(me.expense)}</div>
      <dl>${streams.map(([name,value])=>`<div><dt>${name}</dt><dd>${money(value)}</dd></div>`).join('')}</dl>
    </div>`,
    copy:`<p>三种收入加起来，减去支出，就是你的<b>月现金流</b>。每经过一个结算日，就按这个数结算一次。</p>
      <ul>${streams.map(([name,,source])=>`<li><b>${name}</b>来自${source}。</li>`).join('')}</ul>`
  }
}

function layers(room,me){
  const dream=room.dreams[me.dream]
  return {
    heading:'怎样实现你的梦想？',
    visual:`<div class="tutorial-layers">
      <div><i></i><b>平流层</b>财务自由，走向梦想格</div>
      <div><i></i><b>普通层</b>20 岁，旅程从这里开始</div>
      <div><i></i><b>逆流层</b>应对变故，走到重启格</div>
    </div>`,
    copy:`<p>从普通层出发，<b>被动月入超过月总支出</b>就能进入平流层。按开局支出算，每月至少需要 ${money(me.expense+1)} 的被动收入。</p>
      <p>60 岁前，在平流层的梦想格一次付清 <b>${money(dream.cost)}</b>，就能实现「${escapeText(dream.name)}」。</p>
      <small>机会格有时能抽到保障。买下后遇到对应的逆流事件，记得点「我的保障」主动使用。</small>`
  }
}

function turn(room){
  const path=room.tracks.普通.slice(0,7)
  const tiles=path.map((name,index)=>`<li data-stop="${index===0||name==='结算日'||name==='结婚'}"><i></i>${escapeText(name)}</li>`).join('')
  return {
    heading:'轮到你，掷出 6 点',
    visual:`<div class="tutorial-turn">
      <small>示范回合 · 普通层</small>
      <div class="tutorial-die" aria-hidden="true">${'<i></i>'.repeat(6)}</div>
      <ol>${tiles}</ol>
    </div>`,
    copy:`<p>听到小星点名，点「掷骰前进」。假如第一回合掷出 6 点，就从起点走到结婚格。</p>
      <ol>
        <li>路过<b>结算日</b>，核对金额，点「确认结算」。</li>
        <li>停在<b>结婚格</b>，点牌堆抽取伴侣。</li>
        <li>看完对方的故事和收支，选「登记结婚」或「暂不参加」。登记后家庭收支合并。</li>
      </ol>`
  }
}

function energy(me){
  const fee=Math.ceil(me.totalIncome/10)
  const meter=Array.from({length:maxEnergy},(_,index)=>`<i data-on="${index<me.energy}"></i>`).join('')
  return {
    heading:'精力不够，怎么补？',
    visual:`<div class="tutorial-energy">
      <small>你的初始精力</small><strong>${me.energy} <span>/ ${maxEnergy}</span></strong>
      <div aria-hidden="true">${meter}</div>
      <p>按当前月总收入的 10% 计算</p><b>每次付费补给 ${money(fee)}</b>
    </div>`,
    copy:`<p>精力降到 <b>−2</b> 就会出局。做项目会消耗精力，合伙人也不能互借。</p>
      <p><b>掷骰前</b>选「本轮不参加」，原地休息补 2 点。前两次免费，以后每次付月总收入的 10%。</p>
      <p><b>正好停在结算日</b>，也能付月总收入的 10%，掷一颗骰补 1–6 点。路过只能结算。</p>`
  }
}

export function tutorialPage(room,seat){
  const me=room.players.find(player=>player.seat===seat)
  const step=room.tutorial[seat]
  if(step==='choose') return welcome(me)
  if(step==='skipped'||step==='done') return waiting(room,me)
  const {heading,visual,copy}=[finances,layers,turn,(_,player)=>energy(player)][step-1](room,me)
  const last=step===lessons.length
  return `<section class="tutorial-page tutorial-lesson" aria-labelledby="tutorial-heading">
    <div class="tutorial-top">
      <div class="kicker">新手教学　${step} / ${lessons.length}</div>
      <ol class="tutorial-route">${lessons.map((title,index)=>`<li ${index===step-1?'aria-current="step"':''}>${title}</li>`).join('')}</ol>
      ${button('skip-tutorial','跳过教学','plain')}
    </div>
    <div class="tutorial-visual">${visual}</div>
    <h2 id="tutorial-heading">${heading}</h2>
    <div class="tutorial-copy">${copy}</div>
    <div class="tutorial-buttons">
      ${step>1?button('tutorial-prev','上一步'):''}
      ${last?button('finish-tutorial','完成教学','primary'):button('tutorial-next','下一步','primary')}
    </div>
  </section>`
}
