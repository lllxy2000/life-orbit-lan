import {createPresenter} from './presenter.mjs'
import {createRealtimePresenter} from './realtime.mjs'
import {createTranscription} from './asr.mjs'
import {createSessionLog} from './session-log.mjs'

export function createVoiceProvider(settings,callbacks,onError){
  if(!settings) return {presenter:createPresenter(callbacks)}
  const {adapter,token,url}=settings
  if(adapter==='websocket') return {presenter:createPresenter({url,token,...callbacks})}
  if(adapter!=='realtime') throw Error('不支持的语音协议')
  const beginSession=settings.logSessions?createSessionLog({onError}):undefined
  const options={token,provider:settings,beginSession}
  return {
    presenter:createRealtimePresenter({...options,...callbacks}),
    transcribe:handlers=>createTranscription({...options,...handlers})
  }
}
