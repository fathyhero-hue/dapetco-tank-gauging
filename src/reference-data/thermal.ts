const record = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input)
const label = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const hash = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value)
const halfStep = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value * 2)
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

interface Grid {
  id: string
  rowCount: number
  columnCount: number
  temperatureStart: number
  temperatureStep: number
  apiStart: number | null
  apiStep: number | null
}

function grid(page: unknown, oil: boolean): page is Grid {
  if (!record(page) || !label(page.id) || !label(page.source) || !hash(page.sha256)
    || !label(page.secondSource) || !hash(page.secondSha256)
    || !count(page.rowCount) || !count(page.columnCount)
    || !halfStep(page.temperatureStart)) return false
  if (oil) return page.temperatureStep === 0.5 && page.apiStep === 0.5 && halfStep(page.apiStart)
  return page.temperatureStep === 1 && Number.isInteger(page.temperatureStart)
    && page.apiStart === null && page.apiStep === null && page.columnCount === 1
}

export function validateThermal(input: unknown, operational = false): string[] {
  if (!record(input) || input.schemaVersion !== 1 || !label(input.version)
    || (input.table !== '1A' && input.table !== '6A')
    || (input.release !== 'review' && input.release !== 'approved')
    || input.precision !== (input.table === '6A' ? 4 : 5)
    || !Array.isArray(input.pages) || !input.pages.length
    || !Array.isArray(input.cells) || !input.cells.length) return ['Invalid table structure']
  const errors: string[] = []
  const pages = new Map<string, Grid>()
  let expected = 0
  const gated = operational || input.release === 'approved'
  if (operational && input.release !== 'approved') errors.push('Release requires approval')
  for (const page of input.pages) {
    if (!grid(page, input.table === '6A')) return ['Invalid page']
    if (pages.has(page.id)) errors.push('Duplicate page ' + page.id)
    pages.set(page.id, page)
    expected += page.rowCount * page.columnCount
  }
  if (!Number.isSafeInteger(expected) || expected !== input.cells.length) errors.push('Incomplete grid')
  const positions = new Set<string>()
  const factors = new Map<string, string>()
  const decimal = new RegExp('^(0|[1-9][0-9]*)\\.[0-9]{' + input.precision + '}$')
  const positive = (v: unknown): v is string =>
    typeof v === 'string' && v === v.trim() && decimal.test(v) && /[1-9]/.test(v)
  for (const cell of input.cells) {
    if (!record(cell) || !label(cell.page) || !count(cell.row) || !count(cell.column))
      return ['Invalid cell']
    const page = pages.get(cell.page)
    const position = [cell.page, cell.row, cell.column].join('/')
    if (!page || cell.row > page.rowCount || cell.column > page.columnCount
      || cell.temperatureF !== page.temperatureStart + (cell.row - 1) * page.temperatureStep
      || cell.api !== (page.apiStart === null ? null : page.apiStart + (cell.column - 1) * page.apiStep!))
      errors.push('Invalid coordinates ' + position)
    if (positions.has(position)) errors.push('Duplicate position ' + position)
    positions.add(position)
    if ([cell.first, cell.second].some(v => v !== null && !positive(v))) errors.push('Invalid reading ' + position)
    if (cell.status === 'pending') {
      if (gated || cell.factor !== null) errors.push('Unresolved ' + position)
      continue
    }
    const confirmed = cell.status === 'humanVerified' && input.table === '6A'
      && cell.verificationSource === 'original-paper' && cell.verifiedBy === 'user'
    const matched = cell.status === 'matched' && cell.first === cell.factor && cell.second === cell.factor
    if (!positive(cell.factor) || !(confirmed || matched)) {
      errors.push('Invalid match ' + position)
      continue
    }
    const key = [cell.temperatureF, cell.api].join('/')
    if (factors.has(key) && factors.get(key) !== cell.factor)
      errors.push('Conflicting observations ' + key)
    factors.set(key, cell.factor)
  }
  return errors
}

export function lookupThermal(input: unknown, temperatureF: number, api: number | null): string | null {
  if (validateThermal(input, true).length || !record(input) || !Array.isArray(input.cells)) return null
  const cell = input.cells.find(c => c.temperatureF === temperatureF && c.api === api)
  return cell?.factor ?? null
}
