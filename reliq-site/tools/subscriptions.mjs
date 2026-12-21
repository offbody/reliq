import {mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'

// Keep signups outside both web roots. Exclusive creation makes retries idempotent.
export function saveSubscription(input,dir='.data/subscriptions') {
  if(typeof input!=='string')return false
  const email=input.trim().toLowerCase()
  if(email.length>254||!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email))return false
  mkdirSync(dir,{recursive:true})
  const id=createHash('sha256').update(email).digest('hex')
  try{
    writeFileSync(join(dir,id+'.json'),JSON.stringify({email,createdAt:new Date()}),{flag:'wx',mode:0o600})
  }catch(error){if(error.code!=='EEXIST')throw error}
  return true
}
