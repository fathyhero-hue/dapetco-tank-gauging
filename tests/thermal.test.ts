import { expect, it } from 'vitest'
import { lookupThermal, validateThermal } from '../src/reference-data/thermal'

const factor = '1.0200'
const page = {
  id: 'p', rowCount: 1, columnCount: 1, temperatureStart: 10, temperatureStep: 0.5,
  apiStart: 20, apiStep: 0.5, source: 'photo', sha256: 'a'.repeat(64),
  secondSource: 'photo', secondSha256: 'a'.repeat(64),
}
const cell = {
  page: 'p', row: 1, column: 1, temperatureF: 10, api: 20, first: factor,
  second: factor, factor, status: 'matched',
}
const data = { schemaVersion: 1, table: '6A', precision: 4, version: 'example',
  release: 'approved', pages: [page], cells: [cell] }

it('records original-paper confirmation while retaining image readings and release gate', () => {
  const verified = { ...cell, first: null, second: '1.0199', status: 'humanVerified',
    verificationSource: 'original-paper', verifiedBy: 'user' }
  const review = { ...data, release: 'review', cells: [verified] }
  expect(validateThermal(review)).toEqual([])
  expect(lookupThermal(review, 10, 20)).toBeNull()
  expect(validateThermal({ ...review, cells: [{ ...verified, verifiedBy: '' }] })).not.toEqual([])
})

it('exposes only approved exact coordinates', () => {
  expect(lookupThermal(data, 10, 20)).toBe(factor)
  expect(lookupThermal(data, 10.25, 20)).toBeNull()
  expect(lookupThermal(data, 11, 20)).toBeNull()
  expect(lookupThermal(data, 10, null)).toBeNull()
  expect(lookupThermal({ ...data, release: 'review' }, 10, 20)).toBeNull()
})

it('allows unresolved records for review only', () => {
  const cells = [{ ...cell, status: 'pending', second: null, factor: null }]
  expect(validateThermal({ ...data, release: 'review', cells })).toEqual([])
  expect(validateThermal({ ...data, cells }).length).toBeGreaterThan(0)
})

it.each([
  { cells: [cell, cell] }, { cells: [] }, { cells: [{ ...cell, api: 21 }] },
  { cells: [{ ...cell, second: '1.0300' }] }, { cells: [{ ...cell, factor: '1.020' }] },
  { pages: [{ ...page, rowCount: 2 }] }, { pages: [{ ...page, sha256: '' }] },
])('rejects malformed data %#', change => {
  expect(validateThermal({ ...data, ...change }).length).toBeGreaterThan(0)
})

it('compares observations at shared coordinates', () => {
  const next = { ...cell, page: 'q' }
  const pages = [page, { ...page, id: 'q', source: 'other', sha256: 'c'.repeat(64),
    secondSource: 'other', secondSha256: 'c'.repeat(64) }]
  expect(validateThermal({ ...data, pages, cells: [cell, next] })).toEqual([])
  const conflict = { ...next, first: '1.0201', second: '1.0201', factor: '1.0201' }
  expect(lookupThermal({ ...data, pages, cells: [cell, conflict] }, 10, 20)).toBeNull()
})

it('accepts five decimal places and no API coordinate for shell factors', () => {
  const shell = { ...data, table: '1A', precision: 5,
    pages: [{ ...page, apiStart: null, apiStep: null, temperatureStep: 1 }],
    cells: [{ ...cell, api: null, first: '1.02000', second: '1.02000', factor: '1.02000' }] }
  expect(lookupThermal(shell, 10, null)).toBe('1.02000')
})
