import { Buffer } from 'node:buffer'
import { canonicalJson, sha256 } from '../../modules/import-kit/src/d1/index.ts'
import type { SourceBundle, SourceRecord, Diagnostic } from '../../modules/import-kit/src/types.ts'
import { ImportError } from './errors'
import { propertyExportColumns, propertyReferenceColumn } from '../properties/register'

export const namespace = 'cabin.properties.csv.v1'
const columns = ['external_id', 'name', 'owner_name', 'owner_email', 'commission_bps']

/** RFC 4180 quoting, including quoted line breaks. Row numbers are physical start lines. */
function parse(text: string): { cells: string[]; line: number }[] {
  const rows: { cells: string[]; line: number }[] = []
  let cells: string[] = [], cell = '', state: 'plain' | 'quoted' | 'closed' = 'plain', line = 1, start = 1
  const push = () => { cells.push(cell); rows.push({ cells, line: start }); cells = []; cell = ''; state = 'plain' }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (state === 'quoted') {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else state = 'closed' }
      else { cell += ch; if (ch === '\n') line++ }
      continue
    }
    if (ch === '"') {
      if (state !== 'plain' || cell) throw new ImportError('invalid_csv', 422, `Unexpected quote at line ${line}`)
      state = 'quoted'; continue
    }
    if (ch === ',') { cells.push(cell); cell = ''; state = 'plain'; continue }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      push(); line++; start = line; continue
    }
    if (state === 'closed') throw new ImportError('invalid_csv', 422, `Unexpected text after a quote at line ${line}`)
    cell += ch
  }
  if (state === 'quoted') throw new ImportError('invalid_csv', 422, 'Unclosed CSV quote')
  if (cell || cells.length || state === 'closed') push()
  return rows
}

export function propertySource(value: unknown): SourceBundle {
  if (typeof value !== 'string' || !value.trim()) throw new ImportError('invalid_csv')
  const csv = value, bytes = Buffer.from(csv, 'utf8')
  if (bytes.length > 100_000) throw new ImportError('csv_too_large', 413, 'Property CSV is limited to 100,000 UTF-8 bytes')
  if (csv.includes('\0')) throw new ImportError('invalid_csv', 422)
  const rows = parse(csv.replace(/^\uFEFF/, ''))
  const headers = rows[0]?.cells
  const matches = (expected: string[]) => headers?.length === expected.length && expected.every((column, i) => column === headers[i])
  const hasReference = matches([...propertyExportColumns, propertyReferenceColumn])
  const cabinExport = hasReference || matches(propertyExportColumns)
  if (!cabinExport && !matches(columns)) {
    throw new ImportError('invalid_csv_headers', 422, `Use a Cabin property CSV download or these exact headers: ${columns.join(',')}`)
  }
  const body = rows.slice(1)
  if (!body.length || body.length > 100) throw new ImportError('invalid_property_count', 422, 'Import between 1 and 100 property rows')
  const ids = new Set<string>()
  const artifactHash = sha256(bytes)
  const records: SourceRecord[] = [], diagnostics: Diagnostic[] = []
  const refuse = (line: number, code: string, message: string) => diagnostics.push({ severity: 'error', code, message, kind: 'property', location: { artifact: 'properties.csv', row: line } })
  const width = hasReference ? 6 : 5
  for (const { cells, line } of body) {
    if (cells.length !== width) { refuse(line, 'invalid_csv_row', `Line ${line} must have ${width} cells`); continue }
    const [id, name, owner_name, rawEmail, rawCommission, reference] = cells.map(v => (cabinExport && v.startsWith("'") ? v.slice(1) : v).trim())
    const owner_email = rawEmail.toLowerCase()
    const validCommission = (cabinExport ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/).test(rawCommission)
    const commission_bps = cabinExport ? Math.round(Number(rawCommission) * 100) : Number(rawCommission)
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id) || !name || name.length > 160 || !owner_name || owner_name.length > 160 || owner_email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner_email) || !validCommission || !Number.isInteger(commission_bps) || commission_bps < 0 || commission_bps > 10000) {
      refuse(line, 'invalid_property_row', `Invalid property fields at line ${line}`); continue
    }
    if (reference && reference.length > 80) { refuse(line, 'invalid_property_reference', `Register reference at line ${line} exceeds 80 characters`); continue }
    if (ids.has(id)) { refuse(line, 'duplicate_property', `Duplicate property ID at line ${line}; the later row is excluded`); continue }
    ids.add(id)
    const payload = { id, name, owner_name, owner_email, commission_bps, ...(reference ? { register_reference: reference } : {}) }
    records.push({ namespace, kind: 'property', sourceId: id, payload, payloadHash: sha256(canonicalJson(payload)), artifactHash, location: { artifact: 'properties.csv', row: line } })
  }
  return { records, diagnostics, artifacts: [{ name: 'properties.csv', sha256: artifactHash, size: bytes.length, original: { status: 'available', base64: bytes.toString('base64') } }] }
}
