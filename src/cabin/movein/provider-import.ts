import { type Actor, type Context, owner, need, text, newId, sha, query, guard } from '../model'
import { assertLive, authority, mutate } from '../storage'
import { canonicalJson } from '../../modules/import-kit/src/d1/index.ts'
import { providerPlan } from './provider-plan'
import { installRecords, removeRecords, type Inventory } from './provider-records'
import { comparison, plannedTotals, importedTotals, providerReceipt } from './reconcile'
import { listingId, normalizeProvider, type Normalized, type Upload } from './providers'
import { event } from '../audit/write'
interface Saved {id:string;actor_id:string;provider:string;fingerprint:string;plan:string;status:string;created_at:string;imported_at:string|null;signed_off_at:string|null;explanations:string|null;inventory:string|null}
async function saved(db:D1Database,actor:Actor,id:string){
 const row=await db.prepare('SELECT * FROM cb_provider_moveins WHERE id=? AND actor_id=?').bind(id,actor.id).first<Saved>()
 need(row,'Provider move-in not found',404);return row
}
async function details(db:D1Database,row:Saved){
 const plan=JSON.parse(row.plan) as Normalized
 const reconciliation=comparison(plan.sourceTotals,row.status==='review'||row.status==='undone'?plannedTotals(plan):await importedTotals(db,row.id,plan))
 const receipt=plan.sourceCounts?await providerReceipt(db,row.id,row.status,plan,row.inventory?JSON.parse(row.inventory) as Inventory:null):null
 return {id:row.id,provider:row.provider,status:row.status,fingerprint:row.fingerprint,plan,reconciliation,...(receipt&&{receipt}),createdAt:row.created_at,importedAt:row.imported_at,signedOffAt:row.signed_off_at,explanations:row.explanations?JSON.parse(row.explanations):null}
}
export async function providerJobs(db:D1Database,actor:Actor){
 if(actor.role!=='owner')return []
 const rows=(await db.prepare('SELECT * FROM cb_provider_moveins WHERE actor_id=? ORDER BY rowid DESC LIMIT 30').bind(actor.id).all<Saved>()).results
 return Promise.all(rows.map(row=>details(db,row)))
}
/** Owner session and cb_meta fences cover preview, approval, sign-off and reversal alike. */
export async function providerCommand(db:D1Database,actor:Actor,name:string,input:Record<string,unknown>){
 owner(actor);await assertLive(db,actor)
 if(name==='import.provider.preview'){
  let normalized:Normalized
  try { normalized=normalizeProvider(input.provider,input.files,input.asOf) }
  catch(error) { need(false,(error as Error).message,422) }
  const files=(input.files as Upload[]).map(({name,text})=>({name,text})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
  const sourceKey=await sha(canonicalJson({provider:normalized.provider,asOf:normalized.asOf,files}))
  const matching="actor_id=? AND json_extract(plan,'$.sourceKey')=? AND COALESCE(json_extract(plan,'$.restorePaused'),0)=0 AND status!='undone'"
  const find=()=>db.prepare('SELECT * FROM cb_provider_moveins WHERE '+matching+' ORDER BY rowid DESC LIMIT 1').bind(actor.id,sourceKey).first<Saved>()
  const prior=await find()
  if(prior&&prior.status!=='review'){await assertLive(db,actor);return details(db,prior)}
  // A pending preview depends on current ownership, erasures and team grants.
  // Recompute before reuse and invalidate the old approval when its plan changes.
  const version=await db.prepare('SELECT version FROM cb_meta WHERE id=1').first<number>('version')
  const plan=await providerPlan(db,{...normalized,sourceKey,...(normalized.provider==='guesty'?{reviewVersion:2}:{})},actor.email)
  const id=prior?.id??newId(), fingerprint=await sha(canonicalJson(plan)), at=new Date().toISOString()
  const a=authority(actor), log=event(actor,name,at,{kind:'import',id,revision:fingerprint,result:'review'})
  const unchanged=`(${a.sql}) AND (SELECT version FROM cb_meta WHERE id=1)=?`
  const write=prior
   ?db.prepare(`UPDATE cb_provider_moveins SET plan=?,fingerprint=? WHERE id=? AND actor_id=? AND status='review'
      AND fingerprint=? AND fingerprint!=? AND ${unchanged}`)
     .bind(JSON.stringify(plan),fingerprint,id,actor.id,prior.fingerprint,fingerprint,...a.params,version)
   :db.prepare(`INSERT INTO cb_provider_moveins(id,actor_id,provider,fingerprint,plan,status,created_at)
      SELECT ?,?,?,?,?,?,? WHERE ${unchanged} AND NOT EXISTS(SELECT 1 FROM cb_provider_moveins WHERE ${matching})`)
     .bind(id,actor.id,plan.provider,fingerprint,JSON.stringify(plan),'review',at,...a.params,version,actor.id,sourceKey)
  await db.batch([
   write,
   db.prepare('UPDATE cb_meta SET version=version+1 WHERE id=1 AND changes()=1'),
   db.prepare(log.sql.replace(/VALUES\((.*)\)$/, 'SELECT $1 WHERE changes()=1')).bind(...log.params),
  ])
  const current=await find()
  await assertLive(db,actor)
  need(current&&(current.status!=='review'||current.fingerprint===fingerprint),'Records changed while preparing the move-in. Preview again.',409)
  return details(db,current)
 }
 const id=text(input.id,'move-in ID'),row=await saved(db,actor,id),plan=JSON.parse(row.plan) as Normalized
 need(!(plan as Normalized & {restorePaused?:boolean}).restorePaused,'This restored move-in is historical. Preview the source files again with fresh calendar links before applying or changing it.',409)
 need(await sha(canonicalJson(plan))===row.fingerprint,'The saved preview changed. Preview the exports again.',409)
 if(name==='import.provider.apply'){
  need(input.fingerprint===row.fingerprint,'Approve the exact preview fingerprint',409)
  if(plan.sourceKey&&(row.status==='imported'||row.status==='signed-off'))return details(db,row)
  need(row.status==='review','This move-in has already been imported or undone',409)
  need(plan.provider!=='guesty'||plan.reviewVersion===2,'Preview the Guesty files again to review current access and opening balances.',409)
  need(plan.homes.length>0||!!plan.members?.length,'Correct the refused listing rows and preview again before importing',409)
  await mutate(db,actor,name,async c=>{
   fence(c,row);c.entityId=id
   for(const home of plan.homes){
    // Erasure can happen between preview and approval; check it in the same write batch.
    c.queries.push(guard("NOT EXISTS(SELECT 1 FROM cb_erasure_fences WHERE entity='property' AND id_hash IN (?,?))",await sha(listingId(plan.provider,home.externalId)),await sha(home.ownerEmail)))
   }
   const inventory=await installRecords(c,id,plan)
   c.queries.push(query("UPDATE cb_provider_moveins SET status='imported',imported_at=?,inventory=? WHERE id=?",c.now,JSON.stringify(inventory),id),query('INSERT INTO cb_approvals(id,kind,record_id,revision,actor_id,at) VALUES(?,?,?,?,?,?)',newId(),'provider-import',id,row.fingerprint,actor.id,c.now))
  })
 }else if(name==='import.provider.signoff'){
  need(input.fingerprint===row.fingerprint,'Sign off the exact imported preview',409)
  if(plan.sourceKey&&row.status==='signed-off')return details(db,row)
  need(row.status==='imported','Import this preview before signing off',409)
  need(input.confirm==='yes','Confirm you reviewed the cutover totals')
  await mutate(db,actor,name,async c=>{
   fence(c,row);c.entityId=id
   const reconciled=comparison(plan.sourceTotals,await importedTotals(db,id,plan)),explanations:Record<string,string>={}
   for(const difference of reconciled.differences)explanations[difference.metric]=text(input[`${difference.metric}Explanation`],`an explanation for ${difference.metric}`,2000)
   if(plan.sourceCounts){
    const receipt=await providerReceipt(db,id,row.status,plan,row.inventory?JSON.parse(row.inventory):null)
    if(receipt.differences.length)explanations.recordCounts=text(input.recordCountsExplanation,'an explanation for saved row differences',4000)
    if(receipt.omissions.length&&typeof input.omissionsExplanation==='string'&&input.omissionsExplanation.trim())explanations.omissions=text(input.omissionsExplanation,'an explanation covering the excluded fields',4000)
   }
   if(plan.refusals.length)explanations.refusals=text(input.refusalsExplanation,'an explanation covering every refused row',4000)
   c.queries.push(query("UPDATE cb_provider_moveins SET status='signed-off',signed_off_at=?,explanations=? WHERE id=?",c.now,JSON.stringify(explanations),id),query('INSERT INTO cb_approvals(id,kind,record_id,revision,actor_id,at) VALUES(?,?,?,?,?,?)',newId(),'provider-cutover',id,row.fingerprint,actor.id,c.now))
  })
 }else if(name==='import.provider.undo'){
  need(row.status==='imported'||row.status==='signed-off','Only an imported move-in can be undone',409)
  await mutate(db,actor,name,async c=>{fence(c,row);c.entityId=id;await removeRecords(c,id,JSON.parse(row.inventory!) as Inventory);c.queries.push(query("UPDATE cb_provider_moveins SET status='undone' WHERE id=?",id))})
 }else need(false,'Unknown provider move-in command',404)
 return details(db,await saved(db,actor,id))
}
function fence(c:Context,row:Saved){c.queries.push(guard('EXISTS(SELECT 1 FROM cb_provider_moveins WHERE id=? AND actor_id=? AND status=? AND fingerprint=? AND plan=?)',row.id,c.actor.id,row.status,row.fingerprint,row.plan))}
