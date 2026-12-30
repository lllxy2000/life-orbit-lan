import test from 'node:test'
import assert from 'node:assert/strict'
import {dictationButton,installDictation,resetDictation,stopDictation} from '../dictation.js'


function simulatedPage(context,id='name'){
  const listeners={},requests=[],changes=[],profiles=[]
  const addEventListener=(name,handler)=>{listeners[name]=handler}
  const dialog=id==='name'?{open:true}:null
  const input={id,value:'',isConnected:true,maxLength:id==='name'?12:-1,
    closest:()=>dialog,focus(){this.focused=true},dispatchEvent(event){changes.push(event.type)}}
  const status={},label={textContent:'语音输入'},done={hidden:true}
  const consent={hidden:true,querySelector:()=>({focus(){}})}
  const field={get isConnected(){return input.isConnected},closest:()=>dialog,
    querySelector:selector=>({'[data-dictate=finish]':done,'input':id==='profile'?null:input,'.dictation-consent':consent,'.dictation-status':status})[selector]}
  const click=action=>{
    const button={dataset:{dictate:action,purpose:id},querySelector:()=>label,setAttribute(){},
      closest:selector=>selector==='.dictation-field'?field:button}
    listeners.click({target:button})
  }
  let mutation
  globalThis.MutationObserver=class{
    constructor(handler){mutation=handler}
    observe(){}
    disconnect(){mutation=null}
  }
  globalThis.document={addEventListener,hidden:false,querySelector:()=>dialog?.open?dialog:null}
  globalThis.window={addEventListener}
  context.after(()=>{
    resetDictation()
    delete globalThis.MutationObserver
    delete globalThis.window
    delete globalThis.document
  })
  installDictation({
    authorize:purpose=>({key:'模拟座位',purpose}),
    onProfile:text=>profiles.push(text),
    recognize:options=>{
      const session={...options,finish(){this.ending=true},close(){this.stopped=true}}
      requests.push(session)
      return session
    }
  })
  function allow(){
    click('start')
    click('allow')
    return requests.at(-1)
  }
  return {click,allow,requests,profiles,done,changes,input,consent,status,label,listeners,dialog,mutate:()=>mutation?.()}
}

test('点按和本次同意都具备才听写，拒绝可手动输入，换玩家后再次询问',context=>{
  assert.match(dictationButton('name'),/type="button"/)
  assert.equal(dictationButton('phrase'),'')
  assert.equal(dictationButton('other'),'')
  const {click,allow,requests,changes,input,consent}=simulatedPage(context)
  click('start')
  assert.equal(consent.hidden,false)
  click('decline')
  assert.equal(input.focused,true)
  assert.equal(consent.hidden,true)
  assert.equal(requests.length,0)
  const recognition=allow()
  assert.equal(recognition.purpose,'name')
  assert.equal(recognition.auth.key,'模拟座位')
  recognition.result(' 林晚。')
  assert.equal(input.value,'林晚')
  assert.deepEqual(changes,['input'])
  assert.ok(recognition.stopped)
  click('start')
  assert.equal(requests.length,2)
  resetDictation()
  click('start')
  assert.equal(requests.length,2)
  assert.equal(consent.hidden,false)
})

test('昵称忽略末尾标点，取消后的旧结果与手动编辑互不覆盖',context=>{
  const {click,allow,requests,changes,input,listeners}=simulatedPage(context)
  const first=allow(),late=first.result
  click('start')
  assert.ok(first.stopped)
  click('start')
  late('上一轮')
  assert.equal(input.value,'')
  requests.at(-1).result('小夏！')
  assert.equal(input.value,'小夏')
  assert.deepEqual(changes,['input'])
  click('start')
  const active=requests.at(-1),pending=active.result
  input.value='手动填写'
  listeners.input({target:input})
  pending('无效')
  assert.ok(active.stopped)
  assert.equal(input.value,'手动填写')
})

test('关闭弹窗、切走、断线或替换输入框后结束识别，迟到的结果无效',context=>{
  const {allow,dialog,input,mutate,listeners}=simulatedPage(context)
  const close=allow()
  dialog.open=false
  mutate()
  assert.ok(close.stopped)
  dialog.open=true
  const hidden=allow()
  document.hidden=true
  listeners.visibilitychange()
  assert.ok(hidden.stopped)
  document.hidden=false
  const disconnected=allow()
  stopDictation()
  assert.ok(disconnected.stopped)
  const replaced=allow()
  input.isConnected=false
  replaced.result('已过期')
  mutate()
  assert.ok(replaced.stopped)
  assert.equal(input.value,'')
})

test('超时、权限被拒、超长昵称及 API 未配置时保留原输入',context=>{
  const {click,allow,requests,status,input}=simulatedPage(context)
  input.value='小夏'
  const expired=allow()
  expired.error('连接超时')
  assert.ok(expired.stopped)
  assert.match(status.textContent,/超时/)
  allow().error('未获得麦克风权限')
  assert.match(status.textContent,/权限/)
  allow().result('长'.repeat(13))
  assert.match(status.textContent,/过长/)
  allow().error('房主尚未配置语音识别服务')
  assert.match(status.textContent,/未配置/)
  assert.equal(requests.length,4)
  assert.equal(input.value,'小夏')
})

test('选角只在同意后发送一句，点说完了等待转写，离开后忽略结果',context=>{
  const {click,allow,profiles,done,requests}=simulatedPage(context,'profile')
  const session=allow()
  assert.equal(session.purpose,'profile')
  session.status('请说出你的选择',true)
  assert(!done.hidden)
  click('finish')
  assert(session.ending)
  assert.equal(profiles.length,0)
  session.result('林晚，长发，产品经理。')
  assert.deepEqual(profiles,['林晚，长发，产品经理'])
  assert(session.stopped)
  click('start')
  const later=requests.at(-1)
  resetDictation()
  later.result('江屿')
  assert.equal(profiles.length,1)
})
