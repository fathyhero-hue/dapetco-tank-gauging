import { openDB, type DBSchema } from 'idb'
import { parse } from 'csv-parse/browser/esm/sync'
import Big from 'big.js'
import type { Saved,Thermal } from './operations'
import { validateCalibration, type Calibration } from '../reference-data/calibration'

export interface TankFields { number: string; name: string; location: string; notes: string }
export interface Tank extends TankFields { id: string; archived: boolean; created: string; updated: string }
interface Point { level: number; volume: string }
export interface Version {
  tankId: string; revision: string; source: string; digest: string; raw: string; issued: string
  release: 'review'; points: Point[]
}
interface Schema extends DBSchema {
  drafts:{key:string;value:Saved}
  thermal:{key:[string,string];value:Thermal}
  settings:{key:string;value:{id:string;value:string}}
  tanks: {key: string; value: Tank; indexes: {number: string}}
  versions: {key: [string,string]; value: Version}
}
export function openRegistry(name = 'tank-gauging') {
  return openDB<Schema>(name, 2, {upgrade(db,old) {
    db.createObjectStore('drafts',{keyPath:'id'})
    db.createObjectStore('thermal',{keyPath:['table','version']})
    db.createObjectStore('settings',{keyPath:'id'})
    if(old) return
    db.createObjectStore('tanks', {keyPath:'id'}).createIndex('number','number',{unique:true})
    db.createObjectStore('versions',{keyPath:['tankId','revision']})
  }})
}
type DB = Awaited<ReturnType<typeof openRegistry>>
export function calibrationReader(db: DB) {
  return { async volume(tankId: string, revision: string, dipCm: number) {
    const tx = db.transaction(['tanks','versions'])
    const [tank,version] = await Promise.all([tx.objectStore('tanks').get(tankId),
      tx.objectStore('versions').get([tankId,revision])])
    const point = version?.points.find(p=>p.level===dipCm)
    if (!tank || tank.archived || !point) throw Error('المعايرة غير متاحة')
    return point.volume
  }}
}
export async function saveTank(db: DB, fields: TankFields, id?: string) {
  if (!fields.name.trim() || !fields.number.trim()) throw Error('الاسم والرقم مطلوبان')
  const tx = db.transaction('tanks','readwrite')
  const now = new Date().toISOString()
  const old = id ? await tx.store.get(id) : undefined
  if (id && !old) throw Error('تانك غير موجود')
  const tank = {...fields, number:fields.number.trim(), id:old?.id ?? crypto.randomUUID(),
    archived:old?.archived ?? false, created:old?.created ?? now, updated:now}
  await Promise.all([tx.store.put(tank),tx.done])
  return tank
}
export async function archive(db: DB, id: string, archived: boolean) {
  const tx = db.transaction('tanks','readwrite')
  const tank = await tx.store.get(id)
  if (!tank) throw Error('تانك غير موجود')
  await Promise.all([tx.store.put({...tank,archived,updated:new Date().toISOString()}),tx.done])
}
export async function preview(tank: Tank, source: string, raw: string) {
  let points: Point[], revision: string
  const body = raw.replace(/^\uFEFF/,'')
  if (/\.json$/i.test(source)) {
    const c: Calibration = JSON.parse(body)
    const errors = validateCalibration(c)
    if (errors.length || c.tankId !== tank.number || c.rows.some(r=>r.volume===null)) throw Error('ملف معايرة غير صالح أو رقم التانك مختلف')
    revision = c.revision
    points = c.rows.filter(r=>r.kind==='cm').map(r=>({level:r.level,volume:r.volume!})).sort((a,b)=>a.level-b.level)
  } else if (/\.csv$/i.test(source)) {
    const records: string[][] = parse(body,{skip_empty_lines:true})
    const header = records.shift()?.join(',')
    if (header !== 'tankId,revision,minCm,maxCm,levelCm,volumeBbl' || !records.length) throw Error('تحقق من أعمدة CSV')
    const [number,rev,min,max] = records[0]
    if (number !== tank.number || !rev.trim() || ![min,max].every(x=>/^\d+$/.test(x)) ||
      Number(max)-Number(min)+1 !== records.length) throw Error('نطاق أو إصدار غير صالح')
    revision = rev
    points = records.map(([id,v,lo,hi,level,volume],i)=>{
      if (id!==number || v!==rev || lo!==min || hi!==max || !/^\d+$/.test(level) ||
        !Number.isSafeInteger(Number(level)) || Number(level)!==Number(min)+i) throw Error('فجوة أو تكرار أو اختلاف في النطاق')
      return {level:Number(level),volume}
    })
  } else throw Error('اختر JSON أو CSV')
  if (!points.length || points.some((p,i)=>! /^(0|[1-9]\d*)\.\d{3}$/.test(p.volume) ||
    (i>0 && (points[i-1].level+1!==p.level || !new Big(p.volume).gt(points[i-1].volume))))) throw Error('تحقق من الترتيب ودقة الأحجام (3 منازل)')
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))
  const digest = Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
  return {tankId:tank.id,revision,source,raw,digest,points,release:'review' as const}
}
export async function importVersion(db: DB, tank: Tank, source: string, raw: string) {
  const version = await preview(tank,source,raw)
  const tx = db.transaction(['tanks','versions'],'readwrite')
  const tanks = tx.objectStore('tanks')
  const current = await tanks.get(tank.id)
  if (!current || current.archived || current.number!==tank.number) throw Error('تغير التانك أو تمت أرشفته')
  const issued = new Date().toISOString()
  await Promise.all([tx.objectStore('versions').add({...version,issued}),tanks.put({...current,updated:issued}),tx.done])
}
