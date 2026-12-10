import {changeHistory,emptyAnalysis,readHistory,saveTicket,type Ticket,type Item} from '../storage/history'
import {ManualEdit} from './ManualFields'
import {Report} from './Report'
import {author, version} from '../../package.json'
import {Pwa} from './Pwa'
import {Backup} from './Backup'
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {LayoutDashboard,Ruler,ArrowLeftRight,Database,History,Settings,Warehouse,ChevronLeft,ClipboardList,Layers,ShieldCheck,CalendarDays} from 'lucide-react'
import {Operations,Results} from './Operations'
import {displayCubic,isDraft,openOperations,importThermal,type Saved} from '../storage/operations'
import type {openRegistry,Tank,Version} from '../storage/tanks'

const pages={home:['الرئيسية',LayoutDashboard],measure:['قياس تانك',Ruler],pump:['عملية ضخ',ArrowLeftRight],tanks:['التانكات',Warehouse],tables:['الجداول',Database],records:['السجلات',History],settings:['الإعدادات',Settings]} as const
type Page=keyof typeof pages
function readRoute(){
 const hash=globalThis.location?.hash??''
 if(!hash.startsWith('#preview/'))return ''
 try{return decodeURIComponent(hash.slice(9))}catch{return hash.slice(9)}
}
export function Console({registry,tanks,versions,children}:{registry?:Awaited<ReturnType<typeof openRegistry>>;tanks:Tank[];versions:Version[];children:ReactNode}){
 const [route,setRoute]=useState(readRoute),[loaded,setLoaded]=useState(false)
 const [page,go]=useState<Page>(()=>readRoute()?'records':'home')
 const listY=useRef(0),returning=useRef(false)
 useEffect(()=>{
  const sync=()=>{const current=readRoute();setRoute(current);go('records');returning.current=!current}
  window.addEventListener('popstate',sync)
  return ()=>window.removeEventListener('popstate',sync)
 },[])
 useLayoutEffect(()=>{
  if(route)window.scrollTo(0,0)
  else if(returning.current){window.scrollTo(0,listY.current);returning.current=false}
 },[route,page])
 function preview(id:string,replace=false){
  const report=reports.find(r=>'report:'+r.id===id);setAnalysis(report?.analysis??emptyAnalysis)
  if(!route)listY.current=page==='records'?window.scrollY:0
  history[replace||route?'replaceState':'pushState']({preview:true},'', '#preview/'+encodeURIComponent(id))
  setRoute(id);go('records');note('')
 }
 function back(){
  if(history.state?.preview)history.back()
  else{history.replaceState(null,'',location.pathname+location.search);returning.current=true;setRoute('');go('records')}
 }
 const [saved,setSaved]=useState<Saved[]>([])
 const [tables,setTables]=useState<string[]>([])
 const [message,note]=useState('')

 const [all,setAll]=useState<Saved[]>([]),[reports,setReports]=useState<Ticket[]>([]),[trash,setTrash]=useState<Item[]>([])
 const [ids,setIds]=useState<string[]>([]),[analysis,setAnalysis]=useState(emptyAnalysis)
 const selected=saved.find(s=>s.id===route)
 const ticket=reports.find(t=>'report:'+t.id===route)
 useEffect(()=>{if(ticket)setAnalysis(ticket.analysis)},[ticket?.id,ticket?.date])
 async function action(id:string,kind:'trash'|'restore'|'purge'){
  if(kind!=='restore'&&!window.confirm(kind==='purge'?'حذف نهائي من هذا الجهاز؟ لا يمكن التراجع عن هذه الخطوة.':'نقل هذا السجل إلى سلة المحذوفات؟'))return
  try{await changeHistory(id,kind);setIds([]);await refresh();if(route)back();note(kind==='restore'?'تمت الاستعادة':'اكتمل الحذف')}catch(e){note(String(e))}
 }
 const [restore,setRestore]=useState<Saved>()
 const [until,end]=useState('')
 const [query,search]=useState(''),[date,setDate]=useState(''),[kind,filter]=useState('')
 async function refresh(){
  const db=await openOperations()
  try{const h=await readHistory();setAll(h.all);setSaved(h.active);setReports(h.reports);setTrash(h.trash);setLoaded(true)
   setTables((await db.getAll('thermal')).map(t=>t.table+' · '+t.version+' · '+Math.min(...t.data.pages.map(p=>p.temperatureStart))+'–'+Math.max(...t.data.pages.map(p=>p.temperatureStart+(p.rowCount-1)*p.temperatureStep))+' °F · review'))
  }finally{db.close()}
 }
 useEffect(()=>{refresh().catch(e=>note(String(e)))},[])
 function navigate(p:Page){if(route&&p==='records'){back();return}if(route){setRoute('');history.replaceState(null,'',location.pathname+location.search)}go(p);window.scrollTo(0,0)}
 const names=(s:Saved)=>s.draft.lines.map(l=>s.labels?.[l.tank]?.number||tanks.find(t=>t.id===l.tank)?.number||'—').join('، ')
 const list=(items:Saved[])=>items.length?items.map(s=><div key={s.id}><button className="record" onClick={()=>{setAnalysis(emptyAnalysis);preview(s.id)}}><ClipboardList/><span>{s.draft.mode==='pump'?'عملية ضخ':'قياس تانك'} · {names(s)}<small>{isDraft(s)?'مسودة · Draft':'نتيجة مراجعة'} · {new Date(s.date).toLocaleString('ar-EG')}</small>{s.draft.mode==='measure'&&s.result&&<small>{s.draft.lines[0].before.time.replace('T',' ')} · {s.draft.lines[0].before.dip} cm · {s.result.lines[0].before.final} bbl · {displayCubic(s.result.lines[0].before.final)} m³</small>}</span><ChevronLeft/></button>{page==='records'&&<label><input type="checkbox" checked={ids.includes(s.id)} onChange={e=>{setIds(e.target.checked?[...ids,s.id]:ids.filter(id=>id!==s.id))}}/>ضم إلى التقرير · {names(s)}</label>}<button onClick={()=>action(s.id,'trash')}>حذف السجل</button></div>):<p className="empty">لا توجد عمليات محفوظة بهذا العرض.</p>
 const analysisForm=<fieldset><legend>بيانات التقرير اليدوية</legend>{(Object.keys(emptyAnalysis) as (keyof typeof analysis)[]).map(k=><label key={k}>{{ticket:'Ticket no.',salt:'Sum Salt Content',bsw:'Sum BS&W %',api:'Sum API',shipping:'Shipping line salt content (PTB)'}[k]}<input value={analysis[k]} onChange={e=>setAnalysis({...analysis,[k]:e.target.value})}/></label>)}{[true,false].map(draft=><button key={String(draft)} onClick={async()=>{try{const t=await saveTicket(ticket?.records??(selected?[selected.id]:ids),analysis,draft,ticket);setIds([]);await refresh();preview('report:'+t.id);setAnalysis(t.analysis);note(draft?'حُفظت مسودة التقرير':'حُفظ التقرير الموحد')}catch(e){note(String(e))}}}>{draft?'حفظ مسودة التقرير':'حفظ التقرير الموحد'}</button>)}</fieldset>
 const logo=<img src="./dapetco.webp" alt="شعار شركة جنوب الضبعة للبترول" className="logo"/>
 const ready=tanks.filter(t=>!t.archived&&versions.some(v=>v.tankId===t.id)).length
 return <div dir="rtl"><header>{logo}<div><b>DAPETCO</b><small>شركة جنوب الضبعة للبترول</small></div><span className="review"><ShieldCheck size={15}/> للمراجعة فقط</span></header>
 <nav>{(Object.keys(pages) as Page[]).map(p=>{const [name,Icon]=pages[p];return <button key={p} aria-current={page===p?'page':undefined} onClick={()=>navigate(p)}><Icon size={20}/>{name}</button>})}</nav>
 <main><div className="crumb">نظام قياس الزيت الخام <ChevronLeft size={14}/> {pages[page][0]}</div>
 <h1>{route?'معاينة السجل المحفوظ':page==='home'?'لوحة العمليات':pages[page][0]}</h1>
 <Pwa settings={page==='settings'}/>
 {page==='home'&&<><div className="identity">{logo}<div><small>شركة جنوب الضبعة للبترول</small><h2>نظام قياس الزيت الخام</h2><span>قياس تانكات الزيت الخام</span></div><CalendarDays className="calendar"/><time>{new Date().toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric'})}</time></div>
 <h2>بدء عملية</h2><div className="actions">{(['measure','pump'] as const).map(p=>{const Icon=pages[p][1];return <button key={p} onClick={()=>navigate(p)}><Icon/><span>{p==='pump'?'عملية ضخ جديدة':'قياس تانك جديد'}</span><ChevronLeft/></button>})}</div>
 <h2>نظرة عامة</h2><div className="stats">{[[Warehouse,tanks.length,'التانكات المسجلة','tanks'],[Layers,ready,'تانكات بمعايرة','tables'],[ClipboardList,saved.length,'العمليات المحفوظة','records'] as const].map(([Icon,n,title,target])=>{const Symbol=Icon as typeof Warehouse;return <button key={String(title)} onClick={()=>navigate(target as Page)}><Symbol/><b>{String(n)}</b><span>{String(title)}</span></button>})}</div>
 <h2>آخر العمليات</h2>{list(saved.slice(0,4))}<footer className="developer-credit" lang="en" dir="ltr">Designed &amp; Developed by {author}</footer></>}
 {registry&&(['measure','pump'] as const).map(mode=><div hidden={page!==mode} key={mode}><Operations registry={registry} tanks={tanks} versions={versions} tableKey={tables.join("|")} mode={mode} restored={restore?.draft.mode===mode?restore:undefined} onSave={()=>void refresh()}/></div>)}
 {(page==='tanks'||page==='tables')&&children}
 {page==='tables'&&<section className="panel"><h2>جداول التصحيح الحراري</h2><label>استيراد Table 6A وTable 1-A (JSON)<input type="file" multiple accept=".json" onChange={async e=>{const files=Array.from(e.target.files??[]);const db=await openOperations();try{for(const f of files)await importThermal(db,f);note('اكتمل التحقق والاستيراد')}catch(err){note(String(err))}finally{db.close();await refresh()}}}/></label>{tables.map(t=><p key={t}>{t}</p>)}<p role="status">{message}</p></section>}
 {page==='records'&&<>{!route&&<><div className="filters"><label>بحث بالتانك<input value={query} onChange={e=>search(e.target.value)}/></label><label>من تاريخ العملية<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>إلى تاريخ<input type="date" value={until} onChange={e=>end(e.target.value)}/></label><label>نوع العملية<select value={kind} onChange={e=>filter(e.target.value)}><option value="">الكل</option><option value="measure">قياس</option><option value="pump">ضخ منفرد</option><option value="multi">ضخ متعدد</option></select></label></div>
 {list(saved.filter(s=>names(s).includes(query)&&(!kind||(s.draft.lines.length>1?'multi':s.draft.mode)===kind)&&(!date||s.draft.lines[0]?.before.time.slice(0,10)>=date)&&(!until||s.draft.lines[0]?.before.time.slice(0,10)<=until)))}
 <p role="status">{message}</p>
 {ids.length>0&&<>{analysisForm}<section className="panel"><Report records={ids.map(id=>all.find(s=>s.id===id)!)} tanks={tanks} analysis={analysis}/></section></>}
 {reports.length>0&&<section><h2>التقارير الموحدة المحفوظة</h2>{reports.map(t=><div key={t.id}><button onClick={()=>{preview('report:'+t.id)}}>فتح التقرير {t.status==='draft'?'· Draft':''} · {t.analysis.ticket||new Date(t.date).toLocaleString('ar-EG')}</button><button onClick={()=>action('report:'+t.id,'trash')}>حذف التقرير</button></div>)}</section>}
 <details><summary>سلة المحذوفات ({trash.length})</summary>{trash.map(item=><div key={item.id}>{item.name} · {new Date(item.events.at(-1)!.at).toLocaleString('ar-EG')} <button onClick={()=>action(item.id,'restore')}>استعادة السجل</button><button onClick={()=>action(item.id,'purge')}>حذف نهائي</button></div>)}</details>
 </>}
 {route&&<><button onClick={back}>رجوع إلى السجلات</button><p role="status">{message}</p></>}
 {route&&!selected&&!ticket&&<p>{loaded?'السجل غير متاح في السجلات النشطة':'جارٍ تحميل السجل…'}</p>}
 {ticket&&<section id="saved-preview" className="panel"><Report records={ticket.records.map(id=>all.find(s=>s.id===id)!)} tanks={tanks} analysis={ticket.analysis} draft={ticket.status==='draft'}/>{ticket.status==='draft'&&<>{analysisForm}{ticket.records.map(id=>{const source=all.find(s=>s.id===id);return source&&isDraft(source)&&<button key={id} onClick={()=>preview(id)}>استكمال مسودة {names(source)}</button>})}</>}<button onClick={()=>action('report:'+ticket.id,'trash')}>حذف التقرير</button></section>}
 {selected&&<section id="saved-preview" className="panel"><h2>{selected.draft.mode==='pump'?'عملية ضخ':'قياس تانك'} · {names(selected)}</h2>{selected.draft.mode==='measure'&&selected.result&&<p dir="ltr">{selected.draft.lines[0].before.dip} cm · {selected.result.lines[0].before.final} bbl · {displayCubic(selected.result.lines[0].before.final)} m³</p>}{!isDraft(selected)&&selected.draft.mode==='measure'&&<ManualEdit key={selected.id} s={selected} done={async next=>{await refresh();preview(next.id,true)}}/>}<button onClick={()=>action(selected.id,'trash')}>حذف السجل</button><Report s={selected} tanks={tanks} analysis={analysis}/>{selected.result&&<details><summary>بيانات التقرير اليدوية</summary>{analysisForm}</details>}<details><summary>المدخلات والإصدارات والمعاملات المحفوظة</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(selected,null,2)}</pre></details>{selected.result?<Results result={selected.result}/>:<p>مسودة غير مكتملة</p>}{isDraft(selected)&&registry?<details><summary>تعديل واستكمال المسودة</summary><Operations key={selected.id} editing={selected} registry={registry} tanks={tanks} versions={versions} tableKey={tables.join('|')} mode={selected.draft.mode} onSave={()=>void refresh()}/></details>:<button onClick={()=>{setRestore(structuredClone(selected));navigate(selected.draft.mode)}}>استعادة المسودة</button>}</section>}</>}
 {page==='settings'&&<section className="panel">{logo}<h2>نظام قياس الزيت الخام</h2><p>شركة جنوب الضبعة للبترول · DAPETCO</p><details><summary>حول التطبيق</summary><p>إصدار التطبيق <bdi>{version}</bdi></p><p lang="en" dir="ltr">{author}<small>Software Developer</small></p></details><p>حالة الحسابات · مراجعة غير معتمدة</p><button onClick={()=>navigate('tables')}>إدارة الجداول المحلية</button><Backup/></section>}
 </main></div>
}
