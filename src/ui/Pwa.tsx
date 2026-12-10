import {useEffect,useState} from 'react'
import {Download,RefreshCw,HardDrive} from 'lucide-react'

function ask(worker:ServiceWorker,command:string){
 return new Promise<boolean>((resolve)=>{
  const channel=new MessageChannel()
  const end=(value:boolean)=>{clearTimeout(timer);channel.port1.close();resolve(value)}
  const timer=setTimeout(()=>end(false),5000)
  channel.port1.onmessage=e=>end(e.data===true)
  worker.postMessage(command,[channel.port2])
 })
}
export function Pwa({settings}:{settings:boolean}){
 const [online,network]=useState(navigator.onLine),[ready,verified]=useState(false)
 const [reg,registered]=useState<ServiceWorkerRegistration>(),[waiting,update]=useState<ServiceWorker|null>(null)
 const [message,note]=useState(''),[stored,persisted]=useState(false)
 useEffect(()=>{
  let active=true,r:ServiceWorkerRegistration|undefined
  const status=()=>{network(navigator.onLine);if(navigator.onLine)void r?.update().catch(()=>{})}
  const verify=async()=>{const w=navigator.serviceWorker?.controller;const ok=w?await ask(w,'VERIFY'):false;if(active)verified(ok)}
  const check=()=>{if(active)update(r?.waiting??null)}
  const found=()=>{r?.installing?.addEventListener('statechange',check);check()}
  const focus=()=>{status();void verify()}
  window.addEventListener('online',status);window.addEventListener('offline',status);window.addEventListener('focus',focus)
  navigator.storage?.persisted?.().then(v=>active&&persisted(v)).catch(()=>{})
  if(import.meta.env.PROD&&'serviceWorker' in navigator){
   navigator.serviceWorker.addEventListener('controllerchange',verify)
   navigator.serviceWorker.register(new URL('./sw.js',document.baseURI),{updateViaCache:'none'}).then(async value=>{
    if(!active)return
    r=value;registered(r);found();r.addEventListener('updatefound',found);await navigator.serviceWorker.ready;await verify()
   }).catch(()=>note('تعذرت تهيئة ملفات العمل دون إنترنت'))
  }
  return ()=>{active=false;window.removeEventListener('online',status);window.removeEventListener('offline',status);window.removeEventListener('focus',focus);navigator.serviceWorker?.removeEventListener('controllerchange',verify);r?.removeEventListener('updatefound',found)}
 },[])
 async function apply(){
  if(!waiting||!confirm('هل حفظت المسودات والتعديلات وتوافق على إعادة فتح التطبيق الآن؟'))return
  const reload=()=>location.reload()
  navigator.serviceWorker.addEventListener('controllerchange',reload,{once:true})
  if(!await ask(waiting,'APPLY')){navigator.serviceWorker.removeEventListener('controllerchange',reload);note('أغلق نوافذ التطبيق الأخرى ثم أعد المحاولة')}
 }
 return <>{waiting&&<aside className="panel" role="status">يتوفر تحديث للتطبيق. احفظ عملك أولًا. <button onClick={apply}><RefreshCw size={16}/> تطبيق التحديث بعد الحفظ</button></aside>}
 {settings&&<section><h2>التثبيت والتخزين المحلي</h2><p>{online?'الشبكة متاحة حسب المتصفح':'الجهاز غير متصل'} · {ready?'ملفات التطبيق جاهزة للعمل دون إنترنت':'لم تكتمل تهيئة العمل دون إنترنت'}</p>
 <details><summary><Download size={16}/> تثبيت DAPETCO</summary><p>Android: افتح قائمة Chrome واختر تثبيت التطبيق أو إضافته إلى الشاشة الرئيسية.</p><p>iPhone وiPad: من مشاركة Safari اختر إضافة إلى الشاشة الرئيسية ثم فتح كتطبيق عند توفر الخيار.</p><p>Windows: اختر تثبيت التطبيق من شريط العنوان أو قائمة التطبيقات في Edge أو Chrome.</p></details>
 <p>البيانات محفوظة على هذا الجهاز. لا توجد مزامنة تلقائية. قد يؤدي مسح بيانات المتصفح أو إزالة التطبيق إلى فقد السجلات. احتفظ بنسخة احتياطية محلية.</p>
 <button disabled={stored||!navigator.storage?.persist} onClick={async()=>{try{const ok=await navigator.storage.persist();persisted(ok);note(ok?'مُنح التخزين المستمر':'لم يمنح المتصفح التخزين المستمر')}catch{note('تعذر طلب التخزين المستمر')}}}><HardDrive size={16}/> {stored?'التخزين المستمر ممنوح':'طلب التخزين المستمر'}</button>
 <button disabled={!reg||!online} onClick={()=>reg?.update().then(()=>note('اكتمل فحص الإصدار')).catch(()=>note('تعذر الاتصال بمصدر التحديث'))}><RefreshCw size={16}/> فحص التحديثات</button></section>}
 {message&&(settings||waiting)&&<p role="status">{message}</p>}</>
}
