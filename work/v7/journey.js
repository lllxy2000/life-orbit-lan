import {levels,difficulty,durations} from './economy.mjs'
import {likeness} from './cast.js'

const money=value=>'¥'+value.toLocaleString('zh-CN')
const signed=value=>(value>=0?'+':'−')+money(Math.abs(value))
const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const entry=(name,value)=>`<div><dt>${name}</dt><dd>${typeof value==='number'?money(value):value}</dd></div>`
const block=(name,values,total)=>`<section><h3>${name}</h3><dl>${values.map(pair=>entry(...pair)).join('')}${entry(...total)}</dl></section>`

const largeDreamCost=500000
const goalPrice=cost=>cost%10000===0?money(cost/10000)+' 万':money(cost)
export function profileCatalog(key,items,selected){
  const isDream=key==='dream'
  const categories=[...new Set(items.map(item=>item.category))]
  const active=categories.indexOf(items[selected].category)
  const choices=items.map((item,id)=>({item,id,group:categories.indexOf(item.category)}))
  if(isDream) choices.sort((first,second)=>second.item.cost-first.item.cost)
  const largeCount=isDream?choices.filter(({item})=>item.cost>=largeDreamCost).length:0
  const categoryButton=(label,index,count)=>`<button type="button" data-do="category" data-id="${index}" aria-pressed="${active===index}">${escapeText(label)}<small>${count}</small></button>`
  return `<section class="profile-catalog">
    <div class="catalog-current"><span>已选 · ${escapeText(items[selected].name)}</span><small>${isDream?'圆梦需要的现金':'每月主业工资'}</small></div>
    <div class="catalog-tabs" role="group" aria-label="${isDream?'梦想主题':'职业行业'}">
      ${categories.map((label,index)=>categoryButton(label,index,choices.filter(choice=>choice.group===index).length)).join('')}
      ${largeCount?categoryButton(largeDreamCost/10000+' 万起',-1,largeCount):''}
    </div>
    <div class="catalog-grid" role="group" aria-label="${isDream?'选择梦想':'选择职业'}">
      ${choices.map(({item,id,group})=>`<button type="button" data-do="${key}" data-id="${id}" data-group="${group}"
        ${isDream&&item.cost>=largeDreamCost?'data-large':''} aria-pressed="${id===selected}" ${group===active?'':'hidden'}>
        <span>${escapeText(item.name)}</span><b>${isDream?goalPrice(item.cost):money(item.salary)}</b>
      </button>`).join('')}
    </div>
  </section>`
}

export function dreamBudget(dream,me){
  if(me.achieved) return '已实现梦想'
  const gap=dream.cost-me.cash
  return goalPrice(dream.cost)+' · '+(gap>0?'还差 '+money(gap):'现金已备齐')
}

export function durationPicker(minutes,host){
  const names=['闪电','快速','标准','悠闲','沉浸']
  const longest=names.length-1
  const selected=Math.min(longest,durations.indexOf(minutes))
  const interval=minutes*60/8
  const seconds=interval%60
  const length=Math.floor(interval/60)+' 分'+(seconds?' '+seconds+' 秒':'钟')
  const extended=selected===longest&&host
  return `<section class="duration">
    <div class="row"><b>人生时钟</b><small>全局 ${minutes} 分钟 · 每 5 年 ${length}</small></div>
    <div class="pace-picker" role="group" aria-label="对局时长">${names.map((name,index)=>
      `<button type="button" data-do="duration" data-id="${index}" aria-pressed="${index===selected}" ${host?'':'disabled'}>
        <b>${index===longest&&index===selected?minutes:durations[index]} 分</b><span>${name}</span></button>`).join('')}</div>
    ${extended?`<div class="selector" role="group" aria-label="沉浸档时长">${durations.slice(longest).map((value,index)=>
      `<button data-do="extended-duration" data-id="${index+longest}" aria-pressed="${minutes===value}">${value} 分钟</button>`).join('')}</div>`:''}
    <small>每 3 声钟长大 5 岁 · 每经过一个结算日结算一次</small>
  </section>`
}

export function levelPicker(current,host){
  const level=difficulty(current)
  return `<section class="challenge">
    <div class="row"><b>游戏难度</b><small>${host?'全桌生效 · 开局锁定':'由房主选择'}　${current} / 5 · ${level.name}</small></div>
    <div class="difficulty-picker">${levels.map(({name},i)=>`<button data-do="difficulty" data-id="${i+1}" aria-pressed="${current===i+1}" ${host?'':'disabled'}>${name}</button>`).join('')}</div>
    <div class="modifiers">${[['起始现金',level.cash],['本人开支',level.living],['项目月入',level.yield],['逆流费用',level.loss]].map(([name,value])=>`<span>${name}<b>${value}%</b></span>`).join('')}</div>
  </section>`
}

