import {WebSocketServer,WebSocket} from 'ws'

const sessionLimit=6,maxFrames=250,frameLength=1280
const authMs=6000,sessionMs=45000,limitWindowMs=60000

export function createSpeechChannel({authorize,transcription}){
  const sockets=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false})
  const active=new Map(),attempts=[]
  function allow(owner){
    const now=Date.now()
    while(attempts[0]?.at<now-limitWindowMs) attempts.shift()
    const count=attempts.filter(entry=>entry.owner===owner).length
    if(count>=18||attempts.length>=60||active.size>=sessionLimit) return false
    attempts.push({owner,at:now})
    return true
  }
  function connect(socket,local){
    let access,provider,frames=0,finished=false,ready=false,ended=false
    let timeout=setTimeout(()=>stop(),authMs)
    function send(message){
      if(socket.readyState===WebSocket.OPEN) socket.send(JSON.stringify(message))
    }
    function stop(message,code){
      if(ended) return
      ended=true
      clearTimeout(timeout)
      if(access&&active.get(access.owner)?.stop===stop) active.delete(access.owner)
      provider?.close(code)
      if(message) send(message)
      socket.close()
    }
    const failed=error=>stop({error})
    function valid(){
      if(ended) return false
      if(access?.valid()) return true
      failed('页面已切换，请重新发起语音输入。')
      return false
    }
    function begin(data){
      if(data.type!=='transcribe'||data.consent!==true) return failed('请先同意本次语音识别。')
      access=authorize(data,local)
      if(!valid()) return
      const startTranscription=transcription()
      if(!startTranscription) return failed('房主尚未配置语音识别服务，请先手动选择或输入。')
      if(active.has(access.owner)||!allow(access.owner)) return failed('识别请求较多，请稍后再试。')
      active.set(access.owner,{valid,stop})
      clearTimeout(timeout)
      timeout=setTimeout(()=>stop({error:'语音识别超时，请重新点按。'},'ASR_TIMEOUT'),sessionMs)
      provider=startTranscription({
        language:data.language==='en'?'en':'zh',
        ready(){if(valid()){ready=true;send({ready:true})}},
        result(text){
          if(!valid()) return
          if(!finished||!frames||!text) return failed('没有识别到完整语音，请重试。')
          stop({text})
        },
        error:failed
      })
      provider.start()
    }
    socket.on('error',()=>stop(undefined,'ASR_CLIENT_ERROR'))
    socket.on('close',()=>stop())
    socket.on('message',(buffer,binary)=>{
      if(ended) return
      try{
        if(!provider&&!binary) return begin(JSON.parse(buffer.toString()))
        if(!valid()||!ready||finished) return stop()
        if(binary){
          if(buffer.length!==frameLength||++frames>maxFrames) return stop()
          provider.input(buffer)
        }else if(JSON.parse(buffer.toString()).type==='finish'&&frames){
          finished=true
          provider.finish()
        }else stop()
      }catch{failed('语音输入不可用，请重试或手动操作。')}
    })
  }
  return {
    upgrade(request,socket,head,local){
      if(sockets.clients.size>=18) return socket.destroy()
      sockets.handleUpgrade(request,socket,head,client=>connect(client,local))
    },
    check(){for(const session of active.values()) session.valid()},
    close(){
      for(const session of active.values()) session.stop()
      for(const socket of sockets.clients) socket.terminate()
    }
  }
}
