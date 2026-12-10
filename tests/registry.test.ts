import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { archive, calibrationReader, importVersion, openRegistry, preview, saveTank } from '../src/storage/tanks'

it('preserves versions across edits, failed writes, closure and archive/restore', async () => {
  const name = crypto.randomUUID()
  let db = await openRegistry(name)
  const tank = await saveTank(db,{number:'T',name:'Test',location:'',notes:''})
  const csv = 'tankId,revision,minCm,maxCm,levelCm,volumeBbl\nT,A,0,1,0,1.020\nT,A,0,1,1,2.030'
  await preview(tank,'t.csv',csv)
  expect(await db.count('versions')).toBe(0)
  for (const raw of [csv.replace('1,2.030','0,2.030'),csv.replace('2.030','0.001'),csv.replace('2.030','2.03'),csv.split('\n').slice(0,2).join('\n')])
    await expect(importVersion(db,tank,'t.csv',raw)).rejects.toThrow()
  await expect(preview(tank,'t.json','{')).rejects.toThrow()
  await importVersion(db,tank,'t.csv',csv)
  const prior = await db.get('tanks',tank.id)
  await expect(importVersion(db,tank,'t.csv',csv)).rejects.toThrow()
  expect(await db.get('tanks',tank.id)).toEqual(prior)
  await importVersion(db,tank,'t.csv',csv.replaceAll(',A,',',B,').replace('2.030','3.030'))
  await saveTank(db,{...tank,name:'Edited'},tank.id)
  await archive(db,tank.id,true)
  await expect(calibrationReader(db).volume(tank.id,'A',1)).rejects.toThrow()
  db.close()
  db = await openRegistry(name)
  await archive(db,tank.id,false)
  expect((await db.get('tanks',tank.id))?.name).toBe('Edited')
  expect(await calibrationReader(db).volume(tank.id,'A',1)).toBe('2.030')
  expect(await calibrationReader(db).volume(tank.id,'B',1)).toBe('3.030')
  db.close()
})
