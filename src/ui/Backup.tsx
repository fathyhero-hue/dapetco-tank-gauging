import {useState} from 'react'
import {backup,inspect,restore} from '../storage/backup'
export function Backup(){
 const [raw,setRaw]=useState(''),[summary,setSummary]=useState(''),[message,note]=useState('')
 return <section><h2>النسخ الاحتياطي والاستعادة</h2><p>تحتوي النسخة على بيانات خاصة بالشركة. احفظها في مكان آمن.</p>
 <button onClick={async()=>{try{const b=await backup(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(b)],{type:'application/json'}));a.download='DAPETCO-backup-'+b.created.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);note('تم تجهيز النسخة')}catch(e){note(String(e))}}}>تنزيل نسخة كاملة</button>
 <label>معاينة نسخة JSON<input type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];setRaw('');setSummary('');if(!f)return;try{const text=await f.text(),b=await inspect(text);setRaw(text);setSummary(b.created+' · '+b.data.tanks.length+' تانكات · '+b.data.versions.length+' معايرات · '+b.data.thermal.length+' جداول · '+b.data.drafts.length+' سجلات')}catch(err){note(String(err))}}}/></label>
 {raw&&<><p>{summary}</p><button onClick={async()=>{try{await restore(raw);alert('اكتملت الاستعادة');location.reload()}catch(e){note(String(e))}}}>تأكيد دمج النسخة</button></>}<p role="status">{message}</p></section>
}
