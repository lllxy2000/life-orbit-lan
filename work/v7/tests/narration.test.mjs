import test from 'node:test'
import assert from 'node:assert/strict'
import {lines,opening} from '../coach.mjs'
import {createNarration,workflows} from '../narration.mjs'
import {createRealtimePresenter} from '../realtime.mjs'
import {EventEmitter} from 'node:events'

const mockProvider={url:'wss://voice.invalid/v1/realtime',authUrl:'https://voice.invalid/v1/realtime/client_secrets',serviceCode:'mock-model',voice:'mock'}
function simulation(context){
  const timers=context.mock.timers
  timers.enable({apis:['setTimeout']})
  const sent=[]
  const voice=createNarration(message=>sent.push(message))
  context.after(()=>voice.close())
  function result(command,payload){
    assert(voice.receive({type:'workflow.result',request_id:command.request_id,result:payload}))
  }
  function running(run_id,command=sent.at(-1)){
    assert.equal(command.type,'workflow.start')
    result(command,{state:'running',run_id,job_id:'job-'+run_id})
  }
  return {sent,voice,result,running,timers}
}

test('开场一次讲完六句，首回合和六席掷骰直接播报，事件通过只读工具获取最新提示',()=>{
  const ids=new Set(workflows.map(item=>item.id))
  assert.equal(ids.size,9)
  assert.equal(ids.size,workflows.length)
  for(const item of workflows){
    assert.equal(item.format,'mm-omni/pipecat-workflow/1')
    assert.equal(item.version,'1')
    assert(item.timeout_seconds>=5&&item.timeout_seconds<=86400)
    const guide=item.flow.nodes[item.flow.initial_node]
    assert.equal(guide.respond_immediately,true)
    assert.equal(guide.task_messages.length,1)
    const [{role,content}]=guide.task_messages
    assert.equal(role,'developer')
    assert(item.observations[item.bindings[item.finish_when.done].complete.seen])
    const id=item.id.slice('orbit_'.length)
    if(id==='guidance'){
      assert.match(content,/read_board.*announcement/)
    }else{
      const text=id==='opening'?opening.map(key=>lines[key]).join(''):lines[id]
      assert(text&&content.includes(text))
      assert.doesNotMatch(content,/read_board/)
    }
  }
})

test('点名从只读棋局获取，在工作流冲突重试后仍然保留当前玩家的播报类型',context=>{
  const {voice,sent,running,result}=simulation(context)
  voice.cue('opening')
  running('intro')
  voice.cue('start',true)
  result(sent.at(-2),{state:'cancelled'})
  assert.equal(sent.at(-1).workflow_id,'orbit_guidance')
  result(sent.at(-1),{state:'conflict',active:{run_id:'intro'}})
  assert.equal(sent.at(-1).workflow_id,'orbit_guidance')
  assert.equal(voice.current,'start')
})

test('切换语言会更新当前会话的工作流和播报，保留连接',async context=>{
  const {presenter,last,prompt}=await presenterSimulation(context)
  presenter.setLanguage('en')
  const english=last('session.update').session
  assert.equal(english.assistant_name,'Nova')
  assert.match(english.system_prompt,/English/)
  assert.equal(english.workflows.length,workflows.length)
  assert.doesNotMatch(JSON.stringify(english.workflows),/[一-鿿]/)
  presenter.guide('age25')
  assert.match(prompt(),/25/)
  assert.match(prompt(),/Time flies/)
  presenter.setLanguage('zh')
  assert.equal(last('session.update').session.assistant_name,'小星')
  presenter.guide('age30')
  assert.match(prompt(),/30岁/)
})

