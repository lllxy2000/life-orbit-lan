const voiceRate=16000
const frameSamples=640
const frameBytes=frameSamples*2
const playoutDelay=.08
const maximumQueue=.36
const activityThreshold=.008
const activityInterval=160
const processorName='bay-microphone'

const processorCode=`
class Microphone extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frame=new DataView(new ArrayBuffer(${frameBytes}))
    this.position=0
    this.phase=0
    this.sum=0
  }
  process(inputs){
    const mono=inputs[0][0]
    if(!mono) return true
    for(const value of mono){
      let remaining=${voiceRate}
      while(remaining>0){
        const weight=Math.min(remaining,sampleRate-this.phase)
        this.sum+=value*weight
        this.phase+=weight
        remaining-=weight
        if(this.phase===sampleRate){
          const output=Math.max(-1,Math.min(1,this.sum/sampleRate))
          this.frame.setInt16(this.position,Math.round(output*32767),true)
          this.phase=this.sum=0
          this.position+=2
          if(this.position===this.frame.byteLength){
            this.port.postMessage(this.frame.buffer,[this.frame.buffer])
            this.frame=new DataView(new ArrayBuffer(${frameBytes}))
            this.position=0
          }
        }
      }
    }
    return true
  }
}
registerProcessor('${processorName}',Microphone)`

async function installProcessor(audio){
  const url=URL.createObjectURL(new Blob([processorCode],{type:'text/javascript'}))
  try{await audio.audioWorklet.addModule(url)}
  finally{URL.revokeObjectURL(url)}
}

export function speechMicrophone(){
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)
    throw Error('当前页面无法使用麦克风，请手动选择或输入。')
  const audio=new AudioContext({latencyHint:'interactive'})
  const prepared=Promise.all([audio.resume(),installProcessor(audio)])
  prepared.catch(()=>{})
  let source,capture,stream,closed=false
  function stop(){
    if(closed) return
    closed=true
    if(capture){
      capture.port.onmessage=null
      capture.port.close()
      capture.disconnect()
    }
    source?.disconnect()
    stream?.getTracks().forEach(track=>track.stop())
    audio.close().catch(()=>{})
  }
  async function start(frame,ended){
    await prepared
    if(closed) return
    const input=await navigator.mediaDevices.getUserMedia({
      audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
    })
    if(closed) return input.getTracks().forEach(track=>track.stop())
    stream=input
    stream.getAudioTracks()[0].onended=()=>{if(!closed) ended()}
    source=audio.createMediaStreamSource(input)
    capture=new AudioWorkletNode(audio,processorName,{channelCount:1,channelCountMode:'explicit'})
    capture.onprocessorerror=ended
    capture.port.onmessage=({data})=>{if(!closed) frame(data)}
    source.connect(capture).connect(audio.destination)
  }
  return {start,stop}
}

