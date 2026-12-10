import Big from 'big.js'
import { openDB, type DBSchema } from 'idb'
import { reviewPumping, reviewTransfer, type Table } from '../calculation/pumping'
import { validateThermal } from '../reference-data/thermal'
import { calibrationReader, openRegistry } from './tanks'

export interface Input { time:string; dip:string; oil:string; ambient:string }
export interface Line { gross?:string; net?:string; water?:string; tank:string; revision:string; api:string; bsw:string; salt:string; before:Input; after:Input }
export interface Draft { mode:'measure'|'pump'; oil:string; shell:string; lines:Line[] }
export interface Thermal { table:string; version:string; digest:string; source:string; data:Table }
export interface Saved { id:string; date:string; draft:Draft; result:Result|null; status?:'draft'|'review'; previous?:string; labels?:Record<string,{number:string;location:string}> }
export const isDraft=(s:Saved)=>s.status==='draft'||!s.result
interface Schema extends DBSchema {
  thermal:{key:[string,string]; value:Thermal}
  drafts:{key:string; value:Saved}
}
const legacy = ()=>openDB<Schema>('tank-operations',1,{upgrade(db){
  db.createObjectStore('thermal',{keyPath:['table','version']})
  db.createObjectStore('drafts',{keyPath:'id'})
}})
export async function openOperations(){
  const db=await openRegistry()
  if(await db.get('settings','migration-v1'))return db
  const old=await legacy()
  try {
    const [drafts,tables]=await Promise.all([old.getAll('drafts'),old.getAll('thermal')])
    const tx=db.transaction(['drafts','thermal','settings'],'readwrite')
    if(!await tx.objectStore('settings').get('migration-v1')){
      await Promise.all([...drafts.map(s=>tx.objectStore('drafts').add(s)),...tables.map(t=>tx.objectStore('thermal').add(t)),
        tx.objectStore('settings').add({id:'migration-v1',value:'done'}),tx.done])
    }
    return db
  } finally {old.close()}
}
type DB = Awaited<ReturnType<typeof openOperations>>
export async function importThermal(db:DB, file:File){
  const bytes = await file.arrayBuffer()
  const data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(validateThermal(data).length || data.cells.some((c:{factor:string|null})=>!c.factor))
    throw Error('جدول تصحيح تالف أو غير مكتمل')
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  const prior = await db.get('thermal',[data.table,data.version])
  if(prior && prior.digest!==digest) throw Error('بصمة مختلفة لنفس الإصدار')
  if(!prior) await db.add('thermal',{table:data.table,version:data.version,digest,source:file.name,data})
}
export const cubic = (v:string)=>new Big(v).times('0.158987294928').toFixed()
export const displayCubic=(v:string)=>new Big(cubic(v)).toFixed(3)
export function validateManual(l:Line){
 for(const key of ['gross','net','water','salt','bsw'] as const){
  const value=l[key]
  if(value && (!/^\d+(\.\d+)?$/.test(value)||(key==='bsw'&&new Big(value).gt(100))))throw Error('تحقق من القيمة اليدوية '+key)
 }
}
export async function evaluate(db:DB, registry:Awaited<ReturnType<typeof openRegistry>>,draft:Draft){
  const oil = await db.get('thermal',['6A',draft.oil])
  const shell = await db.get('thermal',['1A',draft.shell])
  if(!oil || !shell) throw Error('اختر إصداري جداول التصحيح')
  if(!draft.lines.length || new Set(draft.lines.map(l=>l.tank)).size!==draft.lines.length) throw Error('اختر تانكات مختلفة')
  const calculate = reviewPumping(oil.data,shell.data)
  const lines = await Promise.all(draft.lines.map(async l=>{
    if(draft.mode==='measure')validateManual(l)
    const calibration = await registry.get('versions',[l.tank,l.revision])
    if(!calibration) throw Error('اختر تانكًا وإصدار معايرة')
    async function read(input:Input){
      if(!input.time || !Number.isFinite(Date.parse(input.time)) || !/^\d+$/.test(input.dip)) throw Error('أكمل الوقت والمنسوب الصحيح')
      const dipCm=Number(input.dip)
      const volume=await calibrationReader(registry).volume(l.tank,l.revision,dipCm)
      return calculate({dipCm,oilF:input.oil,ambientF:input.ambient},l.api,volume)
    }
    const before=await read(l.before)
    const after=draft.mode==='pump'?await read(l.after):null
    if(after && Date.parse(l.after.time)<Date.parse(l.before.time)) throw Error('وقت النهاية يسبق البداية')
    if(after && new Big(after.finalRaw).gt(before.finalRaw)) throw Error('حجم النهاية أكبر من حجم البداية')
    if(after && !/^\d+(\.\d+)?$/.test(l.salt)) throw Error('أدخل Salt Content صحيحًا')
    const transfer=after?reviewTransfer(before.final,after.final,l.bsw):null
    return {tank:l.tank,revision:l.revision,calibrationDigest:calibration.digest,before,after,transfer}
  }))
  function total(key:'gross'|'water'|'net'){return lines.reduce((sum,l)=>sum.plus(l.transfer![key]),new Big(0)).toFixed()}
  return {release:'review',policy:'1.0-half-up',oilVersion:oil.version,oilDigest:oil.digest,shellVersion:shell.version,shellDigest:shell.digest,
    lines,totals:draft.mode==='pump'?{gross:total('gross'),water:total('water'),net:total('net')}:null}
}
export type Result = Awaited<ReturnType<typeof evaluate>>