async function presenterSimulation(context,{registry=true,videoReady=true}={}){
  const clock=context.mock.timers
  clock.enable({apis:['setTimeout','Date'],now:1000})
  context.mock.method(performance,'now',()=>Date.now())
  const socket=new EventEmitter(),sent=[],frames=[],events=[]
  Object.assign(socket,{readyState:1,bufferedAmount:0,send:raw=>sent.push(JSON.parse(raw)),close(){}})
  const receive=(type,fields={})=>socket.emit('message',Buffer.from(JSON.stringify({type,epoch:1,...fields})),false)
  const last=type=>sent.findLast(message=>message.type===type)
  const reply=(state,run_id)=>{
    const command=last(state==='running'?'workflow.start':'workflow.cancel')
    receive('workflow.result',{request_id:command.request_id,result:{state,run_id}})
  }
  const say=(response_id)=>{
    const data={response_id,utterance_id:response_id,samples:640}
    receive('response.created',data)
    receive('response.utterance',{...data,text:'模拟提示'})
    receive('response.audio.delta',{...data,audio:Buffer.alloc(1280).toString('base64'),sample_offset:0,sampling_rate:16000})
    receive('response.audio.done',data)
    for(let i=0;i<36;i++) clock.tick(20)
  }
  const prompt=()=>{
    receive('response.tool.call',{name:'read_board',call_id:'board'})
    return last('tool.result').result.announcement
  }
  const presenter=createRealtimePresenter({provider:mockProvider,token:'simulation',audio:(_,id)=>frames.push(id),emit:event=>events.push(event)},{
    request:async()=>({ok:true,json:async()=>({client_secret:{value:'fake'}})}),connect:()=>socket})
  context.after(()=>presenter.stop())
  await presenter.start()
  receive('session.created',registry?{capabilities:{workflow_registry:true}}:{})
  receive('playback.clear',{reason:'configuration_changed'})
  receive('session.updated',{ready:true})
  receive('input_media.started')
  const image=Buffer.from('ffd8ffc0000b080001000101011100ffda0008010100003f00ffd9','hex')
  presenter.video(0,image)
  if(videoReady) receive('session.updated',{ready:true})
  return {presenter,clock,receive,last,reply,say,prompt,frames,events,sent,image,socket}
}

test('小星提问完再开麦或反复开关时保留当前选择，进入下一格清除旧问题',async context=>{
  const {presenter,reply,receive,clock,prompt,last,say,frames}=await presenterSimulation(context)
  const question='小南，这次愿意登记结婚吗？'
  presenter.guide('marry',question,true)
  reply('running','marry')
  say('question')
  receive('workflow.guidance',{run_id:'marry',status:'delivered'})
  clock.tick(40)
  for(let i=0;i<2;i++){
    presenter.interrupt()
    assert.equal(prompt(),'')
    assert.equal(last('tool.result').result.current_action,question)
    assert.equal(last('tool.result').result.interactive,false)
  }
  say('answer')
  assert.deepEqual(frames,['marry',''])
  presenter.guide('turn1','请下一位掷骰。')
  prompt()
  assert.equal(last('tool.result').result.current_action,undefined)
})

test('点名和结果回应期间开麦都能收音，五年报时仍会清空尚未送出的声音',async context=>{
  const {presenter,clock,reply,say,frames,last,prompt}=await presenterSimulation(context)
  const speech=Buffer.alloc(1280,2)
  for(const id of ['turn0','recap']){
    presenter.input(0,speech)
    presenter.guide(id,'小南，轮到你了。')
    reply('running',id)
    clock.tick(20)
    assert.equal(last('input_audio_buffer.append').audio,speech.subarray(0,640).toString('base64'))
    clock.tick(20)
    presenter.input(1,speech)
    clock.tick(20)
    assert.equal(last('input_audio_buffer.append').audio,speech.subarray(0,640).toString('base64'))
    presenter.interrupt()
    assert.equal(prompt(),'')
    say('answer-'+id)
  }
  assert.deepEqual(frames,['',''])
  presenter.input(0,speech)
  presenter.guide('age30')
  presenter.interrupt()
  presenter.input(1,speech)
  clock.tick(20)
  assert.equal(last('input_audio_buffer.append').audio,Buffer.alloc(640).toString('base64'))
  assert.equal(prompt(),lines.age30)
})

test('自动提问已播完但平台迟迟没有回执，连续开麦的后续回答走对话通道',async context=>{
  const {presenter,reply,say,frames,prompt,last}=await presenterSimulation(context)
  presenter.guide('marry','小南，愿意吗？',true)
  reply('running','marry')
  say('question')
  assert.equal(prompt(),'')
  say('answer')
  assert.deepEqual(frames,['marry',''])
  assert.equal(last('tool.result').result.current_action,'小南，愿意吗？')
})

