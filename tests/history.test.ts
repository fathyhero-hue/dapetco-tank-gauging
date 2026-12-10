import 'fake-indexeddb/auto'
import {expect,it} from 'vitest'
import {appendRevision,changeHistory,emptyAnalysis,readHistory,saveTicket} from '../src/storage/history'
import {backup,inspect,restore} from '../src/storage/backup'
import {openOperations,type Saved} from '../src/storage/operations'
import {paperModel} from '../src/ui/paperModel'

function sample(mode:'measure'|'pump'):Saved {
 const input={time:'2025-01-01T12:00',oil:'70',ambient:'68',dip:'90'}
 const reading={release:'review',final:'25',finalRaw:'25.010',shellRaw:'70',tableVolume:'25.012',shellFactor:{value:'1.00001',temperatureF:'70',api:undefined},oilFactor:{value:'0.9999',temperatureF:'70',api:'35'}}
 const totals={gross:'21',water:'1',net:'20'}
 return {id:crypto.randomUUID(),date:new Date().toISOString(),draft:{mode,oil:'o',shell:'s',lines:[{tank:'t',revision:'a',before:input,after:input,api:'35',bsw:'1',salt:'2',gross:'1234',net:'1200',water:'34'}]},
  result:{release:'review',policy:'test',oilVersion:'o',oilDigest:'oil',shellVersion:'s',shellDigest:'shell',totals:mode==='pump'?totals:null,
   lines:[{tank:'t',revision:'a',calibrationDigest:'cal',before:reading,after:mode==='pump'?reading:null,transfer:mode==='pump'?{...totals,release:'review',waterRaw:'0.6'}:null}]}}
}
it('keeps one measurement row and sums pumping transfers only',()=>{
 const p=paperModel([sample('measure'),sample('pump')],{...emptyAnalysis,api:'35.10'},[])
 expect(p.total('gross')).toBe('21')
 expect(p.total('water')).toBe('1')
 expect(p.total('net')).toBe('20')
 expect(p.data[0][10]?.value).toBe('1234')
 expect(p.data[0][0]?.rows).toBe(1)
 expect(p.data[1][0]?.rows).toBe(2)
 expect(p.data[2][0]).toBeNull()
 expect(p.sum[14]?.value).toBe('35.10')
})
it('retains history across trash, backup, restore and permanent deletion',async()=>{
 const m=sample('measure'),p=sample('pump')
 await appendRevision(m);await appendRevision(p)
 const t=await saveTicket([m.id,p.id],emptyAnalysis)
 const next={...m,id:crypto.randomUUID(),previous:m.id}
 await appendRevision(next)
 await changeHistory(next.id,'trash')
 await expect(saveTicket([next.id],emptyAnalysis)).rejects.toThrow()
 await expect(appendRevision({...next,id:crypto.randomUUID(),previous:next.id})).rejects.toThrow()
 expect((await readHistory()).active.map(r=>r.id)).toEqual([p.id])
 await changeHistory('report:'+t.id,'trash')
 await expect(changeHistory(next.id,'purge')).rejects.toThrow()
 const raw=JSON.stringify(await backup());await inspect(raw)
 const db=await openOperations()
 for(const store of ['drafts','settings'] as const)await db.clear(store)
 db.close();await restore(raw)
 expect((await readHistory()).trash).toHaveLength(2)
 await changeHistory('report:'+t.id,'restore');await changeHistory(next.id,'restore')
 expect((await readHistory()).reports[0].records).toEqual([m.id,p.id])
 await changeHistory('report:'+t.id,'trash');await changeHistory('report:'+t.id,'purge')
 expect((await readHistory()).active).toHaveLength(2)
 await changeHistory(next.id,'trash');await changeHistory(next.id,'purge')
 expect((await readHistory()).all.map(s=>s.id)).toEqual([p.id])
 await expect(restore(raw)).rejects.toThrow()
 expect((await readHistory()).all.map(s=>s.id)).toEqual([p.id])
})
