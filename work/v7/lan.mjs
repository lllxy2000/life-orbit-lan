import {execFileSync,spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {isIPv4} from 'node:net'
import {networkInterfaces} from 'node:os'

const privateRange=/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/
const privateAddress=value=>isIPv4(value)&&privateRange.test(value)

export function selectLanInterface(interfaces,wifiName=''){
  const names=Object.keys(interfaces).filter(name=>/^en\d+$/.test(name))
  names.sort((first,second)=>Number(second===wifiName)-Number(first===wifiName)||first.localeCompare(second,'en',{numeric:true}))
  for(const name of names){
    for(const item of interfaces[name]||[]){
      if(item.family!=='IPv4'||item.internal||!privateAddress(item.address)||!isIPv4(item.netmask)||
        item.netmask==='0.0.0.0'||item.netmask==='255.255.255.255') continue
      return {address:item.address,netmask:item.netmask}
    }
  }
}

export function sameSubnet(network,remoteAddress){
  if(!privateAddress(remoteAddress)||!privateAddress(network.address)||!isIPv4(network.netmask)) return false
  const local=network.address.split('.'),remote=remoteAddress.split('.')
  return network.netmask.split('.').every((mask,index)=>(local[index]&mask)===(remote[index]&mask))
}

function wifiDevice(){
  try{
    const order=execFileSync('/usr/sbin/networksetup',['-listnetworkserviceorder'],{
      encoding:'utf8',timeout:1200,stdio:['ignore','pipe','ignore']
    })
    return order.match(/Hardware Port: (?:Wi-Fi|AirPort), Device: (en\d+)\)/i)?.[1]
  }catch{return ''}
}

function qrCode(url){
  return new Promise((resolve,reject)=>{
    if(!process.env.QR_HELPER) return reject(Error('缺少二维码工具'))
    const helper=spawn(process.env.QR_HELPER,['--qr'],{timeout:8000,stdio:['pipe','pipe','ignore']})
    const output=[]
    helper.stdin.on('error',reject)
    helper.on('error',reject)
    helper.stdout.on('data',data=>output.push(data))
    helper.on('close',code=>{
      const png=Buffer.concat(output)
      if(code!==0||png.length<100) reject(Error('无法生成二维码'))
      else resolve(png.toString('base64'))
    })
    helper.stdin.end(url)
  })
}

export function createLan({serve,upgrade,update}){
  let active
  const clients=new Set()
  function stop(){
    const listener=active
    active=null
    if(!listener) return
    listener.close()
    listener.closeAllConnections()
    for(const client of clients) client.end()
    clients.clear()
  }
  function start(code){
    stop()
    let network
    try{
      const interfaces=networkInterfaces()
      const multiple=Object.keys(interfaces).filter(name=>/^en\d+$/.test(name)&&interfaces[name]?.some(item=>privateAddress(item.address))).length>1
      network=selectLanInterface(interfaces,multiple?wifiDevice():'')
    }catch{}
    if(!network) return update({lan:true,state:'failed',message:'未找到可用的内网 IPv4 地址。请连接 Wi-Fi 后重试。'})
    update({lan:true,state:'pending'})
    let authority
    const allowed=request=>listener===active&&authority&&request.headers.host===authority&&
      request.socket.localAddress===network.address&&sameSubnet(network,request.socket.remoteAddress)
    const listener=active=createServer((request,response)=>{
      if(!allowed(request)) return response.writeHead(403).end()
      serve(request,response,'ws://'+authority)
    })
    listener.on('upgrade',(request,socket,head)=>{
      if(!allowed(request)||request.url!=='/live'||request.headers.origin!=='http://'+authority) return socket.destroy()
      clients.add(socket)
      socket.once('close',()=>clients.delete(socket))
      upgrade(request,socket,head)
    })
    listener.on('error',()=>{
      if(active!==listener) return
      stop()
      update({lan:true,state:'failed',message:'局域网开房失败。请检查 Wi-Fi 和 Mac 的本地网络权限，再重试。'})
    })
    listener.listen(0,network.address,async()=>{
      if(active!==listener) return listener.close()
      authority=network.address+':'+listener.address().port
      const url='http://'+authority+'/#join='+code
      const qr=await qrCode(url).catch(()=>'')
      if(active===listener) update({lan:true,state:'ready',url,qr})
    })
  }
  return {start,stop}
}
