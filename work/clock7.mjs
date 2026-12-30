import crypto from 'node:crypto'
import {syncBuiltinESMExports} from 'node:module'
const random=crypto.randomInt
const steps=[5]
crypto.randomInt=(...args)=>args.length===2&&args[0]===1&&args[1]===7?(steps.shift()||1):
  args.length===1&&args[0]===100?99:args.length===1&&args[0]===2?1:args.length===1&&args[0]===6?0:random(...args)
syncBuiltinESMExports()
const actualTime=Date.now
let elapsed=0
Date.now=()=>actualTime()+elapsed
process.on('SIGUSR2',()=>{elapsed+=15*60*1000})