test('未声明主持工作流能力时不尝试注册，玩家仍可与小星对话',async context=>{
  const {presenter,last,clock,say,sent,frames}=await presenterSimulation(context,{registry:false})
  assert(presenter.active&&!presenter.autoGuide)
  presenter.guide('opening')
  presenter.interrupt()
  const speech=Buffer.alloc(1280,3)
  presenter.input(1,speech)
  clock.tick(20)
  assert.equal(last('input_audio_buffer.append').audio,speech.subarray(0,640).toString('base64'))
  say('voice-only')
  assert.deepEqual(frames,[''])
  assert(!sent.some(message=>message.type==='workflow.start'||message.session?.workflows))
})

test('已连接的语音会话拒绝视频或主动引导扩展时不反复开启，保留双向语音',async context=>{
  const {presenter,clock,receive,events,image,frames,say,last,sent}=await presenterSimulation(context,{videoReady:false})
  presenter.guide('turn0','请掷骰。')
  receive('error',{code:'unsupported_parameter'})
  assert(presenter.active&&!presenter.autoGuide)
  assert.equal(events.at(-1).type,'guideUnavailable')
  const count=sent.filter(message=>message.type==='session.update').length
  presenter.video(0,image)
  presenter.camera(1,image)
  const speech=Buffer.alloc(1280,4)
  presenter.input(1,speech)
  clock.tick(20)
  assert.equal(last('input_audio_buffer.append').audio,speech.subarray(0,640).toString('base64'))
  say('reply')
  assert.deepEqual(frames,[''])
  assert.equal(sent.filter(message=>message.type==='session.update').length,count)
  assert(!sent.some(message=>message.type==='input_video_frame.append'||message.type==='workflow.start'))
})

test('视频准备期间遇到授权错误不伪装成在线，错误不包含平台原文',async context=>{
  const {presenter,receive,events}=await presenterSimulation(context,{videoReady:false})
  receive('error',{error:{code:'invalid_api_key',message:'内部凭证'}})
  assert(!presenter.active)
  assert.equal(events.at(-1).state,'error')
  assert.match(events.at(-1).reason,/授权未通过/)
  assert.doesNotMatch(events.at(-1).reason,/内部凭证/)
})

test('握手错误只显示安全分类和数字状态码',async context=>{
  const {presenter,socket,events}=await presenterSimulation(context)
  socket.emit('error',new Error('Unexpected server response: 429'))
  assert(!presenter.active)
  assert.equal(events.at(-1).state,'error')
  assert.match(events.at(-1).reason,/受限.*429/)
  assert.doesNotMatch(events.at(-1).reason,/Unexpected/)
})

test('翻开伴侣牌允许即兴提问，玩家可在问话时接话，播完只保留当前动作供追问',async context=>{
  const {presenter,clock,last,reply,receive,say,prompt,frames}=await presenterSimulation(context)
  const question='小南，你对这位结婚对象满意吗？想牵手就点「登记结婚」。'
  presenter.guide('marry',question,true)
  reply('running','marry')
  assert.equal(prompt(),question)
  assert.equal(last('tool.result').result.interactive,true)
  assert.equal(last('tool.result').result.current_action,question)
  const speech=Buffer.alloc(1280,2)
  presenter.input(0,speech)
  clock.tick(20)
  assert.equal(last('input_audio_buffer.append').audio,speech.subarray(0,640).toString('base64'))
  say('ask')
  assert.deepEqual(frames,['marry'])
  assert.equal(prompt(),'')
  assert.equal(last('tool.result').result.current_action,question)
  assert.equal(last('tool.result').result.interactive,false)
  receive('workflow.guidance',{run_id:'marry',status:'delivered'})
  say('answer')
  assert.deepEqual(frames,['marry',''])
  presenter.guide('turn1','小南拒绝了这次结婚。请小林掷骰。')
  assert.match(prompt(),/小南拒绝.*小林掷骰/)
  assert(!last('tool.result').result.interactive)
  assert(!last('tool.result').result.current_action)
})

test('回应保留到播完，电脑掷骰不会截断，随后只提问最新一张牌',async context=>{
  const {presenter,reply,frames,prompt,last,say}=await presenterSimulation(context)
  presenter.guide('recap','恭喜小南登记结婚！')
  reply('running','recap')
  presenter.guide('')
  presenter.guide('turn0','请小南掷骰。')
  presenter.guide('meet','小南，请抽伴侣牌。',true)
  assert.equal(prompt(),'恭喜小南登记结婚！')
  assert(!last('workflow.cancel'))
  say('reply')
  assert.equal(last('workflow.cancel').run_id,'recap')
  assert.equal(prompt(),'小南，请抽伴侣牌。')
  assert.equal(last('tool.result').result.interactive,true)
  reply('running','meet')
  say('next')
  assert.deepEqual(frames,['recap','meet'])
})

