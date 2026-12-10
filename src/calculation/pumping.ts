import Big from 'big.js'
import { validateThermal } from '../reference-data/thermal'
import { validateCalibration, type Calibration } from '../reference-data/calibration'

export interface Table {
  table: string
  pages: {temperatureStart: number; temperatureStep: number; rowCount: number;
    apiStart: number | null; apiStep: number | null; columnCount: number}[]
  cells: {temperatureF: number; api: number | null; factor: string | null}[]
}

export interface Reading {
  dipCm: number
  oilF: string
  ambientF: string
}

function decimal(value: string) {
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value)) throw Error('Invalid decimal')
  return new Big(value)
}

export function calibratedVolume(calibration: Calibration, dipCm: number) {
  if (!Number.isSafeInteger(dipCm) || validateCalibration(calibration).length) throw Error('Invalid calibration or dip')
  const row = calibration.rows.find(r => r.kind === 'cm' && r.level === dipCm)
  if (!row?.volume || row.status !== 'matched') throw Error('Dip unavailable')
  return row.volume
}

function factor(table: Table, temperature: Big, api?: Big) {
  const covered = table.pages.some(p => temperature.gte(p.temperatureStart)
    && temperature.lte(p.temperatureStart + (p.rowCount - 1) * p.temperatureStep)
    && (!api || (p.apiStart !== null && p.apiStep !== null && api.gte(p.apiStart)
      && api.lte(p.apiStart + (p.columnCount - 1) * p.apiStep))))
  if (!covered) throw Error('Outside table coverage')
  const t = api ? temperature.times(2).round(0, Big.roundHalfUp).times('0.5') : temperature.round(0, Big.roundHalfUp)
  const a = api?.times(2).round(0, Big.roundHalfUp).times('0.5')
  const value = table.cells.find(c => c.temperatureF === t.toNumber() && c.api === (a?.toNumber() ?? null))?.factor
  if (!value) throw Error('Missing factor')
  return { value, temperatureF: t.toString(), api: a?.toString() }
}

export function reviewPumping(oil: Table, shell: Table) {
  if (oil.table !== '6A' || shell.table !== '1A' || [oil, shell].some(t =>
    validateThermal(t).length || t.cells.some(c => c.factor === null))) throw Error('Invalid references')
  return function reading(input: Reading, api: string, tableVolume: string) {
    if (!Number.isSafeInteger(input.dipCm) || input.dipCm < 0) throw Error('Invalid dip')
    const volume = decimal(tableVolume)
    if (volume.lt(0)) throw Error('Negative volume')
    const oilF = decimal(input.oilF)
    const shellF = oilF.times(7).plus(decimal(input.ambientF)).times('0.125')
    const oilFactor = factor(oil, oilF, decimal(api))
    const shellFactor = factor(shell, shellF)
    const product = volume.times(oilFactor.value).times(shellFactor.value)
    const final = product.round(0, Big.roundHalfUp)
    return { release: 'review', tableVolume, shellRaw: shellF.toFixed(), oilFactor, shellFactor,
      finalRaw: product.toFixed(), final: final.toFixed(0) }
  }
}

export function reviewTransfer(before: string, after: string, bswPercent: string) {
  if (![before, after].every(v => /^\d+$/.test(v))) throw Error('Expected rounded final volumes')
  const gross = decimal(before).minus(decimal(after))
  const percent = decimal(bswPercent)
  if (gross.lt(0) || percent.lt(0) || percent.gt(100)) throw Error('Invalid transfer')
  const waterRaw = gross.times(percent).times('0.01')
  const water = waterRaw.round(0, Big.roundHalfUp)
  return { release: 'review', waterRaw: waterRaw.toFixed(), gross: gross.toFixed(0), water: water.toFixed(0), net: gross.minus(water).toFixed(0) }
}
