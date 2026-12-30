import {closeSync,constants,fstatSync,lstatSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

const header='\uFEFF开始时间,结束时间,平台会话ID,模型会话ID,错误码'
const defaultFolder=join(homedir(),'Library','Logs','LifeOrbit')
const privateFolder=0o700,privateFile=0o600,maxCodes=12
const validIdentifier=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/
const validCode=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/
const sensitive=/(?:^|[^a-z0-9])(?:sk[-_]|bearer[._-]|eyJ[\w-]*\.)/i
const pad=value=>String(value).padStart(2,'0')
function timestamp(date){
  const offset=-date.getTimezoneOffset(),minutes=Math.abs(offset)
  const local=new Date(date.getTime()+offset*60000).toISOString().slice(0,-1)
  return local+(offset<0?'-':'+')+pad(Math.floor(minutes/60))+':'+pad(minutes%60)
}
function readRows(file){
  let fd
  try{fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)}
  catch(error){
    if(error.code==='ENOENT') return []
    throw error
  }
  try{
    const info=fstatSync(fd)
    if(!info.isFile()||info.uid!==process.getuid()||info.nlink!==1||(info.mode&0o077)) throw Error('日志文件权限不安全')
    const [title,...rows]=readFileSync(fd,'utf8').split(/\r?\n/)
    if(title!==header) throw Error('会话日志格式无效')
    if(rows.at(-1)==='') rows.pop()
    return rows
  }finally{closeSync(fd)}
}
function saveRows(file,rows){
  const temporary=file+'.'+randomUUID()+'.tmp'
  try{
    writeFileSync(temporary,[header,...rows,''].join('\r\n'),{encoding:'utf8',mode:privateFile,flag:'wx'})
    renameSync(temporary,file)
  }finally{try{unlinkSync(temporary)}catch{}}
}
export function connectionCode(error){
  const status=error?.status??Number(/^Unexpected server response: (\d{3})$/.exec(error?.message)?.[1])
  if(Number.isInteger(status)&&status>=400&&status<600) return 'HTTP_'+status
  if(error?.message==='Opening handshake has timed out') return 'HANDSHAKE_TIMEOUT'
  const code=error?.cause?.code??error?.code
  return typeof code==='string'&&/^(?:E[A-Z0-9_]+|UND_ERR_[A-Z_]+|CERT_[A-Z_]+|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE)$/.test(code)?code:'CONNECTION_ERROR'
}
export function createSessionLog({folder=defaultFolder,now=()=>new Date(),onError=()=>{}}={}){
  return function beginSession(){
    const start=timestamp(now())
    const file=join(folder,'小星会话-'+start.slice(0,10)+'.csv')
    let previous,index=-1,platform='',model='',end='',reported=false
    const errors=new Set()
    function save(){
      const row=[start,end,platform,model,[...errors].join('|')].join(',')
      if(row===previous) return
      try{
        mkdirSync(folder,{mode:privateFolder,recursive:true})
        const info=lstatSync(folder)
        if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o077)) throw Error('日志目录权限不安全')
        const rows=readRows(file)
        if(previous!==undefined&&rows[index]!==previous) index=rows.indexOf(previous)
        if(index===-1){
          index=rows.findIndex(value=>value.slice(0,start.length)>start)
          if(index<0) index=rows.length
          rows.splice(index,0,row)
        }else rows[index]=row
        saveRows(file,rows)
        previous=row
      }catch{
        if(previous===undefined) index=-1
        if(!reported){reported=true;onError()}
      }
    }
    function addCode(value){
      const code=Number.isSafeInteger(value)?String(value):value
      if(typeof code==='string'&&validCode.test(code)&&!sensitive.test(code)&&errors.size<maxCodes) errors.add(code)
    }
    save()
    return {
      platform(id){
        if(end||platform||typeof id!=='string'||!/^sess_[A-Za-z0-9_-]+$/.test(id)||!validIdentifier.test(id)||sensitive.test(id)) return
        platform=id
        save()
      },
      model(id){
        if(end||model||typeof id!=='string'||!validIdentifier.test(id)||sensitive.test(id)) return
        model=id
        save()
      },
      error(code){
        if(end) return
        addCode(code)
        save()
      },
      finish(code){
        if(end) return
        addCode(code)
        end=timestamp(now())
        save()
      }
    }
  }
}
