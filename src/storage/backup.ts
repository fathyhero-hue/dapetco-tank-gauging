import {openOperations} from './operations'
import {checkHistory} from './history'
import {preview} from './tanks'
import {validateThermal} from '../reference-data/thermal'
const stores=['tanks','versions','thermal','drafts','settings'] as const
export async function backup(){
 const db=await openOperations()
 try{
  const tx=db.transaction([...stores])
  const [tanks,versions,thermal,drafts,settings]=await Promise.all([tx.objectStore('tanks').getAll(),tx.objectStore('versions').getAll(),tx.objectStore('thermal').getAll(),tx.objectStore('drafts').getAll(),tx.objectStore('settings').getAll()])
  const body={schema:1,created:new Date().toISOString(),data:{tanks,versions,thermal,drafts,settings}}
  return {...body,sha256:await hash(body)}
 }finally{db.close()}
}
async function hash(value:unknown){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,'0')).join('')}
type Copy=Awaited<ReturnType<typeof backup>>
export async function inspect(raw:string):Promise<Copy>{
 const b:Copy=JSON.parse(raw)
 const {sha256,...body}=b
 if(b.schema!==1||!Number.isFinite(Date.parse(b.created))||await hash(body)!==sha256||stores.some(k=>!Array.isArray(b.data[k])))throw Error('نسخة تالفة أو إصدار غير متوافق')
 const {tanks,versions,thermal,drafts,settings}=b.data
 for(const t of tanks)if(!t.id||!t.number.trim()||!t.name.trim()||typeof t.archived!=='boolean')throw Error('تانك غير صالح')
 for(const v of versions){
  const tank=tanks.find(t=>t.id===v.tankId)
  if(!tank||v.release!=='review')throw Error('حالة معايرة غير صالحة')
  const checked=await preview(tank,v.source,v.raw)
  if(checked.digest!==v.digest||checked.revision!==v.revision||JSON.stringify(checked.points)!==JSON.stringify(v.points))throw Error('معايرة غير مطابقة')
 }
 for(const t of thermal)if(validateThermal(t.data).length||t.table!==t.data.table||t.version!==(t.data as {version?:string}).version||!/^[a-f0-9]{64}$/.test(t.digest))throw Error('جدول غير صالح')
 for(const s of drafts)if(!s.id||!Number.isFinite(Date.parse(s.date))||!['pump','measure'].includes(s.draft.mode)||!Array.isArray(s.draft.lines)||(s.result&&s.result.release!=='review'))throw Error('سجل غير صالح')
 if(settings.some(s=>typeof s.id!=='string'||typeof s.value!=='string'))throw Error('إعداد غير صالح')
 checkHistory(settings,drafts)
 return b
}
export async function restore(raw:string){
 const b=await inspect(raw),db=await openOperations()
 const tx=db.transaction([...stores],'readwrite')
 const done=tx.done
 void done.catch(()=>{})
 try{
  for(const name of stores){
   const store=tx.objectStore(name)
   for(const row of b.data[name]){
    const key:string|[string,string]= 'id' in row?row.id:'tankId' in row?[row.tankId,row.revision]:[row.table,row.version]
    const prior=await store.get(key)
    if(prior && JSON.stringify(prior)!==JSON.stringify(row))throw Error('تعارض مع سجل محفوظ؛ ألغيت الاستعادة')
    if(!prior)await store.add(row)
   }
  }
  checkHistory(await tx.objectStore('settings').getAll(),await tx.objectStore('drafts').getAll())
  await done
 }catch(e){try{tx.abort()}catch{/* already aborted */}await done.catch(()=>{});throw e}finally{db.close()}
}
