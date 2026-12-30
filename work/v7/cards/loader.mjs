import {lstatSync,readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'

const bundled=dirname(fileURLToPath(import.meta.url))
const projectKinds=['副业','金融','房产','企业']
const maxMoney=100000000
const maxFileBytes=4*1024*1024

function directory(){
  const game=dirname(bundled)
  const app=dirname(dirname(dirname(game)))
  if(!app.endsWith('.app')||join(app,'Contents','Resources','game')!==game) return bundled
  const folder=join(dirname(app),'牌库')
  const info=lstatSync(folder,{throwIfNoEntry:false})
  if(!info) return bundled
  if(!info.isDirectory()) throw Error('程序旁的「牌库」必须是文件夹')
  return folder
}
function check(test,path,reason){
  if(!test) throw Error(path+' '+reason)
}
const integer=(from,to)=>(value,path)=>
  check(Number.isSafeInteger(value)&&value>=from&&value<=to,path,'应为 '+from+' 到 '+to+' 的整数')
const text=(max,slots=[])=>(value,path)=>{
  check(typeof value==='string'&&value.trim().length>0&&[...value].length<=max,path,'应为 1 到 '+max+' 字的文本')
  check(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069<>]/u.test(value),path,'含不允许的字符')
  const plain=value.replace(/\{([^{}]*)\}/gu,(match,key)=>slots.includes(key)?'':match)
  check(!/[{}]/u.test(plain),path,'请检查花括号中的字段')
}
const oneOf=values=>(value,path)=>check(values.includes(value),path,'可选值为 '+values.join('、'))
const fields=(required,optional={})=>(value,path)=>{
  check(value&&typeof value==='object'&&!Array.isArray(value),path,'应为对象')
  for(const key of Object.keys(value)) check(Object.hasOwn(required,key)||Object.hasOwn(optional,key),path+'.'+key,'不是有效字段')
  for(const [key,rule] of Object.entries(required)) rule(value[key],path+'.'+key)
  for(const [key,rule] of Object.entries(optional)) if(Object.hasOwn(value,key)) rule(value[key],path+'.'+key)
}
const list=(rule,name='标题',min=1,max=2000)=>(value,path)=>{
  check(Array.isArray(value)&&value.length>=min&&value.length<=max,path,min===max?'应有 '+min+' 项':'应有 '+min+' 至 '+max+' 项')
  const seen=new Set()
  value.forEach((item,index)=>{
    const place=path+' 第 '+(index+1)+' 项'
    rule(item,place)
    const label=item[name].trim()
    check(!seen.has(label),place+'.'+name,'重复')
    seen.add(label)
  })
}

const amount=integer(0,maxMoney),positive=integer(1,maxMoney),stat=integer(0,10)
const label=text(32),story=text(500),title=text(48)
const category=text(12)
const card={标题:title,故事:story}
const project={...card,总价:positive,基础月入:positive,精力消耗:stat,能力要求:stat,人脉要求:stat}
const choice={名称:label,结果:story}
const recovery=fields({名称:label,精力恢复:stat})
const restCard=fields({...card,休息:recovery,恢复营:fields({名称:label,精力恢复:stat,费用:amount}),还债:label},
  {牌:list(fields({...card,休息:label,恢复营:label,费用:amount,精力恢复:stat}))})
