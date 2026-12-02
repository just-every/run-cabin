#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'

async function main() {
  const { values } = parseArgs({ options: {
    origin: { type: 'string' }, session: { type: 'string' }, 'as-of': { type: 'string' },
    file: { type: 'string', multiple: true }, apply: { type: 'string' }, fingerprint: { type: 'string' },
  } })
  const { origin, session, apply, fingerprint, file = [], 'as-of': asOf } = values
  if (!origin || !session || (apply ? (!fingerprint || file.length || asOf) : (!asOf || !file.length || fingerprint))) {
    throw new Error('Use --origin URL --session COOKIE_FILE with --as-of YYYY-MM-DD --file CSV [--file CSV ...] or --apply JOB_ID --fingerprint HASH.')
  }
  const url = new URL(origin)
  if (url.origin !== origin || !['https:', 'http:'].includes(url.protocol) ||
      (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
    throw new Error('Use the installation’s HTTPS origin or a local HTTP origin.')
  }
  if (((await stat(session)).mode & 0o077) !== 0) throw new Error('The session file must be private (mode 0600).')
  const cookie = (await readFile(session, 'utf8')).trim()
  if (!cookie || /[\r\n]/.test(cookie)) throw new Error('The session file must contain one Cookie header value.')
  const name = apply ? 'import.provider.apply' : 'import.provider.preview'
  const input = apply ? { id: apply, fingerprint } : { provider: 'guesty', asOf,
    files: await Promise.all(file.map(async path => ({ name: basename(path), text: await readFile(path, 'utf8') }))),
  }
  const response = await fetch(new URL('/api/cabin/command', url), {
    method: 'POST', redirect: 'error', headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ name, input }), signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) throw new Error(`Cabin returned HTTP ${response.status}. Review the source files or open Move in with a current owner session.`)
  const { result: { id, fingerprint: exact, status, receipt, reconciliation, plan } } = await response.json()
  process.stdout.write(JSON.stringify({ id, fingerprint: exact, status, receipt, reconciliation, warnings: plan.warnings }, null, 2) + '\n')
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