test('五年报时先于牌面追问，钟声后保留最新问题和互动模式',async context=>{
  const {presenter,reply,prompt,last,say}=await presenterSimulation(context)
  presenter.guide('age25')
  reply('running','clock')
  presenter.guide('meet','小南，请抽伴侣牌。',true)
  presenter.guide('marry','小南，愿意登记结婚吗？',true)
  assert.equal(prompt(),lines.age25)
  assert(!last('tool.result').result.interactive)
  say('clock')
  assert.equal(prompt(),'小南，愿意登记结婚吗？')
  assert.equal(last('tool.result').result.interactive,true)
})

test('五年钟声期间不向主持人输入语音，报完再点最新一位真人，随后恢复对话',async context=>{
  const {presenter,clock,last,reply,say,prompt,frames}=await presenterSimulation(context)
  const speech=Buffer.alloc(1280,1)
  presenter.input(0,speech)
  presenter.guide('age25')
  reply('running','age')
  presenter.interrupt()
  presenter.guide('pay')
  presenter.guide('turn1','请小满掷骰，开始你的回合。')
  presenter.input(0,speech)
  clock.tick(20)
  assert.equal(last('input_audio_buffer.append').audio,Buffer.alloc(640).toString('base64'))
  assert.equal(prompt(),lines.age25)
  assert(!last('workflow.cancel'))
  say('birthday')
  assert.deepEqual(frames,['age25'])
  assert.equal(last('workflow.cancel').run_id,'age')
  reply('cancelled','age')
  assert.equal(last('workflow.start').workflow_id,'orbit_guidance')
  reply('running','turn')
  assert.equal(prompt(),'请小满掷骰，开始你的回合。')
  say('turn')
  assert.deepEqual(frames,['age25','turn1'])
  assert.equal(prompt(),'')
  presenter.input(0,speech)
  clock.tick(20)
  assert.equal(last('input_audio_buffer.append').audio,speech.subarray(0,640).toString('base64'))
  presenter.guide('turn1','请小满掷骰，开始你的回合。')
  reply('cancelled','turn')
  reply('running','next')
  presenter.guide('age60')
  reply('cancelled','next')
  reply('running','last')
  assert.equal(prompt(),lines.age60)
  say('finish')
  assert.equal(prompt(),'')
  assert.equal(last('workflow.cancel').run_id,'next')
  assert.deepEqual(frames,['age25','turn1','age60'])
  presenter.guide('opening')
  presenter.guide('age30')
  presenter.guide('turn0','请小溪掷骰，开始你的回合。')
  clock.tick(16000)
  assert.equal(prompt(),'请小溪掷骰，开始你的回合。')
})

test('完整和分句的技术回执不产生字幕、音频或播放确认，玩家问题仍能得到回答',async context=>{
  const {presenter,receive,reply,say,events,clock,sent,frames,prompt}=await presenterSimulation(context)
  presenter.guide('market')
  reply('running','market')
  say('quote')
  receive('workflow.guidance',{run_id:'market',status:'delivered',response_id:'quote'})
  receive('workflow.receipt',{receipt:{run_id:'market',status:'cancelled',reason:'client_cancel'}})
  assert.equal(prompt(),'')
  const texts=['棋局提示工作流已结束，guide步骤未被观测到。当前没有活跃任务。','棋局提示工作流已结束。','“guide” 步骤未被观测到。','当前没有活跃任务。','workflow.receipt','not_observed']
  for(const [index,text] of texts.entries()){
    const message={response_id:'tech-'+index,utterance_id:'sentence-'+index,samples:640}
    receive('response.utterance',{...message,text})
    receive('response.audio.delta',{...message,audio:Buffer.alloc(1280).toString('base64'),sample_offset:0,sampling_rate:16000})
    receive('response.audio.done',message)
    receive('response.utterance',{...message,utterance_id:'extra-'+index,text:'补充回执'})
  }
  receive('response.audio.delta',{response_id:'miss',utterance_id:'late',sample_offset:0,sampling_rate:16000,audio:Buffer.alloc(1280).toString('base64')})
  clock.tick(100)
  say('answer')
  assert.deepEqual(frames,['market',''])
  assert.deepEqual(events.filter(item=>item.type==='subtitle').map(item=>item.guide),['market',''])
  assert.deepEqual(sent.filter(item=>item.type==='playback.ack').map(item=>item.utterance_id),['quote','answer'])
  assert(!sent.some(item=>item.type==='workflow.finish'))
})

