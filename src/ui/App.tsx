import { useEffect, useState } from 'react'
import { Console } from './Console'
import { openRegistry, archive, saveTank, preview, importVersion, type Tank, type Version } from '../storage/tanks'

const empty = {number:'',name:'',location:'',notes:''}
const labels = {number:'رقم التانك',name:'اسم التانك',location:'الموقع',notes:'ملاحظات'}
export function App() {
  const [db,setDb] = useState<Awaited<ReturnType<typeof openRegistry>>>()
  const [tanks,setTanks] = useState<Tank[]>([])
  const [versions,setVersions] = useState<Version[]>([])
  const [id,select] = useState('')
  const [fields,edit] = useState(empty)
  const [candidate,show] = useState<Awaited<ReturnType<typeof preview>>>()
  const [message,inform] = useState('')
  const tank = tanks.find(t=>t.id===id)
  useEffect(()=>{openRegistry().then(async d=>{setTanks(await d.getAll('tanks'));setVersions(await d.getAll('versions'));setDb(d)}).catch(e=>inform(String(e)))},[])
  async function run(fn:()=>Promise<void>) {
    if (!db) return
    try {inform('');await fn();setTanks(await db.getAll('tanks'));setVersions(await db.getAll('versions'))}
    catch(e){inform(String(e))}
  }
  function choose(t?:Tank){select(t?.id ?? '');edit(t ?? empty);show(undefined);inform('')}
  return <Console registry={db} tanks={tanks} versions={versions}><section className="panel"><h2>سجل التانكات</h2>
    <button onClick={()=>choose()}>تانك جديد</button>
    <ul>{tanks.map(t=><li key={t.id}><button onClick={()=>choose(t)}>{t.number} · {t.name}</button> {t.archived?'مؤرشف':versions.some(v=>v.tankId===t.id)?'معايرة قيد المراجعة':'بلا معايرة'}</li>)}</ul>
    <form onSubmit={e=>{e.preventDefault();void run(async()=>choose(await saveTank(db!,fields,id || undefined)))}}>
    {Object.entries(labels).map(([key,label])=><label key={key}>{label}<input required={['name','number'].includes(key)} value={fields[key as keyof typeof empty]} onChange={e=>edit({...fields,[key]:e.target.value})}/></label>)}
    <button disabled={!db}>حفظ التانك</button></form>
    {tank && <section><h2>إصدارات المعايرة · {tank.number}</h2>
    <button onClick={()=>void run(async()=>{await archive(db!,id,!tank.archived);show(undefined)})}>{tank.archived?'استعادة':'أرشفة'}</button>
    <ul>{versions.filter(v=>v.tankId===id).map(v=><li key={v.revision}>{v.revision} · {v.points[0]?.level}–{v.points.at(-1)?.level} cm · {v.source} · {v.issued.slice(0,10)} · review</li>)}</ul>
    {!tank.archived && <label>استيراد معايرة CSV أو JSON<input key={id} type="file" accept=".csv,.json" onChange={e=>{
      const file=e.target.files?.[0];show(undefined);if(file) void run(async()=>show(await preview(tank,file.name,await file.text())))
    }}/></label>}
    {!tank.archived && candidate?.tankId===id && <article><h3>معاينة الإصدار {candidate.revision}</h3>
    <p>{candidate.points.length} منسوب · {candidate.points[0].level} إلى {candidate.points.at(-1)?.level} cm</p>
    <details><summary>عرض المناسيب والأحجام</summary><table><thead><tr><th>Dip (cm)</th><th>Volume (bbl)</th></tr></thead><tbody>{candidate.points.map(p=><tr key={p.level}><td>{p.level}</td><td>{p.volume}</td></tr>)}</tbody></table></details>
    <button onClick={()=>void run(async()=>{await importVersion(db!,tank,candidate.source,candidate.raw);show(undefined)})}>تأكيد استيراد الإصدار</button></article>}</section>}
    <p role="status">{message}</p></section></Console>
}
