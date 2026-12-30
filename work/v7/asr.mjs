import {WebSocket} from 'ws'
import {clientSecret,configuredToken} from './access.mjs'
import {connectionCode} from './session-log.mjs'

const chunkMs=20,chunkSamples=320,chunkBytes=chunkSamples*2,frameBytes=chunkBytes*2
const maxFrames=250,maxText=256,maxQueuedBytes=128*1024,maxMessage=3*1024*1024
const connectMs=15000,permissionMs=25000,recordMs=12500,drainMs=15000
const silenceMs=1200,settleMs=450,finalWaitMs=4000
const silence=Buffer.alloc(chunkBytes).toString('base64')

function joinTranscript(parts,language){
  if(language!=='en') return parts.join('').trim()
  return parts.map(part=>part.trim()).filter(Boolean).join(' ').replace(/\s+([,.!?;:’'])/g,'$1')
}

function transcription(record,language){
  if(record?.current?.rejected) return ''
  const text=record?.current?.text
  if(typeof text==='string'&&text.trim()) return text.trim()
  if(!Array.isArray(record?.segments)) return ''
  const parts=record.segments.map(segment=>!segment?.rejected&&typeof segment?.text==='string'?segment.text:'')
  return joinTranscript(parts,language)
}

export function createTranscription({provider,token,ready,result,error,beginSession,language='zh'},{request=fetch,connect=(url,options)=>new WebSocket(url,options)}={}){
  const pending=new AbortController(),queue=[],finals=new Map()
  let phase='idle',socket,timer,deadline,log,finishing=false,frames=0
  let sample=0,nextTick=0,drainedAt,lastFinal=0,length=0

  function close(code){
    if(phase==='closed') return
    phase='closed'
    log?.finish(code)
    clearTimeout(deadline)
    clearTimeout(timer)
    pending.abort()
    queue.length=0
    finals.clear()
    if(socket?.readyState===WebSocket.OPEN) socket.close(1000)
    else if(socket?.readyState===WebSocket.CONNECTING) socket.terminate()
  }
  function fail(message,code){
    if(phase==='closed') return
    close(code)
    error(message)
  }
  function limit(ms){
    clearTimeout(deadline)
    deadline=setTimeout(()=>fail('语音识别超时，请重新点按。','ASR_TIMEOUT'),ms)
  }
  function send(message){
    if(socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>maxQueuedBytes)
      return fail('语音识别连接不稳定，请重试。','ASR_BACKPRESSURE')
    try{socket.send(JSON.stringify(message))}
    catch{fail('语音识别发送失败，请重试。','ASR_SEND_FAILED')}
  }
  function complete(){
    const parts=[...finals.values()].sort((a,b)=>a.sequence-b.sequence).map(part=>part.text)
    const text=joinTranscript(parts,language)
    if(text.length>maxText) return fail('这句话太长，请分成两次说。','ASR_TEXT_LIMIT')
    if(!text) return fail('没有收到有效的语音转写，请重试。','ASR_NO_TRANSCRIPT')
    close()
    result(text)
  }
  function pump(){
    if(phase!=='streaming') return
    const now=performance.now()
    if(finishing&&!queue.length){
      drainedAt??=now
      const wait=now-drainedAt
      if(wait>=finalWaitMs||finals.size&&wait>=silenceMs&&now-lastFinal>=settleMs) return complete()
    }
    const audio=queue.shift()?.toString('base64')||silence
    send({type:'input_audio_buffer.append',start_sample:sample,audio,playback_reference:silence})
    if(phase!=='streaming') return
    sample+=chunkSamples
    nextTick=Math.max(nextTick+chunkMs,now+chunkMs/2)
    timer=setTimeout(pump,Math.max(1,Math.ceil(nextTick-performance.now())))
  }
  function receive(message){
    const {type}=message
    if(type==='error') return fail('语音识别服务未能继续，请稍后再试。')
    if(phase==='connecting'&&type==='session.created'){
      phase='configuring'
      send({type:'session.update',session:{video_enabled:false,output_media:'json',system_prompt:language==='en'?'Listen silently to the English speech. Do not reply.':'请保持静听，不要回复。'}})
    }else if(phase==='configuring'&&(type==='session.ready'||type==='session.updated'&&message.ready===true)){
      phase='ready'
      limit(permissionMs)
      ready()
    }else if(phase==='starting'&&type==='input_media.started'){
      phase='streaming'
      nextTick=performance.now()
      pump()
    }else if(phase==='streaming'&&type==='input_audio_transcription.finalized'){
      const {item_id:id,sequence,record}=message
      if(typeof id!=='string'||!id||id.length>256||finals.has(id)||!Number.isSafeInteger(sequence)||message.rejected) return
      const text=transcription(record,language)
      if(!text) return
      length+=text.length
      if(length>maxText) return fail('这句话太长，请分成两次说。','ASR_TEXT_LIMIT')
      finals.set(id,{sequence,text})
      lastFinal=performance.now()
    }
  }
  async function start(){
    if(phase!=='idle') return
    if(!configuredToken(token,'asr')) return fail('房主的语音识别配置不可用。')
    log=beginSession?.()
    phase='connecting'
    limit(connectMs)
    try{
      const {secret,error:reason}=await clientSecret(token,'asr',request,pending.signal,log,provider)
      if(phase==='closed') return
      if(reason) return fail(reason)
      socket=connect(provider.url+'?token='+encodeURIComponent(secret),
        {handshakeTimeout:connectMs,followRedirects:false,perMessageDeflate:false,maxPayload:maxMessage})
      socket.on('error',reason=>fail('无法连接语音识别服务。',connectionCode(reason)))
      socket.on('close',code=>fail('语音识别连接已中断。',Number.isInteger(code)?'WS_'+code:'WS_DISCONNECTED'))
      socket.on('message',(buffer,binary)=>{
        if(phase==='closed'||binary) return
        try{
          const message=JSON.parse(buffer.toString())
          const id=message.session_id??(message.type==='session.created'?message.session?.id:undefined)
          if(id&&id!==token&&id!==secret) log?.model(id)
          if(message.type==='error'){
            const code=message.code??message.error?.code
            log?.error(code&&code!==token&&code!==secret?code:'PROVIDER_ERROR')
          }
          receive(message)
        }catch{fail('语音识别返回的数据格式无效。','ASR_INVALID_RESPONSE')}
      })
    }catch(reason){fail('无法连接语音识别服务。',connectionCode(reason))}
  }
  function input(frame){
    if(phase==='closed'||finishing) return
    if(!['ready','starting','streaming'].includes(phase)||!Buffer.isBuffer(frame)||frame.length!==frameBytes)
      return fail('语音采集失败，请重新点按。','ASR_INVALID_FRAME')
    if(++frames>maxFrames) return fail('录音已超过十秒，请说短一点。','ASR_FRAME_LIMIT')
    queue.push(frame.subarray(0,chunkBytes),frame.subarray(chunkBytes))
    if(phase==='ready'){
      phase='starting'
      limit(recordMs)
      send({type:'input_media.start',first_audio_end_sample:chunkSamples})
    }
  }
  function finish(){
    if(phase==='closed'||finishing) return
    if(!frames) return fail('未收到语音，请重新点按。','ASR_NO_INPUT')
    finishing=true
    limit(drainMs)
  }
  return {start,input,finish,close}
}