const planFields={现金:integer(-maxMoney,0),精力:integer(-10,10),人脉:stat,能力:stat,快乐:stat}
function planChange(value,path){
  fields({},planFields)(value,path)
  check(Object.values(value).some(change=>change!==0),path,'至少需要一项非零变化')
}
const familyCards={牌:list(fields({...card,行动:label,变化:planChange}))}
function settlement(item,path){
  fields({...card,额外收支:integer(-maxMoney,maxMoney)},{行动:label,变化:planChange})(item,path)
  check(!!item.行动===!!item.变化,path,'行动和变化必须一起填写')
}
const delta=integer(-10,10),payment=integer(-maxMoney,maxMoney)
const effect=(value,path)=>{
  fields({},{现金:payment,月薪:payment,月支出:payment,精力:delta,能力:delta,人脉:delta,快乐:delta})(value,path)
  check(Object.values(value).some(change=>change!==0),path,'至少需要一项非零变化')
}
const marketOption=fields({...choice,变化:effect})
const stock=fields({
  代码:(value,path)=>check(typeof value==='string'&&/^[A-Z][A-Z0-9]{2,5}$/.test(value),path,'须为 3 至 6 位大写字母或数字，首位为字母'),
  名称:text(8),起始股价:integer(1,10000),每手月分红:integer(0,10000),关联类别:oneOf(projectKinds)
})
function stocks(value,path){
  const names=new Set()
  list((item,place)=>{
    stock(item,place)
    const name=item.名称.trim()
    check(!names.has(name),place+'.名称','重复')
    names.add(name)
  },'代码',1,12)(value,path)
}
function range(value,path){
  fields({最低:amount,最高:amount,间隔:positive})(value,path)
  check(value.最高>=value.最低&&(value.最高-value.最低)%value.间隔===0,path,'最高不得低于最低，差额应能被间隔整除')
}
const protection=fields({名称:label,费用:positive,说明:text(80)},{可重复:oneOf([true])})
function protectionKey(key,path){
  check(typeof key==='string'&&/^\p{Unified_Ideograph}{1,12}$/u.test(key),path,'保障标识应为 1 至 12 个汉字')
}
function protectionCatalog(value,path){
  check(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length>0,path,'需要至少一项保障')
  for(const [key,item] of Object.entries(value)){
    protectionKey(key,path+'.'+key)
    protection(item,path+'.'+key)
  }
}
function setback(item,path){
  const charge=['意外','疾病','家庭'].includes(item?.类别)
  fields({...card,类别:oneOf(['失业','婚变','疾病','意外','家庭']),...(charge?{费用:positive}:{})},
    {需有子女:oneOf([true,false]),保障:protectionKey})(item,path)
  if(!item.保障) return
  check((item.保障==='保险')===(item.类别==='疾病'),path+'.保障','保险仅对应疾病牌，疾病牌只能使用保险')
  if(item.保障==='坡道') check(item.类别==='家庭',path+'.保障','坡道只适用于家庭牌')
}
function career(item,path){
  fields({名称:text(16),月薪:amount,月支出:amount,现金:amount,负债:amount,精力:stat,能力:stat,人脉:stat},
    {分类:category,账单:fields({税金:amount,住房支出:amount,信用卡负债:amount,信用卡月供:amount,其他负债月供:amount,每个孩子月支出:amount})})(item,path)
  if(!item.账单) return
  const bills=item.账单
  check(bills.税金+bills.住房支出<=item.月支出,path+'.账单','税金与住房支出不能超过月支出')
  check(bills.信用卡负债<=item.负债,path+'.账单','信用卡负债不能超过负债')
  check((bills.信用卡负债||!bills.信用卡月供)&&(bills.信用卡负债<item.负债||!bills.其他负债月供),path+'.账单','月供应有相应负债')
}
const schemas={
  伴侣:list(fields({姓名:text(16),职业:label,故事:story,形象:integer(0,11),肤色:integer(0,5),发长:integer(0,2)}),'姓名'),
  副业:list(fields(project)),金融:list(fields(project)),企业:list(fields(project)),
  房产:list(fields({...project,贷款比例:integer(0,99)})),
  觉察:list(fields({...card,选项:list(fields({名称:label,变化:effect}),'名称',2,6)})),
  行情:fields({牌:list(fields({...card,类别:oneOf([...projectKinds,'全部']),变动百分比:integer(-100,100)})),
    记录:label,复盘:marketOption,观望:marketOption},{股票:stocks}),
  逆流:fields({牌:list(setback),
    失业:fields({离职:fields(choice),引荐:fields({...choice,精力消耗:stat,人脉增加:stat})}),
    婚变:fields({和解:fields({...choice,费用:amount,精力消耗:stat}),离婚:fields({...choice,快乐减少:stat,过场台词:label,有子女台词:label})}),
    疾病:fields({治疗:fields({...choice,精力消耗:stat}),休养:fields({...choice,额外费用:amount,精力恢复:stat})}),
    意外与家庭:fields({自付:fields(choice),求助:fields({...choice,自付百分比:integer(0,100),精力消耗:stat,人脉要求:stat})})},
    {保障:protectionCatalog}),
  机会:fields({...card,考察费:fields(Object.fromEntries(projectKinds.map(kind=>[kind,amount]))),
    月入浮动百分比:integer(0,99),投资:fields({名称:label,结果:text(500,['标题'])}),放弃:fields({...choice,说明:story})},
    {保障概率百分比:integer(0,100),牌:list(fields({...card,方向:oneOf(projectKinds),月入修正百分比:integer(-99,100)}))}),
  慈善:fields({标题:title,故事:text(500,['比例']),捐赠百分比:integer(1,100),捐赠:text(32,['金额'])},
    {牌:list(fields({...card,行动:label,精力消耗:integer(1,10),人脉增加:stat,能力增加:stat,快乐增加:stat}))}),
  起点:restCard,精力补给:restCard,
  结婚:fields({标题:title,故事:text(500,['现金']),登记:label,过场台词:label,伴侣:fields({月薪:range,月支出:range,现金:range}),
    纪念日:fields({...card,名称:label,快乐增加:stat,精力恢复:stat})},familyCards),
  生子:fields({...card,生育:label,收养:label,生育台词:label,收养台词:label,每个孩子月支出:amount,精力消耗:stat,快乐增加:stat},familyCards),
  重启:fields({...card,复职故事:story,名称:label,精力恢复:stat},
    {牌:list(fields({...card,名称:label,精力恢复:stat}))}),
  梦想:fields({标题:title,故事:text(500,['梦想']),实现:text(32,['梦想']),
    目标:list(fields({名称:text(16),费用:positive},{分类:category,愿景:text(80)}),'名称',4,256)}),
  结算日:fields({标题:text(48,['月数']),故事:text(500,['落点','月数','月现金流']),名称:label},
    {口令:label,牌:list(settlement)}),
  职业:list(career,'名称',1,256)
}
function load(folder,key){
  const file=key+'.json',path=join(folder,file)
  let value
  try{
    const info=lstatSync(path)
    check(info.isFile()&&info.size<=maxFileBytes,file,'应为不超过 4 MB 的普通文件')
    const content=new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path))
    value=JSON.parse(content)
  }catch(error){
    const where=error.message.match(/line (\d+) column (\d+)/)
    const location=where?' 第 '+where[1]+' 行第 '+where[2]+' 列':''
    if(error instanceof SyntaxError) throw Error(file+location+' JSON 格式错误，请检查双引号、逗号和括号')
    if(error instanceof TypeError) throw Error(file+' 请以 UTF-8 保存')
    if(error.code) throw Error(file+' 无法读取，请检查文件是否存在及访问权限')
    throw error
  }
  schemas[key](value,file)
  if(key==='行情'&&!value.股票){
    check(folder!==bundled,file+'.股票','内置牌库缺少股票列表')
    value.股票=load(bundled,key).股票
  }
  if(key==='逆流'&&!value.保障){
    check(folder!==bundled,file+'.保障','内置牌库缺少保障配置')
    const defaults=load(bundled,key)
    value.保障=defaults.保障
    const byTitle=new Map(defaults.牌.map(item=>[item.标题,item]))
    for(const item of value.牌){
      const match=byTitle.get(item.标题)
      if(!item.保障&&match?.保障&&match.类别===item.类别) item.保障=match.保障
    }
  }
  if(key==='逆流'){
    value.牌.forEach((item,index)=>{
      const cover=item.类别==='疾病'?'保险':item.保障
      if(cover) check(Object.hasOwn(value.保障,cover),file+'.牌 第 '+(index+1)+' 项.保障','未定义保障「'+cover+'」')
    })
    check(value.牌.some(item=>!item.需有子女&&!['失业','婚变'].includes(item.类别)),
      file+'.牌','需要至少一张不要求子女的意外、疾病或家庭牌')
  }
  return value
}
const folder=directory()
export const catalog=Object.fromEntries(Object.keys(schemas).map(key=>[key,load(folder,key)]))
export const projects=Object.fromEntries(projectKinds.map(kind=>[kind,catalog[kind]]))
export const fees=Object.fromEntries(projectKinds.map(kind=>[kind==='金融'?'投资':kind,catalog.机会.考察费[kind]]))
export const format=(text,values)=>text.replace(/\{([^{}]*)\}/gu,(_,key)=>values[key])