test('换场直接丢弃未播完的旧音频，迟到的取消回执和旧语句不占用新点名',async context=>{
  const {presenter,receive,reply,say,events,frames,sent}=await presenterSimulation(context)
  presenter.guide('opening')
  reply('running','old')
  const message={response_id:'intro',utterance_id:'old',text:'港湾开场'}
  receive('response.utterance',message)
  receive('response.audio.delta',{...message,audio:Buffer.alloc(1280*80).toString('base64'),sample_offset:0,sampling_rate:16000})
  presenter.guide('turn1','请小满掷骰。')
  reply('running','new')
  receive('workflow.receipt',{receipt:{run_id:'old'}})
  receive('workflow.guidance',{run_id:'old',status:'published',response_id:'late'})
  say('late')
  receive('playback.clear',{response_ids:['intro']})
  say('turn')
  assert.deepEqual(frames,['turn1'])
  assert.deepEqual(events.filter(item=>item.type==='subtitle').map(item=>item.guide),['opening','turn1'])
  assert(!events.some(item=>item.type==='clear'))
  assert(!sent.some(item=>item.type==='playback.ack'&&item.utterance_id==='old'))
})

test('有效提示选择对应工作流，播完只取消一次，不将未观测的提示报为完成',context=>{
  const {sent,voice,result,running}=simulation(context)
  for(const id of ['toString','unknown','guidance','../opening',['start'],null,undefined]) voice.cue(id)
  assert(!sent.length)
  for(const id of ['opening','start','turn0','turn0',...Object.keys(lines)]){
    const count=sent.length
    voice.cue(id)
    const workflow_id='orbit_'+(/^(opening|start|turn[0-5])$/.test(id)?id:'guidance')
    const command=sent.at(-1)
    assert.deepEqual(command,{type:'workflow.start',workflow_id,request_id:command.request_id})
    assert.equal(voice.current,id)
    const run_id='run-'+count
    running(run_id)
    assert.equal(voice.current,id)
    const message={type:'workflow.guidance',run_id,status:'delivered',response_id:'response'}
    assert(voice.receive(message))
    voice.receive(message)
    const cancel=sent.at(-1)
    assert.deepEqual(cancel,{type:'workflow.cancel',run_id,request_id:cancel.request_id})
    assert.equal(sent.length,count+2)
    result(cancel,{state:'cancelled',run_id})
    assert.equal(voice.current,'')
  }
  assert.equal(new Set(sent.map(command=>command.request_id)).size,sent.length)
})

test('跳过未确认的开场会在收到编号后取消，快速换场只播最新提示，旧回执不打断新回合',context=>{
  const {sent,voice,result,running}=simulation(context)
  voice.cue('opening')
  voice.cue('')
  assert.equal(voice.current,'')
  running('intro')
  const cancel=sent.at(-1)
  assert.equal(cancel.type,'workflow.cancel')
  assert.equal(cancel.run_id,'intro')
  voice.cue('start')
  voice.cue('turn2')
  voice.cue('inspect')
  assert.equal(sent.length,3)
  voice.receive({type:'workflow.guidance',run_id:'intro',status:'interrupted'})
  assert.equal(sent.length,3)
  voice.receive({type:'workflow.receipt',receipt:{run_id:'intro'}})
  running('skip')
  assert.equal(sent.length,5)
  assert.equal(voice.current,'inspect')
  result(cancel,{state:'cancelled',run_id:'intro'})
  running('draw')
  voice.receive({type:'workflow.receipt',run_id:'intro'})
  voice.receive({type:'workflow.guidance',run_id:'intro',status:'delivered'})
  assert.equal(voice.current,'inspect')
  assert.equal(sent.length,5)
  voice.receive({type:'workflow.guidance',run_id:'draw',status:'interrupted'})
  assert.equal(sent.at(-1).type,'workflow.cancel')
  voice.cue('pay')
  result(sent.at(-2),{state:'cancelled'})
  assert.equal(voice.current,'pay')
  running('salary')
  voice.cue('')
  result(sent.at(-1),{state:'cancelled'})
  assert.equal(voice.current,'')
  assert.equal(sent.at(-1).type,'workflow.cancel')
})

