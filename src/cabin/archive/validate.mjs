import { exportRow } from './transform.mjs'
const quote=name=>'"'+name.replaceAll('"','""')+'"'
async function digest(bytes) {
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('')
}

async function validateMessageAttachments(db, records, attachmentTable) {
 const hasAttachments = `SELECT 1 FROM ${records} m JOIN json_each(m.data,'$.attachments') part`
 const incoming = "m.kind='messages' AND json_extract(m.data,'$.direction')='in'"
 if (!attachmentTable) {
  if (await db.prepare(`${hasAttachments} WHERE ${incoming} LIMIT 1`).first()) {
   throw Error('Archive is missing inbox attachment bytes.')
  }
  return // Archives from before the inbox attachment migration have no file table.
 }
 const files = quote(attachmentTable)
 if (await db.prepare(`
  ${hasAttachments}
  LEFT JOIN ${files} f ON f.id=json_extract(part.value,'$.id') AND f.message_id=m.id
  WHERE ${incoming} AND f.id IS NULL LIMIT 1
 `).first()) throw Error('Archive is missing inbox attachment bytes.')
 if (await db.prepare(`
  SELECT 1 FROM ${files} f
  LEFT JOIN ${records} m ON m.id=f.message_id AND m.kind='messages'
   AND json_extract(m.data,'$.direction')='in' AND json_extract(m.data,'$.channel')='email'
  LEFT JOIN ${records} b ON b.id=json_extract(m.data,'$.bookingId') AND b.kind='bookings'
   AND json_extract(b.data,'$.guestErasedAt') IS NULL
  LEFT JOIN json_each(m.data,'$.attachments') part ON json_extract(part.value,'$.id')=f.id
  WHERE b.id IS NULL OR part.value IS NULL OR f.id='' OR typeof(f.bytes)<>'blob' OR length(f.bytes)=0 LIMIT 1
 `).first()) throw Error('Archive inbox attachment is missing a reservation, message metadata or file data.')
 let after = ''
 for (;;) {
  // Keep each read bounded even when the archive contains many large files.
  const file = await db.prepare(`SELECT id, bytes, sha256 FROM ${files} WHERE id>? ORDER BY id LIMIT 1`).bind(after).first()
  if (!file) break
  if (await digest(Uint8Array.from(file.bytes)) !== file.sha256) throw Error('Archive inbox attachment does not match its evidence.')
  after = file.id
 }
}

/** A restore given a later backup with --journal leaves out the rows it can tell were erased. Cabin clears most records in place and
 * withdraws whole files, so it cannot be told what to leave out and takes no backup from before an erasure. */
const beforeErasure = db => db.prepare(`SELECT 1 FROM rer_portability_state s JOIN rer_portability_jobs j ON j.id=s.import_job
 WHERE s.id=1 AND json_type(j.metadata,'$.leftOut') IS NOT NULL`).first()

/** Validate in bounded reads before publication, including installations with long history. */
export async function validateStaged({ db, tables, manifest }) {
 // Only the import passes a manifest; a hosted backup is checked without one.
 if (manifest && await beforeErasure(db)) return false
 if (!tables.cb_restore_review) throw Error('Archive needs a restore-review fence. Export again using the current Cabin.')
 const table=name=>{if(!tables[name])throw Error('Archive is missing '+name);return quote(tables[name])}
 async function* rows(name) {
  for(let offset=0;;offset+=500){const batch=(await db.prepare(`SELECT * FROM ${table(name)} LIMIT 500 OFFSET ?`).bind(offset).all()).results;if(!batch.length)return;yield* batch}
 }
 const review=await db.prepare(`SELECT restored,reviewed FROM ${table('cb_restore_review')} WHERE id=1`).first()
 if (!review || review.restored !== 1 || review.reviewed !== 0) throw Error('Restored outbound work must be paused.')
 for (const name of ['cb_qbo_mappings','cb_qbo_entries','cb_qbo_batches','cb_records','cb_direct_stays','cb_verifications','cb_provider_sharing','cb_direct_homes','cb_tax_deliveries','cb_provider_moveins']) {
  for await (const row of rows(name)) if (JSON.stringify(exportRow(name,row)) !== JSON.stringify(row)) throw Error('Archive contains active provider work or private capabilities: '+name)
 }
 for(const name of ['agent_door_approvals','agent_door_reviews'])if(tables[name]){
  for await(const row of rows(name))if(JSON.stringify(exportRow(name,row))!==JSON.stringify(row))throw Error('Archive contains active agent authority: '+name)
 }
 for await (const row of rows('cb_ledger_journals')) {
  const journal=JSON.parse(row.data)
  if (journal.lines.reduce((n,l)=>n+l.debitCents-l.creditCents,0)!==0) throw Error('Archive ledger is not balanced.')
 }
 if(await db.prepare(`SELECT 1 FROM ${table('cb_records')} r LEFT JOIN ${table('cb_properties')} p ON json_extract(r.data,'$.propertyId')=p.id WHERE json_type(r.data,'$.propertyId')='text' AND p.id IS NULL LIMIT 1`).first())throw Error('Archive operational record has no property.')
 if(await db.prepare(`SELECT 1 FROM ${table('cb_photos')} p LEFT JOIN ${table('cb_records')} r ON r.id=p.turnover_id WHERE r.id IS NULL LIMIT 1`).first())throw Error('Archive photo has no operational record.')
 await validateMessageAttachments(db, table('cb_records'), tables.cb_message_attachments)
 for await (const row of rows('cb_records')) if (row.kind==='rentalAgreements') {
  for (const document of JSON.parse(row.data).documents) {
   if (await digest(new TextEncoder().encode(document.text))!==document.sha256) throw Error('Archive rental document does not match its signed evidence.')
  }
 }
 return true
}
