const framePeriod=5000,startTimeout=20000,maxBytes=48*1024
const prefix=Uint8Array.of(0x43,0x41,0x4d,1)
const release=stream=>stream?.getTracks().forEach(track=>{track.onended=null;track.stop()})
const jpeg=(canvas,quality)=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))

export function createCamera({send,transmit,notice,seatNumber}){
  let available=false,button,consent,active
  function update(){
    if(!button)return
    button.disabled=!available
    button.className=active?'live':'soft'
    button.textContent=active?'关闭视频':'视频'
    button.setAttribute('aria-pressed',String(!!active))
    button.title=active?'停止向小星分享画面':available?'向小星分享摄像头画面':'视频需要先连接语音服务对话'
  }
  function cancelConsent(){
    if(!consent)return
    const dialog=consent
    consent=null
    if(dialog.open) dialog.close()
    dialog.remove()
  }
  function stop(){
    cancelConsent()
    const session=active
    if(!session)return
    active=null
    clearTimeout(session.timeout)
    clearTimeout(session.timer)
    session.observer.disconnect()
    session.dialogStop.remove()
    release(session.stream)
    session.video.onerror=null
    session.video.pause()
    session.video.srcObject=null
    session.preview.remove()
    update()
    if(session.requested) send({type:'camera',enable:false})
  }
  function fail(session,message){
    if(session!==active)return
    stop()
    notice(message)
  }
  function current(session){
    return active===session&&available&&!document.hidden&&session.preview.isConnected
  }
  async function frame(session){
    if(!current(session)||!session.acknowledged||!session.ready||session.sending)return
    session.sending=true
    const video=session.video
    const canvas=document.createElement('canvas')
    try{
      const width=video.videoWidth,height=video.videoHeight
      if(!width||!height||video.paused||session.stream.getVideoTracks()[0]?.readyState==='ended')
        return fail(session,'摄像头画面已中断。')
      const scale=Math.min(1,320/width,240/height)
      canvas.width=Math.floor(width*scale)
      canvas.height=Math.floor(height*scale)
      const brush=canvas.getContext('2d')
      brush.drawImage(video,0,0,canvas.width,canvas.height)
      const seat=seatNumber?.()
      if(Number.isInteger(seat)&&seat>=1&&seat<=6){
        brush.fillStyle='#0a0b20ce'
        brush.fillRect(4,4,64,23)
        brush.font='bold 14px sans-serif'
        brush.fillStyle='#fff4db'
        brush.fillText(seat+' 号位',11,21)
      }
      let image=await jpeg(canvas,.68)
      if(!current(session))return
      if(image?.size>maxBytes) image=await jpeg(canvas,.42)
      if(!current(session))return
      if(image?.type!=='image/jpeg'||!image.size||image.size>maxBytes)
        return fail(session,'无法生成视频画面，分享已停止。')
      const data=await image.arrayBuffer()
      if(!current(session))return
      const packet=new Uint8Array(prefix.length+data.byteLength)
      packet.set(prefix)
      packet.set(new Uint8Array(data),prefix.length)
      if(transmit(packet)===false) return fail(session,'画面发送失败，分享已停止。')
      session.timer=setTimeout(()=>frame(session),framePeriod)
    }catch{
      fail(session,'无法发送视频画面，分享已停止。')
    }finally{
      canvas.width=canvas.height=0
      session.sending=false
    }
  }
  function ready(session){
    if(!current(session)||!session.ready||!session.acknowledged)return
    clearTimeout(session.timeout)
    session.label.textContent='分享给小星 · 每 5 秒一帧'
    frame(session)
  }
  function ack(enabled){
    const session=active
    if(!session?.requested||session.acknowledged&&enabled)return
    if(!enabled){
      session.requested=false
      return fail(session,'主机已停止视频分享。')
    }
    session.acknowledged=true
    ready(session)
  }
  function preview(){
    const element=document.createElement('aside')
    element.className='camera-preview'
    element.innerHTML='<video muted playsinline autoplay disablepictureinpicture disableremoteplayback aria-label="仅本人可见的视频预览"></video><span role="status">正在开启摄像头…</span><button type="button" data-camera="stop">关闭视频</button>'
    const video=element.querySelector('video')
    video.muted=true
    const label=element.querySelector('span')
    element.querySelector('button').onclick=stop
    const dialogStop=document.createElement('button')
    dialogStop.type='button'
    dialogStop.className='camera-dialog-stop'
    dialogStop.textContent='视频已开 · 关闭视频'
    dialogStop.onclick=stop
    const observer=new MutationObserver(()=>{
      const dialog=document.querySelector('dialog[open]')
      if(dialog?.classList.contains('casting')) return stop()
      if(dialog) dialog.prepend(dialogStop)
      else dialogStop.remove()
    })
    document.body.prepend(element)
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']})
    return {preview:element,video,label,observer,dialogStop}
  }
  async function begin(dialog){
    if(consent!==dialog||!dialog.open||!available||active||document.hidden)return
    cancelConsent()
    const session=active=preview()
    update()
    session.timeout=setTimeout(()=>fail(session,'视频开启超时，请重试。'),startTimeout)
    try{
      session.requested=true
      send({type:'camera',enable:true})
      if(!current(session))return
      const stream=await navigator.mediaDevices.getUserMedia({
        audio:false,video:{facingMode:'user',width:{ideal:320},height:{ideal:240}}
      })
      if(!current(session))return release(stream)
      session.stream=stream
      const [track]=stream.getVideoTracks()
      if(!track||track.readyState==='ended')return fail(session,'没有可用的视频画面。')
      track.onended=()=>fail(session,'摄像头连接已断开。')
      session.video.onerror=()=>fail(session,'视频预览不可用。')
      session.video.srcObject=stream
      await session.video.play()
      if(!current(session))return
      session.ready=true
      session.label.textContent='等待主机确认…'
      ready(session)
    }catch(error){
      fail(session,error.name==='NotAllowedError'?'未获得摄像头权限，视频已关闭。':'无法开启摄像头，请检查设备及浏览器权限。')
    }
  }
  function request(){
    if(active)return stop()
    if(consent||!available||document.hidden)return
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)
      return notice('请使用支持摄像头的浏览器打开安全邀请链接。')
    const dialog=consent=document.createElement('dialog')
    dialog.className='camera-consent'
    dialog.setAttribute('aria-labelledby','camera-title')
    dialog.innerHTML=`<h2 id="camera-title">让小星看到你？</h2>
      <p>每 5 秒发送一张带座位号的摄像头画面，由本机转给语音服务，可能消耗房主的接口额度。</p>
      <p>游戏不保存影像，不把画面发给同桌。小星的回答同桌也能听到。请避免拍到未同意的人。</p>
      <p>开启视频不会打开麦克风。切到后台会自动停止，也可随时点「关闭视频」。</p>
      <div class="row"><button type="button" class="soft" data-camera="cancel" autofocus>取消</button>
      <button type="button" class="primary" data-camera="allow">同意并开启视频</button></div>`
    dialog.querySelector('[data-camera=cancel]').onclick=cancelConsent
    dialog.querySelector('[data-camera=allow]').onclick=()=>begin(dialog)
    dialog.onclose=()=>{if(consent===dialog)cancelConsent()}
    document.body.append(dialog)
    dialog.showModal()
  }
  function mount(slot,enabled){
    available=!!slot&&!!enabled
    if(!available) stop()
    button=null
    if(!slot)return
    button=document.createElement('button')
    button.type='button'
    button.dataset.do='camera'
    button.onclick=request
    slot.replaceChildren(button)
    update()
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  window.addEventListener('pagehide',stop)
  return {mount,ack,stop}
}
