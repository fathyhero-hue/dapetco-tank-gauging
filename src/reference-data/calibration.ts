interface Page {
  page: number
  file: string
  sha256: string
  startCm: number
  blocks: number[]
  mmCount: number
}

interface Row {
  page: number
  kind: 'cm' | 'mm'
  block: number
  row: number
  level: number
  volume: string | null
  first: string | null
  second: string | null
  status: 'matched' | 'unresolved'
}

export interface Calibration {
  schemaVersion: 1
  tankId: string
  revision: string
  release: 'review' | 'approved'
  pages: Page[]
  rows: Row[]
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const integer = (value: unknown, min = 0): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min
const label = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const decimal = (value: unknown): value is string =>
  typeof value === 'string' && /^(0|[1-9]\d*)(\.\d+)?$/.test(value) && value.trim() === value
const reading = (value: unknown): boolean => value === null || decimal(value)

function pageShape(value: unknown): value is Page {
  return object(value) && integer(value.page, 1) && integer(value.startCm)
    && label(value.file) && typeof value.sha256 === 'string' && /^[\da-f]{64}$/i.test(value.sha256)
    && integer(value.mmCount) && value.mmCount <= 9
    && Array.isArray(value.blocks) && value.blocks.length > 0
    && value.blocks.every(count => integer(count, 1))
}

function rowShape(value: unknown): value is Row {
  return object(value) && integer(value.page, 1) && integer(value.row, 1)
    && integer(value.block, 1) && integer(value.level)
    && (value.kind === 'cm' || value.kind === 'mm')
    && (value.status === 'matched' || value.status === 'unresolved')
    && reading(value.volume) && reading(value.first) && reading(value.second)
}

// Compare decimal strings exactly, including values beyond binary floating-point precision.
function increasing(before: string, after: string) {
  const [a, af = ''] = before.split('.')
  const [b, bf = ''] = after.split('.')
  if (a.length !== b.length) return a.length < b.length
  if (a !== b) return a < b
  const width = Math.max(af.length, bf.length)
  return af.padEnd(width, '0') < bf.padEnd(width, '0')
}

export function validateCalibration(input: unknown, operational = false): string[] {
  if (!object(input) || input.schemaVersion !== 1 || !label(input.tankId) || !label(input.revision)
    || !['approved', 'review'].includes(String(input.release)) || typeof input.release !== 'string'
    || !Array.isArray(input.pages) || !input.pages.length || !input.pages.every(pageShape)
    || !Array.isArray(input.rows) || !input.rows.length || !input.rows.every(rowShape)) {
    return ['Invalid calibration structure']
  }
  const errors: string[] = []
  if (operational && input.release !== 'approved') errors.push('Release requires approval')
  const pages = new Map<number, Page>()
  const hashes = new Set<string>()
  let nextLevel: number | undefined
  let expected = 0
  for (const page of [...input.pages].sort((a, b) => a.page - b.page)) {
    if (pages.has(page.page) || hashes.has(page.sha256.toLowerCase())) errors.push('Duplicate page')
    if (nextLevel !== undefined && nextLevel !== page.startCm) errors.push('Page gap or overlap')
    if (pages.size && !pages.has(page.page - 1)) errors.push('Missing page')
    pages.set(page.page, page)
    hashes.add(page.sha256.toLowerCase())
    const count = page.blocks.reduce((sum, size) => sum + size, 0)
    nextLevel = page.startCm + count
    expected += count + page.mmCount
    if (!integer(nextLevel) || !integer(expected)) errors.push('Invalid layout size')
  }
  if (input.rows.length !== expected) errors.push('Incomplete row coverage')
  const positions = new Set<string>()
  const levels = new Set<string>()
  const groups = new Map<string, Row[]>()
  for (const row of input.rows) {
    const page = pages.get(row.page)
    const position = [row.page, row.kind, row.block, row.row].join('/')
    if (!page) { errors.push('Unknown page at ' + position); continue }
    const group = row.kind === 'cm' ? 'cm' : 'mm/' + row.page
    const key = group + '/' + row.level
    if (positions.has(position) || levels.has(key)) errors.push('Duplicate row at ' + position)
    positions.add(position)
    levels.add(key)
    if (row.kind === 'cm') {
      const size = page.blocks[row.block - 1]
      const preceding = page.blocks.slice(0, row.block - 1).reduce((sum, n) => sum + n, 0)
      if (!size || row.row > size || row.level !== page.startCm + preceding + row.row - 1)
        errors.push('Invalid centimetre position at ' + position)
    } else if (row.row > 3 || row.level > page.mmCount || row.level !== (row.block - 1) * 3 + row.row) {
      errors.push('Invalid millimetre position at ' + position)
    }
    if (row.status === 'unresolved') {
      if (operational || input.release === 'approved' || row.volume !== null) errors.push('Unresolved at ' + position)
      continue
    }
    if (row.volume === null || row.volume !== row.first || row.volume !== row.second) {
      errors.push('Readings disagree at ' + position)
      continue
    }
    if (row.kind === 'mm' && !increasing('0', row.volume)) errors.push('Invalid zero offset at ' + position)
    const values = groups.get(group) ?? []
    values.push(row)
    groups.set(group, values)
  }
  for (const [group, values] of groups) {
    values.sort((a, b) => a.level - b.level)
    for (let i = 1; i < values.length; i++) {
      if (!increasing(values[i - 1].volume!, values[i].volume!))
        errors.push('Volume does not increase at ' + group + '/' + values[i].level)
    }
  }
  return errors
}
