import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog} from '../cards/loader.mjs'
import {draw,resolve} from '../cards.mjs'

const investments=['副业','金融','房产','企业']
const counts=Object.fromEntries([...investments,'觉察','行情','逆流'].map(kind=>[kind,(catalog[kind].牌||catalog[kind]).length]))
const person=(fields={})=>({
  cash:200000,debt:11000,salary:8000,baseSalary:8000,living:4000,expense:7544,
  jobless:false,energy:8,skill:6,social:6,joy:6,income:1000,totalIncome:16000,
  spouse:{salary:7000,living:3500,cash:18000},married:true,children:1,family:'已婚',
  holdings:investments.map(kind=>({kind,name:kind+'资产',worth:10000,income:250})),...fields
})
function cycle(kind,player,room={},count=counts[kind]){
  return Array.from({length:count},()=>draw(kind,player,room))
}

test('七组牌在一轮内不重复，跨轮避免紧邻重复，抽牌不修改角色',()=>{
  const player=person(),before=structuredClone(player),room={}
  for(const [kind,count] of Object.entries(counts)){
    const first=cycle(kind,player,room),second=cycle(kind,player,room)
    assert.equal(new Set(first.map(card=>card.title)).size,count)
    assert.deepEqual(new Set(first.map(card=>card.title)),new Set(second.map(card=>card.title)))
    assert.notEqual(first.at(-1).title,second[0].title)
    for(const card of first){
      assert.equal(card.kind,kind)
      assert.ok(card.title&&card.story&&card.options.length>=2)
      assert.ok(card.options.some(option=>!option.error))
      for(const option of card.options){
        assert.ok(option.name&&option.desc&&option.story&&option.effect)
        assert.equal(typeof option.error,'string')
        assert.doesNotMatch(option.desc,/NaN|undefined/)
      }
    }
  }
  assert.deepEqual(player,before)
  assert.throws(()=>draw('未知',player,room),/未知/)
})

test('所有项目本金与贷款合计等于资产，放弃不再扣费，月收入单独记账',()=>{
  for(const kind of investments){
    for(const card of cycle(kind,person())){
      const player=person(),before=structuredClone(player)
      const [invest,pass]=card.options
      const {cash,debt,asset,energy}=invest.effect
      assert.equal(invest.error,'')
      assert.equal(asset.kind,kind)
      assert.equal(asset.worth,debt-cash)
      assert.equal(energy,{副业:-1,金融:0,房产:-1,企业:-2}[kind])
      assert.ok(asset.income>0&&Number.isInteger(asset.income))
      if(kind==='房产'){
        assert.equal(debt,asset.worth*0.8)
        assert.ok(asset.income>Math.ceil(debt/250))
        assert.match(invest.desc,/月息/)
      }else assert.equal(debt,0)
      resolve(player,pass)
      assert.deepEqual(player,before)
      assert.ok(resolve(player,invest))
      assert.equal(player.cash,before.cash+cash)
      assert.equal(player.debt,before.debt+debt)
      assert.equal(player.energy,before.energy+energy)
      assert.equal(player.holdings.length,before.holdings.length+1)
      assert.deepEqual(player.holdings.at(-1),asset)
      assert.equal(player.income,before.income)
      assert.equal(player.expense,before.expense)
    }
  }
})

test('选项限制在执行前再次校验，失败不会留下部分交易',()=>{
  const option=draw('企业',person(),{}).options[0]
  for(const [fields,reason] of [[{energy:1},/精力/],[{cash:0},/还差/],[{skill:1},/能力/],[{social:1},/人脉/]]){
    const player=person(fields),before=structuredClone(player)
    assert.match(draw('企业',player,{}).options[0].error,reason)
    assert.throws(()=>resolve(player,option),reason)
    assert.deepEqual(player,before)
  }
})