export function streams(me){
  const values=[['主业',me.mainIncome,'本人及伴侣工资'],['副业',me.sideIncome,'副业项目分成'],['被动收入',me.income,'金融、房产、企业、股票分红']]
  return `<div class="streams">${values.map(([label,value,hint])=>`<div>${label}<b>${money(value)}</b><small>${hint}</small></div>`).join('')}</div>`
}

export function introduction(me){
  return `<section class="briefing">
    <div class="row"><strong>普通层出发　→　平流层</strong><button data-do="book">开局报表 ›</button></div>
    ${streams(me)}
    <div class="first-month">总收入 ${money(me.totalIncome)} − 支出 ${money(me.expense)}<b>月现金流 ${signed(me.monthly)}</b></div>
    <div class="first-target">只有<b>被动收入 &gt; 月总支出</b>才能进入平流层，当前至少需要 ${money(me.expense+1)} / 月。主业和副业不计入晋层。在机会格抽到保障才可购买，遇险须主动使用。留在逆流层需走到「重启」再判定。</div>
  </section>`
}

export function encounter(person){
  return `<div class="encounter">
    <div class="cameo">${likeness(person.look)}</div>
    <div><strong>${escapeText(person.name)}</strong><span>${person.age} 岁 · ${escapeText(person.job)}</span><div>${escapeText(person.story)}</div></div>
    <div class="joint-budget"><span>工资 ${money(person.salary)}</span><span>月支出 ${money(person.living)}</span><span>存款 ${money(person.cash)}</span></div>
  </div>`
}

