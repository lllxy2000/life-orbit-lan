import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {get} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {WebSocket} from 'ws'
import {selectLanInterface,sameSubnet} from '../lan.mjs'

const netmask='255.255.255.0'
const network={address:'192.168.42.10',netmask}
const entry=address=>({family:'IPv4',internal:false,address,netmask})

test('只选择有效物理内网接口，多网卡优先 Wi-Fi，忽略回环、隧道和非私有地址',()=>{
  const ignored={
    lo0:[entry('127.0.0.1')],utun2:[entry('10.0.0.1')],bridge0:[entry('192.168.0.1')],
    en0:[{...entry('10.1.2.3'),internal:true},{...entry('fd00::1'),family:'IPv6'},
      {...entry('10.2.3.4'),netmask:'0.0.0.0'},...['172.15.1.1','172.32.0.1','169.254.0.5','100.64.0.2','203.0.113.1'].map(entry)]
  }
  assert.equal(selectLanInterface(ignored),undefined)
  const adapters={...ignored,en1:[entry('10.0.0.17')],en2:[entry(network.address)]}
  assert.deepEqual(selectLanInterface(adapters,'en2'),network)
  assert.deepEqual(selectLanInterface(adapters,'utun2'),{address:'10.0.0.17',netmask})
})

test('按掩码判断同网段，支持非整字节掩码，拒绝非私有、异网段和无效来源',()=>{
  assert(sameSubnet(network,'192.168.42.77'))
  for(const address of ['192.168.43.77','127.0.0.1','::1','::ffff:192.168.42.77','192.168.42.999',undefined])
    assert.equal(sameSubnet(network,address),false)
  const subnet={address:'10.1.9.1',netmask:'255.255.252.0'}
  assert(sameSubnet(subnet,'10.1.11.254'))
  assert(!sameSubnet(subnet,'10.1.12.1'))
  for(const address of ['172.16.0.1','172.31.255.1']) assert(sameSubnet({address,netmask},address))
  assert(!sameSubnet({address:'203.0.113.1',netmask},'203.0.113.2'))
})

const simulation=`
import os from 'node:os'
import {Server,Socket} from 'node:net'
import {syncBuiltinESMExports} from 'node:module'
const adapter=${JSON.stringify(entry(network.address))}
let scans=0
os.networkInterfaces=()=>++scans===1?{}:{en0:[adapter]}
syncBuiltinESMExports()
Socket.prototype.connect=globalThis.fetch=()=>{throw Error('测试禁止外连')}
const listen=Server.prototype.listen
Server.prototype.listen=function(port,host,callback){
  if(host===adapter.address){
    this.prependListener('connection',socket=>Object.defineProperties(socket,{
      localAddress:{value:adapter.address},remoteAddress:{value:'192.168.42.88'}
    }))
  }else if(host!=='127.0.0.1') throw Error('测试只接受本机回环监听')
  return listen.call(this,port,'127.0.0.1',callback)
}
await import('./server.mjs')
`

test('本机开局不读取网卡，主动切换局域网后校验邀请、来源、权限及端口关闭',async context=>{
  const home=mkdtempSync(join(tmpdir(),'orbit-lan-'))
  const server=spawn(process.execPath,['--input-type=module','--eval',simulation],{
    cwd:new URL('../',import.meta.url),env:{HOME:home,PORT:'0'},stdio:['ignore','pipe','pipe']
  })
  const clients=[],signal=AbortSignal.timeout(12000)
  context.after(async()=>{
    for(const client of clients) client.terminate()
    if(server.exitCode===null&&server.signalCode===null){
      const stopped=once(server,'exit')
      server.kill()
      await stopped
    }
    rmSync(home,{recursive:true,force:true})
  })
  function page(url,host=url.host){
    return new Promise((resolve,reject)=>{
      get({host:'127.0.0.1',port:url.port,headers:{Host:host},agent:false,signal},response=>{
        response.resume()
        resolve(response)
      }).on('error',reject)
    })
  }
  async function connect(url,origin=url.origin,path='/live'){
    const client=new WebSocket('ws://127.0.0.1:'+url.port+path,{origin,headers:{Host:url.host}})
    clients.push(client)
    await once(client,'open',{signal})
    return async(action,match)=>{
      const response=new Promise((resolve,reject)=>{
        function receive(bytes){
          const data=JSON.parse(bytes.toString())
          if(!match(data)) return
          client.off('message',receive)
          signal.removeEventListener('abort',abort)
          resolve(data)
        }
        function abort(){reject(Error('等待回应超时 '+action.type))}
        signal.addEventListener('abort',abort,{once:true})
        client.on('message',receive)
      })
      client.send(JSON.stringify(action))
      return response
    }
  }
  const [line]=await once(server.stdout,'data',{signal})
  const local=new URL(line.toString().trim())
  assert.equal(local.hostname,'127.0.0.1')
  const owner=await connect(local)
  const first=await owner({type:'enter',host:local.hash.slice(6),name:'房主'},data=>data.key)
  assert.equal(first.invite.state,'solo')
  assert.equal(new URL(first.invite.local).origin,local.origin)
  await assert.rejects(connect(local,'https://untrusted.invalid'),{code:'ECONNRESET'})
  const legacy=await owner({type:'retry',online:true,backup:true},data=>data.invite)
  assert.equal(legacy.invite.state,'solo')
  assert.equal(new URL(legacy.invite.local).origin,local.origin)
  const retry={type:'retry',lan:true}
  const offline=await owner(retry,data=>data.invite)
  assert(offline.invite.lan&&offline.invite.state==='failed')
  const openLan=async()=>new URL((await owner(retry,data=>data.invite?.state==='ready')).invite.url)
  const previous=await openLan(),current=await openLan()
  assert.equal(current.hostname,network.address)
  assert.match(current.hash,/^#join=[\w-]+$/)
  assert.notEqual(previous.hash,current.hash)
  await assert.rejects(page(previous),{code:'ECONNREFUSED'})
  assert.equal((await page(current,'untrusted.invalid')).statusCode,403)
  const homePage=await page(current)
  assert.equal(homePage.statusCode,200)
  assert(homePage.headers['content-security-policy'].includes('ws://'+current.host))
  await assert.rejects(connect(current,local.origin),{code:'ECONNRESET'})
  await assert.rejects(connect(current,current.origin,'/asr'),{code:'ECONNRESET'})
  const guest=await connect(current)
  const enter={type:'enter',name:'访客',join:current.hash.slice(6)}
  assert((await guest({...enter,join:previous.hash.slice(6)},data=>data.entry)).error)
  assert((await guest({...enter,host:local.hash.slice(6)},data=>data.entry)).error)
  const seated=await guest(enter,data=>data.state)
  assert.equal(seated.seat,1)
  assert.equal(seated.invite,undefined)
  for(const type of ['start','retry','voice','camera','address'])
    assert((await guest({type,enable:true},data=>data.error||data.state)).error)
  assert((await owner(retry,data=>data.error||data.invite)).error)
  await owner({type:'leave'},data=>data.ended)
  await assert.rejects(page(current),{code:'ECONNREFUSED'})
})
