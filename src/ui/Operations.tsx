import { useEffect,useState } from 'react'
import {ManualFields} from './ManualFields'
import {appendRevision} from '../storage/history'
import type { Tank,Version,openRegistry } from '../storage/tanks'
import { openOperations,evaluate,displayCubic,isDraft,type Draft,type Input,type Line,type Result,type Saved } from '../storage/operations'

function reading():Input {
  const now=new Date()
  return {time:new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16),dip:'',oil:'',ambient:''}
}
const line=():Line=>({tank:'',revision:'',api:'',bsw:'',salt:'',before:reading(),after:reading()})
const fresh=():Draft=>({mode:'measure',oil:'',shell:'',lines:[line()]})
function amount(s:string){return <bdi>{s} bbl · {displayCubic(s)} m³</bdi>}
export function Results({result}:{result:Result}) {
  return <section><h3>نتائج المراجعة</h3>{result.lines.map((l,i)=><section key={l.tank}><h4>قراءة التانك {i+1} · {l.revision}</h4>
    {[l.before,l.after].map((r,j)=>r && <div key={j}><strong>Final {j?'بعد':'قبل'} {amount(r.final)}</strong>
    <details><summary>خطوات الحساب</summary><p>Table Volume {r.tableVolume} bbl</p><p>Shell {r.shellRaw} → {r.shellFactor.temperatureF} °F</p>
    <p>Oil Factor {r.oilFactor.value} عند {r.oilFactor.temperatureF} °F و {r.oilFactor.api} °API</p><p>Shell Factor {r.shellFactor.value}</p><p>Final قبل التقريب {r.finalRaw} bbl</p></details></div>)}
    {l.transfer && <p>Gross {amount(l.transfer.gross)} · Water {amount(l.transfer.water)} · Net {amount(l.transfer.net)}</p>}</section>)}
    {result.totals && <strong>الإجمالي · Gross {amount(result.totals.gross)} · Water {amount(result.totals.water)} · Net {amount(result.totals.net)}</strong>}</section>
}
interface Props {tableKey:string;mode:"pump"|"measure";restored?:Saved;editing?:Saved;onSave:()=>void;registry:Awaited<ReturnType<typeof openRegistry>>;tanks:Tank[];versions:Version[]}
export function Operations({registry,tanks,versions,mode,tableKey,restored,editing,onSave}:Props){
  const [db,setDb]=useState<Awaited<ReturnType<typeof openOperations>>>()
  const [tables,setTables]=useState<[string,string][]>([])

  const [draft,setDraft]=useState<Draft>(()=>editing?structuredClone(editing.draft):({...fresh(),mode}))
  const [working,setWorking]=useState<Saved|undefined>(editing)
  const set=(next:Draft)=>{
    setDraft(next)
    if(db&&!editing)void db.put('settings',{id:'editor-'+mode,value:JSON.stringify(next)}).catch(e=>note(String(e)))
  }
  const [result,show]=useState<Result|null>(null)
  const [error,report]=useState('')
  const [notice,note]=useState('')
  useEffect(()=>{if(restored){setWorking(undefined);setDraft(structuredClone(restored.draft))}},[restored])
  useEffect(()=>{if(editing)return
    let active=true
    openOperations().then(async d=>{try{const editor=await d.get('settings','editor-'+mode)
      if(active && editor)setDraft(JSON.parse(editor.value))
    }finally{d.close()}}).catch(e=>note(String(e)))
    return ()=>{active=false}
  },[mode,editing])
  useEffect(()=>{openOperations().then(async d=>{setTables(await d.getAllKeys('thermal'));setDb(d)}).catch(e=>note(String(e)))},[versions,tableKey])
  useEffect(()=>{
    let active=true
    show(null)
    if(db) evaluate(db,registry,draft).then(r=>{if(active){show(r);report('')}}).catch(e=>{if(active)report(({'Outside table coverage':'المدخلات خارج نطاق الجداول','Invalid decimal':'أكمل المدخلات الرقمية','Invalid transfer':'تحقق من نسبة BS&W'} as Record<string,string>)[e.message] ?? e.message)})
    return ()=>{active=false}
  },[db,registry,draft,tables,versions,tanks])
  const update=(i:number,change:Partial<Line>)=>set({...draft,lines:draft.lines.map((l,n)=>n===i?{...l,...change}:l)})
  const [lastSaved,markSaved]=useState('')
  async function save(complete=false){
    if(!db)return
    let snapshot=null
    try{snapshot=await evaluate(db,registry,draft)}catch(e){if(complete)throw e}
    const parent=working??restored
    const mutable=parent&&isDraft(parent)?parent:undefined
    const next:Saved={id:mutable?.id??crypto.randomUUID(),date:new Date().toISOString(),draft,result:snapshot,status:complete?'review':'draft',
      previous:mutable?mutable.previous:parent?.id,labels:Object.fromEntries(tanks.map(t=>[t.id,{number:t.number,location:t.location}]))}
    await appendRevision(next,mutable);setWorking(next)
    markSaved(JSON.stringify(draft));onSave();note(complete?(mode==='measure'?'حُفظ القياس':'حُفظت عملية الضخ'):'حُفظت نسخة المسودة')
  }
  return <section className="panel"><h2>إصدارات التصحيح</h2>
    {(['oil','shell'] as const).map((k,i)=><label key={k}>إصدار Table {i?'1-A':'6A'}<select aria-label={i?'إصدار Table 1-A':'إصدار Table 6A'} value={draft[k]} onChange={e=>set({...draft,[k]:e.target.value})}><option value="">اختر الإصدار</option>{tables.filter(([t])=>t===(i?'1A':'6A')).map(([,v])=><option key={v}>{v}</option>)}</select></label>)}
    {draft.lines.map((l,i)=><fieldset key={i}><legend>التانك {i+1}</legend>
    <label>التانك<select aria-label="التانك" value={l.tank} onChange={e=>update(i,{tank:e.target.value,revision:''})}><option value="">اختر التانك</option>{tanks.filter(t=>!t.archived).map(t=><option key={t.id} value={t.id} disabled={draft.lines.some((x,n)=>n!==i&&x.tank===t.id)}>{t.number} · {t.name}</option>)}</select></label>
    <label>إصدار المعايرة<select aria-label="إصدار المعايرة" value={l.revision} onChange={e=>update(i,{revision:e.target.value})}><option value="">اختر الإصدار</option>{versions.filter(v=>v.tankId===l.tank).map(v=><option key={v.revision}>{v.revision}</option>)}</select></label>
    {(['api','bsw','salt'] as const).filter(k=>draft.mode==='pump'||k==='api').map(k=><label key={k}>{{api:'API @60°F',bsw:'BS&W (%)',salt:'Salt Content (PTB)'}[k]}<input inputMode="decimal" value={l[k]} onChange={e=>update(i,{[k]:e.target.value})}/></label>)}
    {mode==='measure' && <ManualFields line={l} change={v=>update(i,v)}/>}
    {(['before','after'] as const).filter(k=>draft.mode==='pump'||k==='before').map(k=><section key={k}><h4>{draft.mode==='measure'?'القياس':k==='before'?'قبل الضخ':'بعد الضخ'}</h4>
    {(['time','dip','oil','ambient'] as const).map(f=><label key={f}>{{time:'تاريخ ووقت القياس',dip:'Dip (cm)',oil:'Oil Temperature (°F)',ambient:'Ambient Temperature (°F)'}[f]}
    <input type={f==='time'?'datetime-local':'text'} inputMode={f==='dip'?'numeric':f==='time'?undefined:'decimal'} value={l[k][f]} onChange={e=>update(i,{[k]:{...l[k],[f]:e.target.value}})}/></label>)}</section>)}
    {draft.lines.length>1 && <button onClick={()=>set({...draft,lines:draft.lines.filter((_,n)=>i!==n)})}>إزالة التانك</button>}</fieldset>)}
    {draft.mode==='pump' && <button onClick={()=>set({...draft,lines:[...draft.lines,line()]})}>إضافة تانك للعملية</button>}
    {result?<Results result={result}/>:<p role="status">{error}</p>}
    <button disabled={!result||(working?.status==='review'&&lastSaved===JSON.stringify(draft))} onClick={()=>save(true).catch(e=>note(String(e)))}>{mode==='measure'?'حفظ القياس':'حفظ عملية الضخ'}</button>
    <button disabled={lastSaved===JSON.stringify(draft)} onClick={()=>save().catch(e=>note(String(e)))}>حفظ نسخة المسودة</button>{!editing&&<button onClick={()=>{setWorking(undefined);markSaved('');set({...fresh(),mode})}}>مسودة جديدة</button>}
    <p role="status">{notice}</p></section>
}
