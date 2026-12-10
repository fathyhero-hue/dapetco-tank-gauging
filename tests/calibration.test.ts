import { describe, expect, it } from 'vitest'
import { validateCalibration, type Calibration } from '../src/reference-data/calibration'

function fixture(): Calibration {
  return {
    schemaVersion: 1, tankId: 'fictional', revision: 'test', release: 'approved',
    pages: [{ page: 1, file: 'fixture', sha256: 'a'.repeat(64), startCm: 10, blocks: [1, 1], mmCount: 2 }],
    rows: [
      { kind: 'cm' as const, block: 1, row: 1, level: 10, volume: '9007199254740999.1000' },
      { kind: 'cm' as const, block: 2, row: 1, level: 11, volume: '9007199254740999.1001' },
      { kind: 'mm' as const, block: 1, row: 1, level: 1, volume: '0.100' },
      { kind: 'mm' as const, block: 1, row: 2, level: 2, volume: '0.200' },
    ].map(row => ({ ...row, page: 1, first: row.volume, second: row.volume, status: 'matched' })),
  }
}

describe('calibration validation', () => {
  it('accepts a complete source layout with exact large decimals', () => {
    expect(validateCalibration(fixture(), true)).toEqual([])
  })

  it('preserves unresolved disagreements only for review', () => {
    const data = fixture()
    data.release = 'review'
    Object.assign(data.rows[1], { status: 'unresolved', volume: null, second: null })
    expect(validateCalibration(data)).toEqual([])
    expect(validateCalibration(data, true)).not.toEqual([])
    data.release = 'approved'
    expect(validateCalibration(data)).not.toEqual([])
  })

  const mutations: [string, (data: Calibration) => void][] = [
    ['missing row', d => d.rows.pop()],
    ['duplicate position', d => { d.rows[1] = d.rows[0] }],
    ['wrong page', d => { d.rows[0].page = 2 }],
    ['wrong block', d => { d.rows[0].block = 8 }],
    ['wrong millimetre level', d => { d.rows[2].level = 3 }],
    ['source precision mismatch', d => { d.rows[2].second = '0.1' }],
    ['numeric field', d => Object.assign(d.rows[2], { first: 0.1 })],
    ['negative volume', d => { d.rows[2].volume = '-1' }],
    ['invalid source fingerprint', d => { d.pages[0].sha256 = 'invalid' }],
    ['decreasing millimetres', d => {
      Object.assign(d.rows[3], { first: '0.01', second: '0.01', volume: '0.01' })
    }],
  ]
  it.each(mutations)('rejects %s', (_, change) => {
    const data = fixture()
    change(data)
    expect(validateCalibration(data)).not.toEqual([])
  })

  it('checks cumulative ordering across pages and scope of millimetre offsets', () => {
    const data = fixture()
    data.pages.push({ ...data.pages[0], page: 2, sha256: 'b'.repeat(64), startCm: 12 })
    data.rows.push(...data.rows.map(row => ({
      ...row, page: 2, level: row.level + (row.kind === 'cm' ? 2 : 0),
    })))
    expect(validateCalibration(data)).toEqual(['Volume does not increase at cm/12'])
  })
})
