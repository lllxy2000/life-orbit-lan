import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import {copyFileSync,cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {catalog} from '../cards/loader.mjs'

const source=fileURLToPath(new URL('../',import.meta.url))
const videos=['marriage','birth','adoption','divorce'].map(name=>'media/scenes/'+name+'.mp4')
const images=['media/plain.webp','media/high.webp','media/storm.webp','media/actors/00a.webp',
  'media/actors/112b.webp','media/tiles/chance.webp']
const scripts=['app.js','language.js','english.js','english-ui.js','english-a.js','english-b.js','english-c.js','english-commands.js','tutorial.js','camera.js','speech-input.js','profile-commands.mjs','coach.js','coach.mjs','cast.js','chapters.js','deck.js','table.js','board.js','voice.js','journey.js','economy.mjs','stage.js','dictation.js']

function externalGame(folder,edit){
  const game=join(folder,'演示.app','Contents','Resources','game')
  const cards=join(folder,'牌库')
  mkdirSync(cards)
  for(const sub of ['cards','media/actors','media/tiles','media/scenes']) mkdirSync(join(game,sub),{recursive:true})
  const files=['server.mjs','web-page.mjs','access.mjs','asr-channel.mjs','asr.mjs','camera.css','narration.mjs','coach.css','tutorial.css','game.mjs','cards.mjs','cards/loader.mjs','credentials.mjs',
    'lan.mjs','presenter.mjs','realtime.mjs','voice-provider.mjs','session-log.mjs','english.css','index.html','style.css','cast.css','chapters.css',
    'journey.css','dictation.css','stage.css','deck.css','table.css','board.css','cosmos.svg','horizon.svg','age20.svg','age30.svg','age40.svg','age50.svg',...scripts]
  for(const file of files) copyFileSync(join(source,file),join(game,file))
  cpSync(fileURLToPath(new URL('.',import.meta.resolve('ws'))),join(game,'node_modules','ws'),{recursive:true,dereference:true})
  for(const key of Object.keys(catalog)){
    const name=key+'.json'
    copyFileSync(join(source,'cards',name),join(game,'cards',name))
    copyFileSync(join(source,'cards',name),join(cards,name))
  }
  edit(cards)
  return game
}

async function localServer(context,edit){
  const folder=mkdtempSync(join(tmpdir(),'orbit-http-'))
  const home=join(folder,'home')
  let child
  context.after(async()=>{
    if(child?.pid&&child.exitCode===null&&child.signalCode===null){
      const stopped=once(child,'exit')
      child.kill('SIGTERM')
      await stopped
    }
    rmSync(folder,{recursive:true,force:true})
  })
  mkdirSync(home)
  const game=edit?externalGame(folder,edit):source
  child=spawn(process.execPath,[join(game,'server.mjs')],{
    cwd:folder,env:{PORT:'0',HOME:home},stdio:['ignore','pipe','pipe']
  })
  const lines=createInterface({input:child.stdout})
  const port=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('等待本地主机启动超时')),10000)
    child.once('error',reject)
    child.once('exit',code=>{
      clearTimeout(timer)
      reject(Error('本地主机启动失败，退出码 '+code))
    })
    lines.on('line',line=>{
      const address=/^http:\/\/127\.0\.0\.1:(\d+)\//.exec(line)
      if(!address) return
      clearTimeout(timer)
      resolve(Number(address[1]))
    })
  })
  function send(path,method='GET',range,extra={}){
    const headers=range?{...extra,Range:range}:extra
    return new Promise((resolve,reject)=>{
    const query=request({host:'127.0.0.1',port,path,method,headers,agent:false},response=>{
      const parts=[]
      response.on('data',part=>parts.push(part))
      response.on('error',reject)
      response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(parts)}))
    })
    query.on('error',reject)
    query.setTimeout(5000,()=>query.destroy(Error('本地 HTTP 请求超时')))
    query.end()
    })
  }
  send.origin='http://127.0.0.1:'+port
  return send
}

test('四段人生动画的完整内容、HEAD、首尾分段和无效区间',async context=>{
  const send=await localServer(context)
  for(const file of videos){
    const path='/'+file
    const expected=readFileSync(join(source,file))
    const size=expected.length
    assert.equal(expected.toString('ascii',4,8),'ftyp')
    for(const method of ['GET','HEAD']){
      const result=await send(path,method)
      assert.equal(result.status,200)
      assert.equal(result.headers['content-type'],'video/mp4')
      assert.equal(result.headers['accept-ranges'],'bytes')
      assert.equal(result.headers['content-length'],String(size))
      assert.equal(result.headers['content-range'],undefined)
      assert(result.body.equals(method==='GET'?expected:Buffer.alloc(0)))
    }
    for(const [range,start,end] of [
      ['bytes=0-1',0,1],['bytes=7-95',7,95],['bytes=-48',size-48,size-1],
      ['bytes='+(size-64)+'-',size-64,size-1],['bytes='+(size-5)+'-'+(size+20),size-5,size-1]
    ]){
      const result=await send(path,'GET',range)
      assert.equal(result.status,206)
      assert.equal(result.headers['content-range'],'bytes '+start+'-'+end+'/'+size)
      assert.equal(result.headers['content-length'],String(end-start+1))
      assert(result.body.equals(expected.subarray(start,end+1)))
    }
    for(const range of ['bytes='+size+'-','bytes=9-3','bytes=-0','bytes=-','bytes=1-2,4-5']){
      const result=await send(path,'GET',range)
      assert.equal(result.status,416)
      assert.equal(result.headers['content-range'],'bytes */'+size)
      assert.equal(result.body.length,0)
    }
  }
})