export function createVoice({send,onChange,onError,onSpeak}){
  let context,processor,stream,source,capture
  let busy=false,generation=0
  const nextPlayback=new Map(),lastActivity=new Map()
  const presenterSources=new Set(),guideSources=new Set()
  function clearGuide(){
    for(const source of guideSources) source.stop()
    guideSources.clear()
    nextPlayback.delete(7)
  }
  function clearPresenter(){
    clearGuide()
    for(const source of presenterSources) source.stop()
    presenterSources.clear()
    nextPlayback.delete(6)
  }
  function changed(){
    onChange({listening:context?.state==='running',mic:!!capture,busy})
  }
  function activity(index,samples){
    const now=performance.now()
    if(now-(lastActivity.get(index)??-Infinity)<activityInterval) return
    let energy=0
    for(let i=0;i<frameBytes;i+=2){
      const value=samples.getInt16(i,true)/32768
      energy+=value*value
    }
    if(energy>frameSamples*activityThreshold**2){
      lastActivity.set(index,now)
      onSpeak(index)
    }
  }
  function release(){
    generation++
    busy=false
    if(capture){
      capture.port.onmessage=null
      capture.port.close()
      capture.disconnect()
    }
    source?.disconnect()
    stream?.getTracks().forEach(track=>track.stop())
    stream=source=capture=null
  }
  function mute(){
    release()
    changed()
  }
  function stop(){
    release()
    if(context){
      context.onstatechange=null
      context.close().catch(()=>{})
    }
    context=processor=null
    for(const index of nextPlayback.keys()) if(index<6) nextPlayback.delete(index)
    lastActivity.clear()
    changed()
  }
  async function open(wantMic){
    if(busy) return
    const ticket=++generation
    busy=true
    changed()
    try{
      if(!window.isSecureContext) throw Error('insecure')
      if(!context){
        context=new AudioContext({latencyHint:'interactive'})
        context.onstatechange=()=>{
          if(!busy&&context?.state==='interrupted'){
            stop()
            onError('语音被系统打断，请重新加入')
          }else changed()
        }
      }
      const audio=context
      if(wantMic&&(!navigator.mediaDevices?.getUserMedia||!audio.audioWorklet)) throw Error('unsupported')
      const tasks=[audio.resume()]
      if(wantMic&&!capture){
        processor??=installProcessor(audio).catch(error=>{
          if(context===audio) processor=null
          throw error
        })
        tasks.push(processor,navigator.mediaDevices.getUserMedia({
          audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}
        }).then(input=>{
          if(generation!==ticket) return input.getTracks().forEach(track=>track.stop())
          stream=input
          input.getAudioTracks()[0].onended=()=>{
            if(stream!==input) return
            mute()
            onError('麦克风已断开，请重新开麦')
          }
        }))
      }
      await Promise.all(tasks)
      if(generation!==ticket) return
      if(wantMic&&!capture){
        source=audio.createMediaStreamSource(stream)
        capture=new AudioWorkletNode(audio,processorName,{channelCount:1,channelCountMode:'explicit'})
        capture.onprocessorerror=()=>{
          if(source?.context!==audio) return
          mute()
          onError('麦克风处理异常，请重新开麦')
        }
        capture.port.onmessage=({data})=>{
          if(!capture||document.hidden||context!==audio||audio.state!=='running') return
          activity(-1,new DataView(data))
          try{send(data)}catch{stop();onError('语音连接中断，请重新加入')}
        }
        source.connect(capture).connect(audio.destination)
      }
      busy=false
      changed()
    }catch(error){
      if(generation!==ticket) return
      if(context?.state==='running') mute()
      else stop()
      if(error.name==='NotAllowedError') onError('麦克风权限未开启，请在浏览器网站设置中允许访问')
      else if(error.name==='NotFoundError') onError('未找到可用的麦克风')
      else if(error.name==='NotReadableError') onError('无法读取麦克风，请检查是否被其他应用占用')
      else onError('语音不可用，请用 Safari 或 Chrome 打开安全邀请链接')
    }
  }
  function receive(packet,presenterContext){
    if(packet.byteLength!==frameBytes+1) return
    const index=Math.min(7,new Uint8Array(packet,0,1)[0])
    const audio=index>=6?presenterContext||context:context
    if(audio?.state!=='running') return
    const now=audio.currentTime
    const next=nextPlayback.get(index)??0
    if(next-now>maximumQueue) return
    const samples=new DataView(packet,1)
    const buffer=audio.createBuffer(1,frameSamples,voiceRate)
    const channel=buffer.getChannelData(0)
    for(let i=0;i<frameSamples;i++) channel[i]=samples.getInt16(i*2,true)/32768
    const node=audio.createBufferSource()
    if(index>=6){
      const sources=index===7?guideSources:presenterSources
      sources.add(node)
      node.onended=()=>sources.delete(node)
    }
    node.buffer=buffer
    node.connect(audio.destination)
    const start=next>now?next:now+playoutDelay
    node.start(start)
    nextPlayback.set(index,start+buffer.duration)
    if(index!==7) activity(index,samples)
    return true
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&(capture||busy)) mute()
  })
  window.addEventListener('pagehide',()=>{stop();clearPresenter()})
  return {clearPresenter,clearGuide,listen:()=>open(false),unmute:()=>open(true),mute,stop,receive}
}
