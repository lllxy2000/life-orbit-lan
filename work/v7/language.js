import {toEnglish} from './english.js'

const attributes=['aria-label','aria-description','title','placeholder','alt']
const sourceText=new WeakMap()
const languageKey='life-orbit-language'

export function language(){
  return document.documentElement.lang==='en'?'en':'zh'
}

function update(node,key,english,names){
  const value=key?node.getAttribute(key):node.data
  if(!value) return
  const saved=sourceText.get(node)
  const original=saved?.[key]?.translated===value?saved[key].original:value
  const translated=english?toEnglish(original,names):original
  if(translated===value) return
  const record=saved||{}
  record[key]={original,translated}
  sourceText.set(node,record)
  if(key) node.setAttribute(key,translated)
  else node.data=translated
}

export function installLanguage(onChange,playerNames){
  const toggle=document.getElementById('language')
  function visit(node,english,names){
    if(node.nodeType===Node.TEXT_NODE){
      if(node.parentElement?.closest('[translate=no],#life-player,script,style,textarea')) return
      update(node,'',english,names)
    }else if(node.nodeType===Node.ELEMENT_NODE&&!node.matches('[translate=no],#life-player,script,style,textarea')){
      for(const key of attributes) if(node.hasAttribute(key)) update(node,key,english,names)
      for(const child of node.childNodes) visit(child,english,names)
    }
  }
  const observer=new MutationObserver(changes=>{
    if(language()!=='en') return
    const names=playerNames()
    for(const change of changes){
      if(!change.target.isConnected) continue
      if(change.type==='attributes') update(change.target,change.attributeName,true,names)
      else if(change.type==='characterData') visit(change.target,true,names)
      else for(const element of change.addedNodes) if(element.isConnected) visit(element,true,names)
    }
  })
  function apply(next){
    observer.disconnect()
    const english=next==='en'
    document.documentElement.lang=english?'en':'zh-CN'
    toggle.textContent=english?'中文':'EN'
    toggle.lang=english?'zh-CN':'en'
    toggle.title=toggle.ariaLabel=english?'切换到中文':'Switch to English'
    visit(document.body,english,playerNames())
    if(english) observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributeFilter:attributes})
  }
  toggle.onclick=()=>{
    const next=language()==='en'?'zh':'en'
    try{localStorage.setItem(languageKey,next)}catch{}
    apply(next)
    onChange(next)
  }
  apply(language())
}
