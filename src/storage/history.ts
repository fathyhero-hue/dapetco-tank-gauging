import {isDraft,openOperations,type Saved} from './operations'

export const emptyAnalysis={salt:'',bsw:'',api:'',ticket:'',shipping:''}
export type Analysis=typeof emptyAnalysis
export interface Ticket {id:string;date:string;records:string[];analysis:Analysis;status?:'draft'|'review'}
type Action='trash'|'restore'|'purge'
interface Event {action:Action;at:string}
export interface Item {id:string;name:string;events:Event[]}
const reportKey=(id:string)=>'report:'+id
const auditKey=(id:string)=>'history:'+id
function family(s:Saved,all:Saved[]){
 const seen=new Set([s.id])
 while(s.previous){
  const parent=all.find(p=>p.id===s.previous)
  if(!parent)break
  if(seen.has(parent.id))throw Error('سلسلة إصدارات غير صالحة')
  seen.add(parent.id);s=parent
 }
 return s.id
}
function decode(rows:{id:string;value:string}[]){
 const reports:Ticket[]=[],history=new Map<string,Item>()
 for(const r of rows){
  if(r.id.startsWith('report:'))reports.push(JSON.parse(r.value))
  if(r.id.startsWith('history:')){const item:Item=JSON.parse(r.value);history.set(item.id,item)}
 }
 return {reports,history}
}
function deleted(item?:Item){return item?.events.at(-1)?.action==='trash'}
export async function appendRevision(next:Saved,editing?:Saved){
 const db=await openOperations()
 try{
  const tx=db.transaction(['settings','drafts'],'readwrite'),store=tx.objectStore('drafts')
  if(editing){
   const all=await store.getAll(),current=all.find(s=>s.id===next.id)
   const audit=current&&await tx.objectStore('settings').get(auditKey(family(current,all)))
   if(!current||!isDraft(current)||editing.id!==next.id||current.date!==editing.date||all.some(s=>s.previous===next.id)||(audit&&deleted(JSON.parse(audit.value))))throw Error('تغيّرت المسودة؛ أعد فتحها من السجلات')
   await store.put(next);await tx.done;return
  }
  if(next.previous){
   const all=await store.getAll(),parent=all.find(s=>s.id===next.previous)
   if(!parent||all.some(s=>s.previous===parent.id))throw Error('افتح النسخة الحالية من السجلات')
   const audit=await tx.objectStore('settings').get(auditKey(family(parent,all)))
   if(audit&&deleted(JSON.parse(audit.value)))throw Error('السجل في سلة المحذوفات')
  }
  await store.add(next);await tx.done
 }finally{db.close()}
}
export function checkHistory(rows:{id:string;value:string}[],records:Saved[]){
 const {reports,history}=decode(rows)
 for(const report of reports){
  const ids=new Set<string>()
  if(!report.id||!Number.isFinite(Date.parse(report.date))||!Array.isArray(report.records)||!report.records.length||!rows.some(r=>r.id===reportKey(report.id))||Object.keys(emptyAnalysis).some(k=>typeof report.analysis?.[k as keyof Analysis]!=='string'))throw Error('تقرير غير صالح')
  for(const id of report.records){
   const record=records.find(r=>r.id===id)
   if(!record||(report.status!=='draft'&&isDraft(record))||ids.has(family(record,records)))throw Error('تقرير بتفاصيل مفقودة أو مكررة')
   ids.add(family(record,records))
  }
 }
 for(const item of history.values()){
  if(!rows.some(r=>r.id===auditKey(item.id))||!item.events?.length)throw Error('سجل حذف غير صالح')
  let previous:Action|undefined
  for(const e of item.events){
   if(!Number.isFinite(Date.parse(e.at))||!(previous==='trash'?['purge','restore']:previous==='purge'?[]:['trash']).includes(e.action))throw Error('تسلسل حذف غير صالح')
   previous=e.action
  }
  const exists=item.id.startsWith('report:')?reports.some(r=>reportKey(r.id)===item.id):records.some(s=>s.id===item.id)
  if(exists===(previous==='purge'))throw Error('تعارض بين السلة ومحتويات النسخة')
 }
}
export async function readHistory(){
 const db=await openOperations()
 try{
  const tx=db.transaction(['settings','drafts'])
  const [rows,all]=await Promise.all([tx.objectStore('settings').getAll(),tx.objectStore('drafts').getAll()])
  const {reports,history}=decode(rows),parents=new Set(all.map(s=>s.previous))
  const active=all.filter(s=>!parents.has(s.id)&&!deleted(history.get(family(s,all)))).sort((a,b)=>b.date.localeCompare(a.date))
  return {all,active,reports:reports.filter(r=>!deleted(history.get(reportKey(r.id)))),trash:[...history.values()].filter(deleted)}
 }finally{db.close()}
}
export async function saveTicket(ids:string[],analysis:Analysis,draft=false,editing?:Ticket){
 for(const k of ['salt','bsw','api','shipping'] as const){
  if(analysis[k]&&(!/^\d+(\.\d+)?$/.test(analysis[k])||(k==='bsw'&&Number(analysis[k])>100)))throw Error('تحقق من بيانات التحليل اليدوية')
 }
 const db=await openOperations()
 try{
  const tx=db.transaction(['settings','drafts'],'readwrite'),settings=tx.objectStore('settings')
  const [rows,all]=await Promise.all([settings.getAll(),tx.objectStore('drafts').getAll()])
  const {history,reports}=decode(rows),roots=new Set<string>()
  if(editing){
   const current=reports.find(r=>r.id===editing.id)
   if(!current||current.status!=='draft'||current.date!==editing.date||deleted(history.get(reportKey(editing.id))))throw Error('تغيرت مسودة التقرير؛ أعد فتحها')
  }
  if(!ids.length)throw Error('اختر سجلًا محفوظًا')
  for(const id of ids){
   const s=all.find(x=>x.id===id)
   if(!s||(!draft&&isDraft(s))||all.some(x=>x.previous===id))throw Error('أكمل السجلات المختارة وافتح نسخها الحالية')
   const root=family(s,all)
   if(deleted(history.get(root))||roots.has(root))throw Error('السجل محذوف أو مكرر')
   roots.add(root)
  }
  const ticket:Ticket={id:editing?.id??crypto.randomUUID(),date:new Date().toISOString(),records:ids,analysis,status:draft?'draft':'review'}
  await settings.put({id:reportKey(ticket.id),value:JSON.stringify(ticket)});await tx.done
  return ticket
 }finally{db.close()}
}
export async function changeHistory(id:string,action:Action){
 const db=await openOperations()
 try{
  const tx=db.transaction(['settings','drafts'],'readwrite'),settings=tx.objectStore('settings'),drafts=tx.objectStore('drafts')
  const [rows,all]=await Promise.all([settings.getAll(),drafts.getAll()])
  const {reports,history}=decode(rows),report=reports.find(r=>reportKey(r.id)===id),record=all.find(s=>s.id===id)
  if(!report&&!record)throw Error('السجل غير متاح')
  const root=record?family(record,all):id
  const item=history.get(root)??{id:root,name:report?'تقرير موحد '+report.date.slice(0,10):(record!.draft.mode==='pump'?'عملية ضخ':'قياس')+' · '+record!.draft.lines.map(l=>record!.labels?.[l.tank]?.number??l.tank).join('، ')+' · '+record!.date.slice(0,10),events:[]}
  if(deleted(item)!==(action!=='trash'))throw Error('تغيرت حالة السجل؛ أعد فتح السجلات')
  if(action==='purge'){
   if(report)await settings.delete(id)
   else{
    const members=all.filter(s=>family(s,all)===root)
    if(reports.some(r=>members.some(s=>r.records.includes(s.id))))throw Error('يرتبط السجل بتقرير محفوظ أو في السلة. احتفظ به أو احذف التقرير نهائيًا أولًا.')
    await Promise.all(members.map(s=>drafts.delete(s.id)))
   }
  }
  item.events.push({action,at:new Date().toISOString()})
  await settings.put({id:auditKey(root),value:JSON.stringify(item)});await tx.done
 }finally{db.close()}
}
