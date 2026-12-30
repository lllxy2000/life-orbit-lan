import {WebSocket} from 'ws'

const audioBytes=1280
const maxImageBytes=96*1024
const maxMessageBytes=132*1024
const maxImageSide=1920
const maxSubtitleLength=300
const seatValid=seat=>Number.isInteger(seat)&&seat>=0&&seat<6

function endpoint(url,token){
  if(typeof url!=='string'||typeof token!=='string'||!/^[!-~]{0,4096}$/.test(token)) return
  try{
    const address=new URL(url)
    if(address.username||address.password||address.hash) return
    if(address.protocol==='wss:'||(address.protocol==='ws:'&&address.hostname==='127.0.0.1')) return address
  }catch{return}
}

function validImage(buffer){
  if(!Buffer.isBuffer(buffer)||buffer.length<16||buffer.length>maxImageBytes||
    buffer.readUInt16BE(0)!==0xffd8||buffer.readUInt16BE(buffer.length-2)!==0xffd9) return false
  let offset=2,hasFrame=false
  while(offset+4<buffer.length-2&&buffer[offset]===0xff){
    const marker=buffer[offset+1]
    const size=buffer.readUInt16BE(offset+2)
    if(size<2||offset+size+2>buffer.length-2) return false
    if(marker===0xc0||marker===0xc1||marker===0xc2){
      if(size<11||hasFrame) return false
      const height=buffer.readUInt16BE(offset+5),width=buffer.readUInt16BE(offset+7)
      if(!width||!height||height>maxImageSide||width>maxImageSide) return false
      hasFrame=true
    }
    if(marker===0xda) return hasFrame&&size>=8&&offset+size+2<buffer.length-2
    offset+=size+2
  }
  return false
}

function decode(text,limit){
  if(typeof text!=='string'||text.length>Math.ceil(limit/3)*4) return
  const bytes=Buffer.from(text,'base64')
  if(bytes.length<=limit&&bytes.toString('base64')===text) return bytes
}

export function createPresenter({url='',token='',emit,audio}){
  const address=endpoint(url,token)
  let socket,heartbeat,state='offline'
  function status(next){
    if(state===next) return
    state=next
    emit({type:'status',state})
  }
  function disconnect(next){
    const previous=socket
    socket=undefined
    clearInterval(heartbeat)
    previous?.terminate()
    status(next)
  }
  function start(){
    if(socket) return
    if(!address) return status('error')
    try{
      socket=new WebSocket(address,{
        headers:token?{Authorization:'Bearer '+token}:{},
        handshakeTimeout:8000,followRedirects:false,perMessageDeflate:false,maxPayload:maxMessageBytes
      })
    }catch{return status('error')}
    const client=socket
    let alive=true,windowStart=0,frames=0,images=0,subtitles=0
    client.on('open',()=>{
      if(socket!==client) return
      heartbeat=setInterval(()=>{
        if(!alive) return disconnect('error')
        alive=false
        client.ping()
      },20000).unref()
      status('online')
    })
    client.on('pong',()=>{alive=true})
    client.on('error',()=>{if(socket===client) disconnect('error')})
    client.on('close',code=>{
      if(socket===client) disconnect(code===1000||code===1005?'offline':'error')
    })
    client.on('message',(bytes,binary)=>{
      if(socket!==client||binary) return
      let message
      try{message=JSON.parse(bytes.toString())}catch{return}
      const now=Date.now()
      if(now-windowStart>=1000){windowStart=now;frames=images=subtitles=0}
      if(message?.type==='audio'&&++frames<=40){
        const pcm=decode(message.pcm,audioBytes)
        if(pcm?.length===audioBytes) audio(pcm)
      }else if(message?.type==='video'&&++images<=10){
        if(validImage(decode(message.jpeg,maxImageBytes))) emit({type:'video',jpeg:message.jpeg})
      }else if(message?.type==='subtitle'&&++subtitles<=10&&typeof message.text==='string'){
        const text=message.text.trim()
        if(text&&text.length<=maxSubtitleLength*2&&[...text].length<=maxSubtitleLength&&
          !/[\x00-\x08\x0b-\x1f\u202a-\u202e\u2066-\u2069]/.test(text)) emit({type:'subtitle',text})
      }
    })
    status('connecting')
  }
  function send(message){
    if(socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>maxMessageBytes) return
    const text=JSON.stringify(message)
    if(Buffer.byteLength(text)<=maxMessageBytes) socket.send(text)
  }
  return {
    configured:!!address,
    get active(){return socket?.readyState===WebSocket.OPEN},
    start,
    stop:()=>disconnect('offline'),
    event(payload){send({type:'game',data:payload})},
    input(seat,buffer){
      if(seatValid(seat)&&Buffer.isBuffer(buffer)&&buffer.length===audioBytes)
        send({type:'audio',seat,pcm:buffer.toString('base64')})
    },
    video(seat,buffer){
      if(seatValid(seat)&&validImage(buffer)) send({type:'video',seat,jpeg:buffer.toString('base64')})
    }
  }
}
