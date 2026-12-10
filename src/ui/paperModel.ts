import Big from 'big.js'
import type {Saved} from '../storage/operations'
import type {Analysis} from '../storage/history'
import type {Tank} from '../storage/tanks'

export const title='Oil pumping calculation for Dapetco / Bapetco'
export const headings=['Tank No.','Time','Dip.cm','Table vol.','Oil Temp °F','Ambient Temp °F','Shell Temp °F','Oil Temp corr. Factor','Shell corr. Factor','Final Vol.','Gross Vol.','Net Vol.','Salt Content','BS&W %','API @ 60 °F','Water in Oil']
export const widths=[49,53,60,122,55,59,54,98,100,91,66,72,50,46,53,90]
export const warning='For review only · Not approved for operational use'
export interface Cell {value:string;cols:number;rows:number;numeric?:boolean}
export type PaperRow=(Cell|null)[]
const c=(value:string,cols=1,rows=1,numeric=false):Cell=>({value,cols,rows,numeric})
export function paperModel(records:Saved[],analysis:Analysis,tanks:Tank[]){
 const data:PaperRow[]=[], dates=new Set<string>(),fields=new Set<string>()
 const totals={gross:new Big(0),water:new Big(0),net:new Big(0)}
 let pumping=false
 const merged=(col:number)=>col===0||col>=10
 function append(values:string[],span:number,second=false){
  data.push(values.map((v,j)=>second&&merged(j)?null:c(v,1,merged(j)?span:1,j>=2)))
 }
 for(const s of records){
  s.draft.lines.forEach((l,i)=>{
   const r=s.result?.lines[i],tank=s.labels?.[l.tank]??tanks.find(t=>t.id===l.tank)
   if(tank?.location)fields.add(tank.location)
   const pump=s.draft.mode==='pump',transfer=pump?r?.transfer:null
   if(transfer){
    pumping=true
    for(const k of ['gross','net','water'] as const)totals[k]=totals[k].plus(transfer[k])
   }
   for(const k of ['before','after'] as const){
    if(k==='after'&&!pump)continue
    const v=r?.[k],input=l[k];if(input.time)dates.add(input.time.slice(0,10))
    append([tank?.number??'',input.time.slice(11),input.dip,v?.tableVolume??'',input.oil,input.ambient,v?.shellFactor.temperatureF??'',v?.oilFactor.value??'',v?.shellFactor.value??'',v?.final??'',pump?transfer?.gross??'':l.gross??'',pump?transfer?.net??'':l.net??'',l.salt,l.bsw,l.api,pump?transfer?.water??'':l.water??''],pump?2:1,k==='after')
   }
  })
 }
 while(data.length<22){
  const span=data.length===21?1:2
  append(Array(16).fill(''),span)
  if(span===2)append(Array(16).fill(''),1,true)
 }
 const total=(k:keyof typeof totals)=>pumping&&!records.some(s=>s.draft.mode==='pump'&&!s.result)?totals[k].toFixed():''
 const sum=['Sum',...Array(9).fill(''),total('gross'),total('net'),analysis.salt,analysis.bsw,analysis.api,total('water')].map((v,j)=>c(v,1,1,j>=10))
 const meta=[[c('Company:    DAPETCO',5),c('Date:    '+[...dates].sort().join(' / '),11)],[c('Ticket no.    '+analysis.ticket,5),c('Field:    '+[...fields].join(', '),11)]]
 const groups=[c('Measured values',12),c('Oil Analysis',3),c('')]
 const footer=[
  [c('Total Oil Pumped to AL-Hamra (BBLS)    '+total('gross'),6),c('Water in Oil (BBLS)    '+total('water'),6),c('Shipping line salt content:    PTB',4)],
  [c('Net Oil pumped to AL-Hamra (STB)    '+total('net'),12),c(analysis.shipping,4,1,true)],
  [c('Signatures',16)],[c('Dapetco Rep.',6),c('Bapetco Rep.',10)],[c('Name',6),c('Name',10)],[c('Signature',6),c('Signature',10)]
 ]
 return {meta,groups,headers:headings.map(v=>c(v)),data,sum,footer,total}
}