const sharePrice=value=>'¥'+(value/100).toFixed(2)
function trend(quote){
  const change=(quote.price-quote.previous)*100/quote.previous
  const value=(change>0?'+':'')+change.toFixed(2)+'%'
  return `<span class="quote-change" data-trend="${Math.sign(change)}">${value}</span>`
}
function sparkline({history}){
  if(history.length<2) return ''
  const min=Math.min(...history),max=Math.max(...history)
  const points=history.map((price,index)=>{
    const y=max===min?12:22-20*(price-min)/(max-min)
    return (index*72/(history.length-1)).toFixed(1)+','+y.toFixed(1)
  })
  return `<svg viewBox="-2 0 76 24" aria-label="最近 ${history.length} 次报价走势" fill="none"><path d="M0 12H72" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="2 4"/><polyline points="${points.join(' ')}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}
export function tradeTicket(room,me,order){
  const quote=room.quotes.find(item=>item.code===order.code)
  const owned=me.holdings.find(item=>item.kind==='股票'&&item.code===quote.code)
  const buy=order.side==='buy',held=owned?.lots||0,lots=order.lots
  const max=buy?Math.floor(me.cash/quote.price):held
  const valid=Number.isSafeInteger(lots)&&lots>=1&&lots<=max
  const amount=lots*quote.price
  const outcome=buy?'买后余额 '+money(me.cash-amount):'卖出盈亏 '+signed(amount-Math.round(owned?.cost*(lots/held)))
  const reason=!max?(buy?'现金不足一手':'尚未持有，可先买入'):'请输入 1 到 '+max+' 的整数手数'
  return `<div class="order-summary" aria-live="polite">${valid?
    `<span>${outcome}</span><span>月分红 ${signed(quote.dividend*lots*(buy?1:-1))}</span>`:`<span>${reason}</span>`}</div>
    <button class="primary full" data-do="trade" ${valid?'':'disabled'}>${buy?'确认买入':'确认卖出'}${valid?' '+lots+' 手 · '+(buy?'支付 ':'收回 ')+money(amount):''}</button>`
}
export function exchange(room,me,order){
  const selected=room.quotes.find(quote=>quote.code===order.code)
  const owned=me.holdings.find(item=>item.kind==='股票'&&item.code===selected.code)
  const held=owned?.lots||0,buy=order.side==='buy',limit=buy?Math.floor(me.cash/selected.price):held
  const otherStocks=me.holdings.filter(asset=>asset.kind==='股票'&&asset.code!==selected.code)
  return `<div class="stock-info"><div><strong>${escapeText(selected.name)}</strong>　${selected.code} · ${selected.sector}
      <div class="stock-price">${sharePrice(selected.price)} <small>/ 股</small> ${trend(selected)}</div></div>${sparkline(selected)}
      <span>每手 100 股<br>每手月分红 ${money(selected.dividend)}</span></div>
    <div class="stock-position">我持有 ${held} 手（${held*100} 股） · 可用 ${money(me.cash)}
      ${held?'<br>每股成本 '+sharePrice(owned.cost/held)+' · 浮动盈亏 '+signed(owned.worth-owned.cost):''}
      ${otherStocks.length?'<small>其他持股　'+otherStocks.map(asset=>escapeText(asset.name)+' '+asset.lots+' 手').join('、')+'</small>':''}</div>
    <div class="stock-order">
      <div role="group" aria-label="交易方向"><button data-do="buy" aria-pressed="${buy}">买入</button><button data-do="sell" aria-pressed="${!buy}" ${held?'':'disabled'}>卖出</button></div>
      <div><button data-do="less" aria-label="减少一手">−</button><input type="number" id="lots" inputmode="numeric" value="${order.lots}" aria-label="交易手数" min="1" step="1" max="${limit}"><button data-do="more" aria-label="增加一手">+</button><button data-do="all-lots" ${limit?'':'disabled'}>${buy?'最多':'全卖'}</button></div>
    </div>
    <div id="order-ticket">${tradeTicket(room,me,order)}</div>`
}
function holding(asset){
  const detail=asset.kind==='股票'?
    `${asset.code} · ${asset.lots*100} 股 · 成本 ${sharePrice(asset.cost/asset.lots)} / 股 · 现价 ${sharePrice(asset.worth/asset.lots)} / 股<br>市值 ${money(asset.worth)} · 浮动盈亏 ${signed(asset.worth-asset.cost)} · 月分红 ${money(asset.income)}`:
    `持有价值 ${money(asset.worth)}　${asset.kind==='副业'?'副业':'被动'}月入 ${signed(asset.income)}${asset.partners?.length?'<br>合伙 · '+asset.partners.map(escapeText).join('、'):''}`
  return `<div class="breakdown"><b>${asset.kind} · ${escapeText(asset.name)}</b><small>${detail}</small></div>`
}
export function portfolio(me,protections,full=false){
  const stocks=me.holdings.filter(asset=>asset.kind==='股票')
  const jobs=me.holdings.filter(asset=>asset.kind==='副业')
  const held=Object.keys(me.covers).filter(key=>me.covers[key])
  const tools=me.wings?['银翅膀 ×'+me.wings]:[]
  if(full) tools.push(...held.map(key=>escapeText(protections[key].名称)))
  else if(held.length) tools.push('保障 ×'+held.length)
  if(full) return `<div class="portfolio-full"><h3>我的持股 · ${stocks.length} 只</h3>${stocks.map(holding).join('')||'<p>暂无持股</p>'}
    <h3>我的副业 · 月入 ${money(me.sideIncome)}</h3>${jobs.map(holding).join('')||'<p>暂无副业</p>'}
    <h3>我能用的权益</h3><p>${tools.join(' · ')||'暂无银翅膀或保障'}</p>
    <small>${me.rest.free?'还可免费休息 '+me.rest.free+' 次':'下次休息需付 '+money(me.rest.cost)} · 掷骰前可选择本轮不参加</small></div>`
  const group=(title,assets,stock)=>`<span class="portfolio-group"><span class="portfolio-heading">${title}<b>${assets.length}</b></span>
    <span class="portfolio-items">${assets.slice(0,2).map(asset=>`<span><span>${escapeText(asset.name)}</span><b>${stock?asset.lots+' 手':signed(asset.income)+'/月'}</b></span>`).join('')||'暂无'}</span></span>`
  return `<button type="button" class="portfolio" data-do="portfolio" aria-label="查看我的持股、副业和可用权益">
    ${group('持股',stocks,true)}${group('副业',jobs,false)}<span class="portfolio-link">${tools.join(' · ')||'全部明细'} ›</span></button>`
}
export function statement(room,me){
  const {spouse,costs}=me
  const equity=me.holdings.reduce((sum,item)=>sum+item.worth,0)
  const passive=['金融','房产','企业'].map(kind=>[kind+'收入',me.holdings.filter(asset=>asset.kind===kind).reduce((sum,asset)=>sum+asset.income,0)])
  const stocks=me.holdings.filter(asset=>asset.kind==='股票')
  const marketValue=stocks.reduce((sum,asset)=>sum+asset.worth,0)
  passive.push(['股票分红',stocks.reduce((sum,asset)=>sum+asset.income,0)])
  const goal=me.free?'已超出月支出 '+money(me.income-me.expense):'被动月入还差 '+money(me.expense+1-me.income)
  const target=me.flow==='逆流'?'逆流层 · 重启时重新判定':me.flow==='普通'?'升入平流层':'留在平流层'
  const group=spouse?escapeText(spouse.name):'伴侣'
  const name=escapeText(room.careers[me.career].name)
  const dream=room.dreams[me.dream]
  return `<article class="statement">
    <div class="statement-head"><span>${escapeText(me.name)} · ${name}${me.jobless?'（待业）':''} · ${me.family}</span><span>${difficulty(room.difficulty).name}档　${room.age} 岁 · ${me.flow}层</span></div>
    ${streams(me)}
    <div class="statement-goal"><strong>${goal}</strong><span>${target} · 被动收入 &gt; 总支出</span></div>
    <div class="books">
      ${block('损益表 · 月收入',[['本人工资',me.salary],[group+'工资',spouse?.salary||0],['副业收入',me.sideIncome],...passive],['总收入',me.totalIncome])}
      ${block('损益表 · 月支出',[['本人生活',costs.personal],[group+'生活',spouse?.living||0],['子女 × '+me.children,me.childExpense],
        ['税金',costs.tax],['住房支出',costs.housing],['信用卡月供',costs.creditCost],['其他负债月供',costs.otherCost],['借款利息',costs.loansCost]],['总支出',me.expense])}
      ${block('现金流量表 · 每月',[['总流入',me.totalIncome],['总流出',me.expense]],['月现金流',signed(me.monthly)])}
      ${block('资产负债表',[['银行存款',me.cash],['项目价值',equity-marketValue],['股票市值',marketValue],['总资产',me.cash+equity],['信用卡负债',costs.credit],['其他负债',costs.other],['其他借款',costs.loans],['总负债',me.debt]],['净资产',me.worth])}
    </div>
    <div class="statement-head"><span>个人精力 ${me.energy} / 10 · 降至 −2 出局</span><span>${escapeText(dream.category)} · ${escapeText(dream.name)}</span></div>
    <small>平流层圆梦 · ${dreamBudget(dream,me)}。每经过一个结算日结算一次月现金流，点一下即可确认。</small>
    <h3>持有项目 · ${me.holdings.length}</h3>
    ${me.holdings.map(holding).join('')||'<small>还没有投资项目</small>'}
    ${room.quotes?.length?`<h3>全桌股价 · 模拟行情</h3><div class="stock-picks">${room.quotes.map(quote=>`<div><b>${escapeText(quote.name)}</b><span>${sharePrice(quote.price)}</span>${trend(quote)}</div>`).join('')}</div><small>涨跌相对上次报价。股票由投资或行情牌随机指定，全桌确认交易或放弃后继续。</small>`:''}
  </article>`
}

export function drawPage(page){
  return `<small>本局共 ${page.total} 张 · 仅自己可见 · 再开一局会清空</small>
    ${page.items.map(record=>`<details class="draw-entry">
      <summary><small>第 ${record.id} 张　/　${record.age} 岁 · ${record.flow}层 · ${record.kind}</small>
      <strong>${record.candidate?escapeText(record.candidate.name)+' · ':''}${escapeText(record.title)}</strong>
      <span>${escapeText(record.decision||'等待选择')}${record.decision?'　'+signed(record.change):''}</span></summary>
      ${record.candidate?encounter(record.candidate):''}
      <p>${escapeText(record.story)}</p>
      ${record.options.map(choice=>`<div class="draw-option"><b>${escapeText(choice.name)}</b>　${escapeText(choice.desc)}${choice.error?' · '+escapeText(choice.error):''}</div>`).join('')}
      ${record.decision?`<p>${escapeText(record.result||record.decision)}</p><small>${record.after}层　精力 ${record.energy}　月现金流 ${signed(record.monthly)}</small>`:''}
    </details>`).join('')||'<p>翻开第一张牌后，就能在这里回看牌面与选择。</p>'}
    <div class="row">${page.items[0]?.id<page.total?'<button data-do="draws" class="soft">回到最新</button>':''}${page.before?`<button data-do="older" data-id="${page.before}" class="soft">更早的牌</button>`:''}</div>`
}
