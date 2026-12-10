import { expect, it } from 'vitest'
import { reviewPumping, reviewTransfer } from '../src/calculation/pumping'

function fixture(oil: boolean) {
  const page = { id: 'sample', source: 'sample', secondSource: 'sample', sha256: '0'.repeat(64),
    secondSha256: '0'.repeat(64), temperatureStart: 80, temperatureStep: oil ? 0.5 : 1,
    apiStart: oil ? 37 : null, apiStep: oil ? 0.5 : null, rowCount: 2, columnCount: oil ? 2 : 1 }
  const factor = oil ? '1.0000' : '1.00000'
  const cells = Array.from({ length: 2 * page.columnCount }, (_, i) => {
    const row = Math.floor(i / page.columnCount)
    const column = i % page.columnCount
    return { page: page.id, row: row + 1, column: column + 1, temperatureF: 80 + row * page.temperatureStep,
      api: oil ? 37 + column * 0.5 : null, first: factor, second: factor, status: 'matched', factor }
  })
  return { schemaVersion: 1, table: oil ? '6A' : '1A', precision: oil ? 4 : 5, version: 'test',
    release: 'review', pages: [page], cells }
}

const read = reviewPumping(fixture(true), fixture(false))
const input = { dipCm: 10, oilF: '80.25', ambientF: '82.25' }
it('selects higher grid coordinates on ties and rounds each final independently', () => {
  const before = read(input, '37.25', '1630.50')
  expect(before.oilFactor).toMatchObject({ temperatureF: '80.5', api: '37.5' })
  expect(before.shellFactor.temperatureF).toBe('81')
  expect(before.final).toBe('1631')
  expect(read(input, '37.24999999999999999', '1630.49')).toMatchObject({ final: '1630', oilFactor: { api: '37' } })
  expect(reviewTransfer('50', '0', '1')).toMatchObject({ water: '1', net: '49' })
  expect(reviewTransfer('49', '0', '1').water).toBe('0')
})
it('rejects fractional dips and raw coordinates beyond coverage before rounding', () => {
  expect(() => read({ ...input, dipCm: 10.1 }, '37', '1')).toThrow()
  expect(() => read(input, '36.999', '1')).toThrow()
  expect(() => read({ ...input, oilF: '80.501' }, '37', '1')).toThrow()
  expect(() => read({ ...input, ambientF: '90' }, '37', '1')).toThrow()
})
