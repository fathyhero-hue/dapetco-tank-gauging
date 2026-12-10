import {useState} from 'react'
import {createPortal} from 'react-dom'
import {Printer,FileSpreadsheet} from 'lucide-react'
import type {Row} from 'write-excel-file/browser'
import {displayCubic,isDraft,type Saved} from '../storage/operations'
import type {Tank} from '../storage/tanks'
import {emptyAnalysis,type Analysis} from '../storage/history'
import {paperModel,widths,title,warning,type PaperRow} from './paperModel'
import './paper.css'

export function PumpReport({s,records,tanks,analysis=emptyAnalysis,draft=false}:{draft?:boolean;s?:Saved;records?:Saved[];tanks:Tank[];analysis?:Analysis}){
 const [message,note]=useState('')
 const sources=records??(s?[s]:[])
 if(!sources.length)return null
 const reportTitle=draft||sources.some(isDraft)?title+' · Draft':title
 const m=paperModel(sources,analysis,tanks)
 function row(cells:PaperRow,key:string,cls='',heading=false){
  const Tag=heading?'th':'td'
  return <tr className={cls} key={key}>{cells.map((cell,i)=>cell&&<Tag key={i} colSpan={cell.cols} rowSpan={cell.rows}>{cell.value}</Tag>)}</tr>
 }
 const paper=<article className="ticket-paper" lang="en" dir="ltr"><div className="ticket-title"><img src="./dapetco.png" alt="DAPETCO"/>{reportTitle}</div>
 <table><colgroup>{widths.map((w,i)=><col key={i} style={{width:w/1118*100+'%'}}/>)}</colgroup>
 <thead>{m.meta.map((r,i)=>row(r,'meta'+i,'metadata'))}{row(m.groups,'groups','groups',true)}{row(m.headers,'headers','columns',true)}</thead>
 <tbody>{m.data.map((r,i)=>row(r,'data'+i,'readings'))}{row(m.sum,'sum','sum')}</tbody>
 <tbody className="ticket-footer">{m.footer.map((r,i)=>row(r,'footer'+i,i<2?'shipping':'sign'))}</tbody></table><small>{warning}</small></article>
 async function excel(){
  try{
   const {default:write}=await import('write-excel-file/browser')
   function sheetRow(cells:PaperRow,height:number,grid=false,bold=false,left=false,backgroundColor='#FFFFFF'):Row{
    const result:Row=[]
    for(const cell of cells){
     if(!cell){result.push(null);continue}
     const numeric=cell.numeric&&/^\d+(\.\d+)?$/.test(cell.value)&&cell.value.replace('.','').length<=15
     const decimals=cell.value.split('.')[1]?.length
     result.push({value:numeric?Number(cell.value):cell.value,format:numeric&&decimals?'0.'+'0'.repeat(decimals):undefined,columnSpan:cell.cols,rowSpan:cell.rows,height,fontSize:8,fontFamily:'Arial',fontWeight:bold?'bold':undefined,align:left?'left':'center',alignVertical:'center',backgroundColor:cells===m.groups&&cell.value==='Oil Analysis'?'#2875A9':backgroundColor,textColor:cells===m.groups?'#FFFFFF':'#102B46',borderColor:'#A4B1BB',wrap:true,...(grid?{borderStyle:'thin' as const}:{})},...Array(cell.cols-1).fill(null))
    }
    return result
   }
   const sheet:Row[]=[[{value:'',columnSpan:2,height:40},null,{value:reportTitle,columnSpan:14,fontWeight:'bold',fontFamily:'Arial',textColor:'#102B46',alignVertical:'center',align:'left',height:40,fontSize:16}],...m.meta.map(r=>sheetRow(r,14,false,true,true)),sheetRow(m.groups,16,true,true,false,'#102B46'),sheetRow(m.headers,27,true,true,false,'#E4EDF3'),...m.data.map(r=>sheetRow(r,11,true)),sheetRow(m.sum,17,true,true,false,'#D9E6EF'),...m.footer.map((r,i)=>sheetRow(r,i>3?20:15,true,i<=3,i>=2,i<2?'#F3F6F8':i===2?'#E4EDF3':'#FFFFFF')),[{value:warning,columnSpan:16,fontSize:7}]]
   const content=await(await fetch('./dapetco.png')).blob()
   await write(sheet,{sheet:'Oil Pumping',orientation:'landscape',showGridLines:false,columns:widths.map(w=>({width:w/8})),images:[{content,contentType:'image/png',height:50,width:50,dpi:96,anchor:{row:1,column:1}}]}).toFile('DAPETCO-report.xlsx')
   note('اكتمل التصدير')
  }catch(e){note(String(e))}
 }
 return <><h3>معاينة التقرير</h3><div className="paper-scroll" dir="ltr">{paper}</div>{m.total('gross')&&<p dir="ltr">{(['gross','water','net'] as const).map(k=><span key={k}>{k} {displayCubic(m.total(k))} m³　</span>)}</p>}<button onClick={()=>window.print()}><Printer size={16}/> طباعة</button><button onClick={()=>window.print()}><Printer size={16}/> حفظ PDF</button><button onClick={excel}><FileSpreadsheet size={16}/> تصدير Excel</button><p role="status">{message}</p>{createPortal(<div id="print-report">{paper}</div>,document.body)}</>
}
