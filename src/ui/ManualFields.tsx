import {useState} from 'react'
import {validateManual,type Line,type Saved} from '../storage/operations'
import {appendRevision} from '../storage/history'

const labels={gross:'Gross (bbl)',net:'Net (STB)',salt:'Salt Content (PTB)',bsw:'BS&W (%)',water:'Water (bbl)'}
export function ManualFields({line,change}:{line:Line;change:(v:Partial<Line>)=>void}){
 return <fieldset><legend>بيانات يدوية اختيارية</legend>{(Object.keys(labels) as (keyof typeof labels)[]).map(k=><label key={k}>{labels[k]}<input inputMode="decimal" value={line[k]??''} onChange={e=>change({[k]:e.target.value})}/></label>)}</fieldset>
}
export function ManualEdit({s,done}:{s:Saved;done:(s:Saved)=>void}){
 const [editing,edit]=useState(false),[line,set]=useState(s.draft.lines[0]),[msg,note]=useState('')
 async function commit(){
  validateManual(line)
   if(JSON.stringify(line)===JSON.stringify(s.draft.lines[0])){edit(false);return}
   const next={...s,id:crypto.randomUUID(),previous:s.id,date:new Date().toISOString(),draft:{...s.draft,lines:[line]}}
   await appendRevision(next);done(next)
 }
 return editing?<section><ManualFields line={line} change={fields=>set({...line,...fields})}/><button onClick={()=>commit().catch(e=>note(String(e)))}>حفظ التعديل</button><button onClick={()=>edit(false)}>إلغاء</button><p role="status">{msg}</p></section>:<button onClick={()=>edit(true)}>تعديل البيانات اليدوية</button>
}