test('合伙人按各自份额入账，各自扣除完整精力',()=>{
  const first=person({energy:2}),second=person({energy:8})
  const option=draw('企业',first,{}).options[0]
  const {asset,cash}=option.effect
  const income=Math.floor(asset.income/2)
  const part=(amount,name)=>({...option,effect:{...option.effect,cash:cash/2,
    asset:{...asset,worth:asset.worth/2,partners:[name],income:amount}}})
  resolve(first,part(income,'乙'))
  assert.equal(first.energy,0)
  assert.equal(second.energy,8)
  resolve(second,part(asset.income-income,'甲'))
  assert.equal(second.energy,6)
  assert.equal(first.holdings.at(-1).income+second.holdings.at(-1).income,asset.income)
  assert.deepEqual(first.holdings.at(-1).partners,['乙'])
  assert.deepEqual(second.holdings.at(-1).partners,['甲'])
})

test('行情按持仓类别调整后续月入，无持仓不会凭空增加资产',()=>{
  for(const card of cycle('行情',person())){
    const player=person(),before=structuredClone(player)
    const market=card.options[0].effect.market
    resolve(player,card.options[0])
    for(const [index,asset] of player.holdings.entries()){
      const old=before.holdings[index]
      const rate=asset.kind===market.kind||market.kind==='全部'?market.rate:0
      assert.equal(asset.income,Math.round(old.income*(100+rate)/100))
      assert.equal(asset.worth,old.worth)
    }
    assert.equal(player.cash,before.cash)
  }
  const empty=person({holdings:[]})
  resolve(empty,draw('行情',empty,{}).options[0])
  assert.deepEqual(empty.holdings,[])
  assert.equal(empty.skill,7)
})

test('逆流依婚育和在职状态过滤；失业支付一个月总支出且不清零配偶工资',()=>{
  const single=person({spouse:null,married:false,children:0,salary:0,jobless:true})
  const unrestricted=cycle('逆流',single,{},120)
  assert.equal(new Set(unrestricted.map(card=>card.title)).size,120)
  for(const card of unrestricted){
    assert.doesNotMatch(card.title,/婚变|失业|临时托管|孩子/)
  }
  const player=person({cash:1000})
  const job=cycle('逆流',player).find(card=>card.title.startsWith('失业'))
  for(const option of job.options){
    const next=structuredClone(player)
    assert.equal(option.error,'')
    resolve(next,option)
    assert.equal(next.salary,0)
    assert.equal(next.baseSalary,player.salary)
    assert.equal(next.cash,player.cash-player.expense)
    assert.equal(next.jobless,true)
    assert.equal(next.spouse.salary,7000)
  }
})

test('婚变不自动离婚，分开仍保留子女、本人收入和资产',()=>{
  const player=person()
  const marriage=cycle('逆流',player).find(card=>card.title.startsWith('婚变'))
  const stay=structuredClone(player)
  resolve(stay,marriage.options[0])
  assert.equal(stay.married,true)
  const separated=structuredClone(player)
  resolve(separated,marriage.options[1])
  assert.equal(separated.married,false)
  assert.equal(separated.spouse,null)
  assert.equal(separated.children,1)
  assert.equal(separated.salary,player.salary)
  assert.equal(separated.living,player.living)
  assert.equal(separated.cash,player.cash-player.spouse.cash)
  assert.deepEqual(separated.holdings,player.holdings)
})

test('强制损耗到 −2 的选项有出局提示，觉察资源上限为 10',()=>{
  const player=person({energy:-1,cash:0})
  const medical=cycle('逆流',player).find(card=>card.title.startsWith('疾病'))
  assert.match(medical.options[0].desc,/出局/)
  assert.equal(medical.options[0].error,'')
  resolve(player,medical.options[0])
  assert.equal(player.energy,-2)
  const full=person({skill:10,social:10,joy:10,energy:10})
  for(const card of cycle('觉察',full)){
    for(const option of card.options){
      const next=structuredClone(full)
      resolve(next,option)
      for(const field of ['skill','social','joy','energy']) assert.ok(next[field]<=10)
    }
  }
})
