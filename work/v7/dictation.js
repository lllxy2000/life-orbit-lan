import {transcribe} from './speech-input.js'

let consented=false,active=null

export function dictationButton(id){
  if(!['name','profile'].includes(id)) return ''
  const target=id==='profile'?'':'aria-controls="'+id+'"'
  return `<button type="button" data-dictate="start" data-purpose="${id}" ${target} aria-pressed="false">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5a3 3 0 0 0-6 0v7a3 3 0 0 0 6 0ZM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/></svg><span>${id==='profile'?'语音选择':'语音输入'}</span>
  </button>
  <small class="dictation-status" role="status"></small>
  <button type="button" class="soft" data-dictate="finish" hidden>说完了</button>
  <div class="dictation-consent" role="group" aria-label="语音输入授权" hidden>
    <div>每次点按录一句，最长 10 秒。语音由本机转给语音服务识别，可能消耗接口额度。游戏不保存录音。选人和职业会按指令更新，昵称由你确认。</div>
    <button type="button" data-dictate="decline" class="soft">手动操作</button>
    <button type="button" data-dictate="allow" class="primary">同意并说一句</button>
  </div>`
}

export function selectionField(id){
  const example=id==='cast-voice'?'说“江屿，小麦色，短发”或“选定主角”':'说“选林晚，长发，职业产品经理”'
  return `<div id="${id}" class="dictation-field profile-voice">
    <div class="speech-example">${example}</div>${dictationButton('profile')}
    <div class="spoken-options"></div></div>`
}

function current(request){
  return request===active&&!document.hidden&&request.field.isConnected&&
    request.field.closest('dialog')===document.querySelector('dialog[open]')
}

function finish(message=''){
  if(!active) return
  const {button,consent,status,observer,session,done,label}=active
  active=null
  observer.disconnect()
  consent.hidden=done.hidden=true
  button.setAttribute('aria-pressed','false')
  button.querySelector('span').textContent=label
  status.textContent=message
  session?.close()
}

export function stopDictation(){finish()}
export function resetDictation(){finish();consented=false}
export function dictating(){return !!active?.session}

export function installDictation({authorize,onProfile,recognize=transcribe}){
  function listen(request){
    const {button,input,consent,purpose,field,status,done}=request
    consent.hidden=true
    button.setAttribute('aria-pressed','true')
    button.querySelector('span').textContent='取消'
    try{
      request.session=recognize({
        purpose,auth:authorize(purpose),
        status(text,listening){
          if(!current(request)) return
          status.textContent=text
          done.hidden=!listening
        },
        error(message){if(current(request)) finish(message)},
        result(text){
          if(!current(request)) return
          const value=text.trim().replace(/[。！？、，,.!?；;…\s]+$/u,'')
          if(!value) return finish('没听清，请再试一次。')
          if(purpose==='profile'){
            finish()
            return onProfile(value,field)
          }
          if(input.maxLength>0&&value.length>input.maxLength) return finish('内容过长，请说短一点或手动输入。')
          finish('已填入，请核对后确认。')
          input.value=value
          input.dispatchEvent(new Event('input',{bubbles:true}))
        }
      })
    }catch{finish('无法启动语音输入，请检查麦克风或手动操作。')}
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button[data-dictate]')
    if(!button){
      if(active&&!active.field.contains(event.target)) finish()
      return
    }
    const field=button.closest('.dictation-field')
    if(!field||document.hidden) return
    const action=button.dataset.dictate
    if(action!=='start'){
      if(!active||active.field!==field||!current(active)) return
      if(action==='finish') return active.session?.finish()
      if(active.consent.hidden) return
      if(action==='decline'){
        const input=active.input
        finish()
        input?.focus()
      }else if(action==='allow'){
        consented=true
        listen(active)
      }
      return
    }
    if(active?.field===field) return finish()
    finish()
    const purpose=button.dataset.purpose,input=field.querySelector('input')
    if(purpose!=='profile'&&!input) return
    const status=field.querySelector('.dictation-status'),consent=field.querySelector('.dictation-consent')
    const done=field.querySelector('[data-dictate=finish]'),label=button.querySelector('span').textContent
    const observer=new MutationObserver(()=>{if(active===request&&!current(request)) finish()})
    const request=active={input,button,field,purpose,consent,status,observer,done,label}
    if(!current(request)) return finish()
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']})
    field.querySelector('.spoken-options')?.replaceChildren()
    status.textContent=''
    if(consented) return listen(request)
    consent.hidden=false
    consent.querySelector('button').focus()
  })
  document.addEventListener('input',event=>{if(event.target===active?.input) finish()})
  document.addEventListener('submit',stopDictation,true)
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&active){
      event.preventDefault()
      finish()
    }
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish()})
  window.addEventListener('pagehide',stopDictation)
}
