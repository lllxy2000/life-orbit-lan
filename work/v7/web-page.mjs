import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'

function browserScript(read){
  const modules=new Map(),visiting=new Set(),blocks=[]
  function include(path){
    if(modules.has(path)) return modules.get(path)
    if(visiting.has(path)) throw Error('页面模块循环引用 '+path)
    visiting.add(path)
    const exports=[]
    const source=read(path,'text/javascript')
      .replace(/^import \{([\w, ]+)\} from '\.\/([\w-]+\.m?js)'$/gm,(_,names,dependency)=>
        `const {${names}}=${include('/'+dependency)};`)
      .replace(/^export (function|const) (\w+)/gm,(_,kind,name)=>{
        exports.push(name)
        return kind+' '+name
      })
      .replace(/^export \{([\w, ]+)\}$/gm,(_,names)=>{
        exports.push(names)
        return ''
      })
    if(/^(?:import|export)\b/m.test(source)||/<\/script/i.test(source)) throw Error('页面模块无法合并 '+path)
    const reference='module'+modules.size
    blocks.push(`const ${reference}=(()=>{\n${source}\nreturn {${exports.join(',')}}\n})();`)
    modules.set(path,reference)
    visiting.delete(path)
    return reference
  }
  include('/app.js')
  return `(function(){'use strict';\n${blocks.join('\n')}\n})();`
}

export function createWebPage(files){
  function read(path,expected){
    const entry=files.get(path)
    if(!entry||entry[1]!==expected) throw Error('页面资源不可用 '+path)
    return entry[0].toString('utf8').replace(/\r\n?/g,'\n')
  }
  const city=encodeURIComponent(read('/horizon.svg','image/svg+xml'))
  const page=read('/','text/html')
    .replace(/<link rel="stylesheet" href="(\/[\w-]+\.css)">/g,(_,path)=>'<style>'+read(path,'text/css')+'</style>')
    .replace('<script type="module" src="/app.js"></script>',()=>'<script>'+browserScript(read)+'</script>')
    .replace('<style id="city"></style>',()=>`<style>.sky{--city:url("data:image/svg+xml,${city}")}</style>`)
  const scripts=Array.from(page.matchAll(/<script>([\s\S]*?)<\/script>/g),match=>
    "'sha256-"+createHash('sha256').update(match[1]).digest('base64')+"'")
  if(scripts.length!==2||page.includes('<link rel="stylesheet"')) throw Error('首页资源未能打包')
  const raw=Buffer.from(page)
  return {raw,compressed:gzipSync(raw),policy:scripts.join(' ')}
}

export function acceptsGzip(header=''){
  return header.split(',').some(value=>/^\s*gzip\s*(?:;\s*q\s*=\s*(?:1(?:\.0{1,3})?|0?\.\d{1,3})\s*)?$/i.test(value)&&
    !/=\s*0?\.0+\s*$/.test(value))
}
