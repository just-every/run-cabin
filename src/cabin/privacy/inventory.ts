import { channelEvidenceInventory } from '../channel-agent/retention'
import { sha, type Context } from '../model'
import { inScope, scopedMessages, type ErasureScope } from './scope'
/** The review binds source bytes and original file hashes too: previews can be
 * added without touching a reservation's own revision. No raw source is copied
 * into a review or its completion receipt. */
export async function erasureInventory(c:Context,s:ErasureScope){
 const parents=new Set([...c.data.turnovers,...c.data.tasks,...c.data.propertyProfiles].filter(r=>inScope(s,r)).map(r=>r.id))
 for(const t of c.data.tasks)if(t.turnoverId&&parents.has(t.turnoverId))parents.add(t.id)
 const files=(await c.db.prepare('SELECT id,turnover_id,sha256 FROM cb_photos WHERE turnover_id IN (SELECT value FROM json_each(?)) OR uploaded_by=? OR uploaded_by=(SELECT id FROM oa_operators WHERE email=(SELECT email FROM cb_members WHERE id=?)) ORDER BY id').bind(JSON.stringify([...parents]),s.entity==='member'?s.id:'',s.entity==='member'?s.id:'').all<any>()).results
 const messages=scopedMessages(c,s).filter(m=>m.attachments?.length)
 if(messages.length) files.push(...(await c.db.prepare('SELECT id,message_id,sha256 FROM cb_message_attachments WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY id').bind(JSON.stringify(messages.map(m=>m.id))).all<{id:string;message_id:string;sha256:string}>()).results)
 const provider=(await c.db.prepare('SELECT * FROM cb_provider_moveins ORDER BY id').all<any>()).results
 const register=(await c.db.prepare('SELECT * FROM cb_import_reviews ORDER BY id').all<any>()).results
 const sourceHashes=await Promise.all([...provider.map(r=>({table:'cb_provider_moveins',row:r})),...register.map(r=>({table:'cb_import_reviews',row:r}))].filter(r=>s.values.some(v=>JSON.stringify(r.row).toLowerCase().includes(v.toLowerCase()))).map(async r=>({table:r.table,id:r.row.id,sha256:await sha(JSON.stringify(r.row))})))
 const guides=s.entity==='property'?(await c.db.prepare('SELECT id,sha256 FROM cb_guest_guide_files WHERE property_id=? ORDER BY id').bind(s.id).all<{id:string;sha256:string}>()).results:[]
 const guestAuth=[];for(const bookingId of s.bookings){for(const table of ['cb_guest_challenges','cb_guest_sessions','cb_guest_limits']){const count=await c.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE booking_id=?`).bind(bookingId).first<{n:number}>();guestAuth.push({table,bookingId,count:count?.n??0})}}
 const chargebacks=s.entity==='member'?[]:(await c.db.prepare("SELECT id,revision FROM cb_records WHERE kind='chargebackCases' AND json_extract(data,'$.bookingId') IN (SELECT value FROM json_each(?)) ORDER BY id").bind(JSON.stringify([...s.bookings])).all<{id:string;revision:string}>()).results
 const related=[...c.data.guestPortalLinks,...c.data.lockFailures,...c.data.turnovers,...c.data.tasks,...c.data.messages,...c.data.scheduled,...c.data.codes,...c.data.notices,...c.data.hostReviews,...c.data.hostReviewPolicies].filter(r=>inScope(s,r)).map(r=>({id:r.id,revision:r.revision}))
 if(s.entity==='property')related.push(...(await c.db.prepare("SELECT id,revision FROM cb_records WHERE kind='listingReviews' AND json_extract(data,'$.propertyId')=? ORDER BY id").bind(s.id).all<{id:string;revision:string}>()).results)
 return {guestAuth,guides,attachments:files,sources:[...sourceHashes,...await channelEvidenceInventory(c,s)],operationalRecords:[...related,...chargebacks],identityDigest:await sha(JSON.stringify(s.values))}
}
