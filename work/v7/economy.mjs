export const durations=[16,24,40,60,90,105,115]
export const defaultDuration=40
export const levels=[
  {name:'轻松',cash:155,living:80,yield:125,loss:60},
  {name:'休闲',cash:125,living:90,yield:110,loss:80},
  {name:'标准',cash:100,living:100,yield:100,loss:100},
  {name:'困难',cash:80,living:110,yield:90,loss:125},
  {name:'极限',cash:60,living:120,yield:75,loss:150}
]
export function difficulty(level=3){
  if(!Number.isInteger(level)||!levels[level-1]) throw Error('请选择一到五档难度')
  return levels[level-1]
}
export const scale=(value,percent)=>Math.round(value*percent/100)
export const loanCost=debt=>Math.ceil(debt/250)

export function opening(job,level){
  const rate=difficulty(level),bills=job.bills
  const credit=bills?.信用卡负债||0
  const other=bills?job.debt-credit:0
  return {...job,difficulty:level,cash:scale(job.cash,rate.cash),living:scale(job.living,rate.living),
    tax:scale(bills?.税金||0,rate.living),housing:scale(bills?.住房支出||0,rate.living),
    credit,other,initialCredit:credit,initialOther:other}
}

export function charges(item){
  const creditCost=item.credit?Math.ceil(item.bills.信用卡月供*item.credit/item.initialCredit):0
  const otherCost=item.other?Math.ceil(item.bills.其他负债月供*item.other/item.initialOther):0
  const loans=item.debt-item.credit-item.other
  const loansCost=loanCost(loans)
  const tax=Math.min(item.living,item.tax)
  const housing=Math.min(item.living-tax,item.housing)
  return {personal:item.living-tax-housing,tax,housing,credit:item.credit,other:item.other,
    creditCost,otherCost,loans,loansCost,interest:creditCost+otherCost+loansCost}
}

export function repay(item,amount){
  const credit=Math.min(amount,item.credit)
  item.credit-=credit
  item.other=Math.max(0,item.other-(amount-credit))
  item.debt-=amount
}
