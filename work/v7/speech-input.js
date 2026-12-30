import {speechMicrophone} from './voice.js'

const maxFrames=250,quietFrames=28,startFrames=3,frameBytes=1280
const queueBytes=128000,retryMs=20,connectMs=18000,resultMs=16000
function audible(buffer){
  const samples=new Int16Array(buffer)
  let power=0
  for(const value of samples) power+=value*value
  return power/samples.length>240**2
}
export function transcribe({purpose,auth,status,result,error}){
  const microphone=speechMicrophone(),pending=[]
  let socket,timer,connecting,retry,frames=0,sound=0,quiet=0
  let closed=false,ready=false,recording=false,finishing=false,sentFinish=false
  function close(){
    if(closed) return
    closed=true
    clearTimeout(timer)
    clearTimeout(connecting)
    clearTimeout(retry)
    pending.length=0
    microphone.stop()
    socket?.close()
  }
  function fail(text){
    if(closed) return
    close()
    error(text)
  }
  function limit(ms){
    clearTimeout(timer)
    timer=setTimeout(()=>fail('语音识别超时，请重试或手动选择。'),ms)
  }
  function send(data){
    if(socket.readyState!==WebSocket.OPEN) return fail('识别连接已中断。')
    try{socket.send(data);return true}
    catch{fail('语音连接不稳定，请重试。')}
  }
  function flush(){
    if(!ready||closed||sentFinish||retry) return
    while(pending.length&&socket.bufferedAmount+frameBytes<=queueBytes){
      if(!send(pending.shift())) return
    }
    if(pending.length||finishing&&socket.bufferedAmount>=queueBytes){
      retry=setTimeout(()=>{retry=null;flush()},retryMs)
      return
    }
    if(finishing&&send(JSON.stringify({type:'finish'}))){
      sentFinish=true
      limit(resultMs)
    }
  }
  function finish(){
    if(!recording||closed||finishing) return
    if(!frames) return fail('没有收到声音，请重新点按。')
    finishing=true
    recording=false
    microphone.stop()
    status('正在识别…',false)
    limit(connectMs)
    flush()
  }
  function frame(buffer){
    if(!recording||closed||finishing) return
    if(buffer.byteLength!==frameBytes) return fail('语音采集失败，请重试。')
    pending.push(buffer)
    frames++
    if(audible(buffer)){sound++;quiet=0}
    else quiet++
    if(frames>=maxFrames||sound>=startFrames&&quiet>=quietFrames) finish()
    else flush()
  }
  async function record(){
    status('正在请求麦克风…',false)
    limit(24000)
    try{
      await microphone.start(frame,()=>fail('麦克风已断开。'))
      if(closed) return
      recording=true
      status(purpose==='name'?'请说昵称…':'请说出你的选择…',true)
      limit(11500)
    }catch(reason){
      fail(reason.name==='NotAllowedError'?'未获得麦克风权限，可手动操作。':'未能打开麦克风，请手动操作。')
    }
  }
  try{
    socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/asr')
    socket.onopen=()=>{if(!closed) send(JSON.stringify({...auth,type:'transcribe',consent:true,purpose}))}
    socket.onmessage=event=>{
      if(closed) return
      let data
      try{data=JSON.parse(event.data)}catch{return fail('识别响应无效。')}
      if(!data||typeof data!=='object') return fail('识别响应无效。')
      if(data.error) return fail(data.error)
      if(data.ready===true&&!ready){
        ready=true
        clearTimeout(connecting)
        return flush()
      }
      if(sentFinish&&typeof data.text==='string'){
        close()
        result(data.text)
      }
    }
    socket.onclose=socket.onerror=()=>fail('语音识别连接已中断，可手动操作。')
    connecting=setTimeout(()=>fail('语音识别连接超时，请重试。'),connectMs)
    record()
    return {close,finish}
  }catch(reason){close();throw reason}
}