test('冲突只替换已确认的本方流程，重试一次即停止，不能取消他方流程',context=>{
  const {sent,voice,result,running}=simulation(context)
  const conflict=run_id=>result(sent.at(-1),{state:'conflict',active:{run_id}})
  voice.cue('opening')
  conflict('other')
  assert.equal(sent.length,1)
  assert.equal(voice.current,'')
  voice.cue('turn1')
  running('ours')
  voice.cue('meet')
  assert.equal(sent.at(-2).type,'workflow.cancel')
  result(sent.at(-2),{state:'cancelled'})
  conflict('ours')
  assert.deepEqual(sent.at(-1).replace,{run_id:'ours',action:'cancel'})
  assert.equal(sent.at(-1).workflow_id,'orbit_guidance')
  const count=sent.length
  conflict('ours')
  assert.equal(sent.length,count)
  assert.equal(voice.current,'')
  voice.cue('marry')
  conflict('other')
  assert.equal(sent.length,count+1)
  assert.equal(voice.current,'')
})

test('只处理自己的工作流错误，媒体、工具与其他错误交还原连接，失败后仍可继续',context=>{
  const {sent,voice,running}=simulation(context)
  voice.cue('opening')
  for(const message of [{type:'response.utterance'},{type:'response.tool.call'},{type:'response.audio.delta'},
    {type:'error'},{type:'error',request_id:'orbit_100'},{type:'error',request_id:'player'},null])
    assert.equal(voice.receive(message),false)
  const error={type:'error',request_id:sent[0].request_id}
  assert(voice.receive(error))
  assert.equal(voice.current,'')
  voice.cue('start')
  assert(voice.receive(error))
  assert.equal(voice.current,'start')
  running('first')
  voice.cue('child')
  assert(voice.receive({type:'error',request_id:sent.at(-2).request_id}))
  assert.equal(voice.current,'child')
  running('child')
  voice.receive({type:'workflow.receipt',receipt:{run_id:'child'}})
  assert.equal(voice.current,'')
  const failed=createNarration(()=>{throw Error('模拟发送失败')})
  failed.cue('start')
  assert.equal(failed.current,'')
  failed.close()
})

test('过期的启动确认只取消旧播报，新回合仍然有效',context=>{
  const {sent,voice,running,timers}=simulation(context)
  voice.cue('opening')
  const openingRequest=sent.at(-1)
  voice.cue('start')
  timers.tick(700)
  running('first')
  running('late',openingRequest)
  assert.equal(sent.at(-1).type,'workflow.cancel')
  assert.equal(sent.at(-1).run_id,'late')
  voice.receive({type:'workflow.receipt',run_id:'late'})
  assert.equal(voice.current,'start')
  voice.receive({type:'workflow.guidance',run_id:'first',status:'delivered'})
  assert.equal(sent.at(-1).type,'workflow.cancel')
  assert.equal(sent.at(-1).run_id,'first')
})

test('确认或工作流超时能恢复，关闭时取消活动流程，重复关闭及延迟消息无副作用',context=>{
  const {sent,voice,running,timers}=simulation(context)
  voice.cue('start')
  voice.cue('turn4')
  timers.tick(5000)
  assert.equal(voice.current,'turn4')
  running('turn')
  timers.tick(30000)
  assert.equal(sent.at(-1).type,'workflow.cancel')
  voice.cue('rest')
  assert.equal(voice.current,'rest')
  running('rest')
  voice.close()
  assert.equal(sent.at(-1).type,'workflow.cancel')
  assert.equal(sent.at(-1).run_id,'rest')
  const count=sent.length
  voice.close()
  voice.cue('opening')
  voice.receive({type:'workflow.receipt',run_id:'rest'})
  timers.tick(120000)
  assert.equal(voice.current,'')
  assert.equal(sent.length,count)
})