test('邀请首屏内置样式、模块和背景，先启动再绘制远景，代码与 CSP 匹配',async context=>{
  const send=await localServer(context)
  const {body,headers}=await send('/')
  const page=body.toString()
  assert.doesNotMatch(page,/<link rel="stylesheet"|<script[^>]*\ssrc=|url\(['"]?\/horizon\.svg/)
  assert.match(page,/id="boot-retry"/)
  assert.match(page,/location\.reload\(\)/)
  const scripts=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  assert.equal(scripts.length,2)
  assert(page.indexOf('id="boot"')<scripts[0].index)
  assert(scripts[1].index<page.indexOf('data:image/svg+xml,'))
  assert.match(scripts[1][1],/function nameForm\(/)
  assert.match(headers['content-security-policy'],/connect-src 'self' ws:\/\/127\.0\.0\.1:\*$/)
  assert.doesNotMatch(page,/button\('(?:online|backup)'/)
  const policy=headers['content-security-policy'].split('script-src ')[1].split(';')[0]
  assert(!policy.includes("'unsafe-inline'"))
  for(const [,source] of scripts){
    new Script(source)
    const digest=createHash('sha256').update(source).digest('base64')
    assert(policy.includes("'sha256-"+digest+"'"))
  }
  assert.equal(headers['access-control-allow-origin'],undefined)
  const remote=await send('/','GET',null,{Origin:'https://untrusted.invalid'})
  assert.equal(remote.headers['access-control-allow-origin'],undefined)
  const local=await send('/','GET',null,{Origin:send.origin})
  assert.equal(local.headers['access-control-allow-origin'],send.origin)
  assert.equal((await send('/web-page.mjs')).status,404)
  assert.equal((await send('/lan.mjs')).status,404)
})

test('邀请页可协商 gzip，禁用压缩、HEAD 和转发链接仍然正确',async context=>{
  const send=await localServer(context)
  const plain=await send('/')
  const headers={'Accept-Encoding':'br, gzip, deflate'}
  const compressed=await send('/?from=chat','GET',null,headers)
  assert.equal(compressed.headers['content-encoding'],'gzip')
  assert.match(compressed.headers.vary,/Accept-Encoding/)
  assert(gunzipSync(compressed.body).equals(plain.body))
  assert(compressed.body.length<plain.body.length/2)
  const head=await send('/','HEAD',null,headers)
  assert.equal(head.headers['content-length'],String(compressed.body.length))
  assert.equal(head.body.length,0)
  for(const value of ['br','gzip;q=0','gzip;q=0.00, br']){
    const res=await send('/','GET',null,{'Accept-Encoding':value})
    assert.equal(res.headers['content-encoding'],undefined)
    assert(res.body.equals(plain.body))
  }
})

test('链接附带转发参数仍返回邀请页，敏感路径继续拒绝',async context=>{
  const send=await localServer(context)
  const home=await send('/')
  const forwarded=await send('/?from=chat&source=share')
  assert.equal(forwarded.status,200)
  assert(forwarded.body.equals(home.body))
  assert.equal(forwarded.headers['referrer-policy'],'no-referrer')
  assert.equal((await send('/server.mjs?from=chat')).status,404)
  assert.equal((await send('/admin/state?from=chat')).status,404)
})

test('本地图片和脚本与源文件一致，牌库及服务端模块不对外提供',async context=>{
  const send=await localServer(context)
  for(const file of [...images,...scripts]){
    const result=await send('/'+file)
    assert.equal(result.status,200,file)
    assert.equal(result.headers['content-type'],images.includes(file)?'image/webp':'text/javascript; charset=utf-8')
    assert(result.body.equals(readFileSync(join(source,file))),file)
  }
  const privateFiles=['/realtime.mjs','/voice-provider.mjs','/voice.json','/credentials.mjs','/access.mjs','/voice-access.json','/manager.js','/manager.html','/authorization.mjs','/admin/state','/asr.mjs','/asr-channel.mjs','/narration.mjs','/narration/unknown.wav','/narration/toString.wav','/cards/','/cards.mjs','/cards/loader.mjs','/game.mjs','/server.mjs',
    '/session-log.mjs','/'+encodeURIComponent('小星会话-2026-12-25.csv'),'/logs/',
    ...Object.keys(catalog).map(name=>'/cards/'+encodeURIComponent(name)+'.json')]
  for(const path of privateFiles){
    const result=await send(path)
    assert.equal(result.status,404,path)
    assert.equal(result.body.length,0,path)
  }
})

for(const [name,edit,detail] of [
  ['缺少外置牌组',file=>rmSync(file),/副业\.json.*无法读取/],
  ['外置 JSON 语法错误',file=>writeFileSync(file,'[{'),/副业\.json.*JSON 格式错误/],
  ['外置牌面数值错误',file=>writeFileSync(file,JSON.stringify([{...catalog.副业[0],总价:-1}])),/副业\.json 第 1 项\.总价/]
]){
  test(name+'时首页提示修复和重启',async context=>{
    const send=await localServer(context,cards=>edit(join(cards,'副业.json')))
    const result=await send('/')
    assert.equal(result.status,503)
    assert.equal(result.headers['content-type'],'text/plain; charset=utf-8')
    assert.equal(result.headers['cache-control'],'no-store')
    const message=result.body.toString()
    assert.match(message,/无法载入牌库/)
    assert.match(message,detail)
    assert.match(message,/重新启动/)
  })
}
