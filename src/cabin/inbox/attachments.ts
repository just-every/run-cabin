import { Buffer } from 'node:buffer'
import { manager, need, newId, query, sha, type Actor, type Context, type GuestMessage } from '../model'
import { permitsProperty } from '../permissions/policy'
import { authority } from '../storage'

const extensions: ReadonlyMap<string, string> = new Map([
 ['application/pdf', 'pdf'],
 ['image/jpeg', 'jpg'],
 ['image/png', 'png'],
 ['image/gif', 'gif'],
 ['image/webp', 'webp'],
 ['image/avif', 'avif'],
 ['image/heic', 'heic'],
 ['image/heif', 'heif'],
])
export interface MailAttachment { filename: string; contentType: string; content: Uint8Array }
export interface MessageAttachment { id: string; name: string; mimeType: string }

export async function storeMessageAttachments(c: Context, message: GuestMessage, parts: MailAttachment[]) {
 const files: MessageAttachment[] = []
 for (const { filename, contentType, content } of parts) {
  const extension = extensions.get(contentType)
  if (!extension || !content.length) continue
  const id = newId()
  const label = filename.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/g, '_')
   .trim().slice(0, 160).replace(/[\uD800-\uDFFF]/gu, '_') || 'attachment'
  const lower = label.toLowerCase()
  const name = lower.endsWith('.' + extension) || extension === 'jpg' && lower.endsWith('.jpeg') ? label : label + '.' + extension
  files.push({ id, name, mimeType: contentType })
  c.queries.push(query('INSERT INTO cb_message_attachments(id,message_id,sha256,bytes) VALUES(?,?,?,?)', id, message.id, await sha(content), content))
 }
 if (files.length) message.attachments = files
}

export async function downloadMessageAttachment(db: D1Database, actor: Actor, id: string) {
 manager(actor)
 const a = authority(actor)
 const file = await db.prepare(`
  SELECT json_extract(part.value,'$.name') AS name, json_extract(part.value,'$.mimeType') AS mimeType,
   hex(f.bytes) AS hexBytes
  FROM cb_message_attachments f
  JOIN cb_records m ON m.id=f.message_id AND m.kind='messages'
  JOIN cb_records b ON b.id=json_extract(m.data,'$.bookingId') AND b.kind='bookings'
  JOIN json_each(m.data,'$.attachments') part ON json_extract(part.value,'$.id')=f.id
  WHERE f.id=? AND json_extract(m.data,'$.direction')='in' AND json_extract(m.data,'$.channel')='email'
   AND json_type(m.data,'$.propertyId')='text'
   AND (json_extract(m.data,'$.propertyId') IN (SELECT value FROM json_each(?)) OR ?)
   AND json_extract(b.data,'$.guestErasedAt') IS NULL
   AND ${a.sql}
 `).bind(id, JSON.stringify(actor.scope?.propertyIds ?? []), Number(permitsProperty(actor, '*')), ...a.params)
  .first<{ name: string; mimeType: string; hexBytes: string }>()
 need(file, 'Attachment not found', 404)
 const extension = extensions.get(file.mimeType)
 need(extension, 'Attachment not found', 404)
 const filename = encodeURIComponent(file.name).replace(/['()*]/g, ch => '%' + ch.charCodeAt(0).toString(16))
 return {
  bytes: Uint8Array.from(Buffer.from(file.hexBytes, 'hex')).buffer,
  mimeType: file.mimeType,
  disposition: `attachment; filename="attachment.${extension}"; filename*=UTF-8''${filename}`,
 }
}
