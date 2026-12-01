import { cents, sumCents } from '../finance/csv'
import { distributionJournals } from '../ledger/store'
import { need, newId, query, sha, text, type Actor, type Data } from '../model'
import { requireAction } from '../permissions/policy'
import { csvCell } from '../statements'
import { assertLive, mutate } from '../storage'
import { date } from './calculate'

export const workpaperPage = '/app/workpapers'
export const classifications = {
 rents:'1099-MISC · Rents',
 compensation:'1099-NEC · Nonemployee compensation',
 other:'1099-MISC · Other income',
 excluded:'Excluded',
} as const
type Classification = keyof typeof classifications
type Source = {
 id:string; kind:'owner'|'contractor'; date:string; legalEntity:string; payeeReference:string;
 reference:string; amountCents:number;
} & ({kind:'owner'; propertyId:string; bookingId:string; sourceRevision:string; reversalOf?:string} |
 {kind:'contractor'; payeeName:string; verifiedBy:string; verifiedAt:string})
type Review = {revision:string; classification:Classification; payeeName:string; reason:string; by:string; at:string}
export type WorkpaperRow = {source:Source; review?:Review}
type Frozen = {id:string; year:string; digest:string; frozenAt:string}

/** The workpaper spans the installation, including distributions for historical properties. */
export function canReadWorkpapers(actor:Actor) {
 return !actor.isAgent && (actor.role==='owner' || actor.role==='manager' && !!actor.scope &&
  ['manager','accountant'].includes(actor.scope.pmsRole) && actor.scope.propertyIds.includes('*') &&
  actor.scope.actions.includes('tax.workpaper.read'))
}
export function requireWorkpapers(actor:Actor) {
 need(canReadWorkpapers(actor),'Company-wide tax workpaper access required',403)
}
export function workpaperYear(value:unknown,now:string) {
 const year=String(value??'')
 need(/^[12]\d{3}$/.test(year)&&year<=now.slice(0,4),'Enter a valid tax year through the current year')
 return year
}

async function rowsForYear(db:D1Database,year:string):Promise<WorkpaperRow[]> {
 const [journals,payments,reviews]=await Promise.all([
  distributionJournals(db,year),
  db.prepare('SELECT data FROM cb_1099_payments WHERE paid_on BETWEEN ? AND ?')
   .bind(year+'-01-01',year+'-12-31').all<{data:string}>(),
  db.prepare('SELECT source_id,data FROM cb_1099_reviews WHERE tax_year=?')
   .bind(year).all<{source_id:string;data:string}>(),
 ])
 const sources:Source[]=journals.map(({journal:j,reference})=>({
  id:j.id,kind:'owner',date:j.effectiveDate,legalEntity:j.legalEntity,payeeReference:j.ownerKey,
  reference,amountCents:sumCents(j.lines.filter(l=>l.account==='cash').map(l=>l.creditCents-l.debitCents)),
  propertyId:j.propertyId,bookingId:j.bookingId,sourceRevision:j.sourceRevision,reversalOf:j.reversalOf,
 }))
 sources.push(...payments.results.map(row=>JSON.parse(row.data) as Source))
 const bySource=new Map<string,Review>(reviews.results.map(row=>[row.source_id,JSON.parse(row.data)]))
 return sources.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))
  .map(source=>({source,review:bySource.get(source.id)}))
}

export async function readWorkpapers(db:D1Database,actor:Actor,requestedYear:string|null,data:Pick<Data,'bookings'|'properties'>) {
 requireWorkpapers(actor)
 await assertLive(db,actor)
 const now=new Date().toISOString(), thisYear=now.slice(0,4)
 const year=workpaperYear(requestedYear??String(Number(thisYear)-1),now)
 const rows=await rowsForYear(db,year)
 const {results:exports}=await db.prepare(
  'SELECT id,tax_year AS year,digest,frozen_at AS frozenAt FROM cb_1099_exports WHERE tax_year=? ORDER BY frozen_at DESC,rowid DESC'
 ).bind(year).all<Frozen>()
 const digest=await sha(JSON.stringify(rows))
 const bookings=new Map(data.bookings.map(b=>[b.id,b.managementTerms]))
 const properties=new Map(data.properties.map(p=>[p.id,p]))
 const ownerNames=new Map<string,string>()
 await Promise.all(rows.map(async ({source})=>{
  if(source.kind!=='owner')return
  const owner=bookings.get(source.bookingId)??properties.get(source.propertyId)
  if(owner?.ownerName&&owner.ownerEmail&&await sha(owner.ownerEmail.trim().toLowerCase())===source.payeeReference)
   ownerNames.set(source.id,owner.ownerName)
 }))
 await assertLive(db,actor)
 return {year,thisYear,rows,exports,digest,ownerNames,reversalConflicts:reversalConflicts(rows)}
}

export function reportableCents({source,review}:WorkpaperRow) {
 return review&&review.classification!=='excluded'?source.amountCents:0
}

function reversalConflicts(rows:WorkpaperRow[]) {
 const reviews=new Map(rows.map(row=>[row.source.id,row.review]))
 return new Set(rows.flatMap(({source,review})=>{
  if(source.kind!=='owner'||!source.reversalOf||!review)return []
  const original=reviews.get(source.reversalOf)
  if(!original)return []
  return original.classification!==review.classification||original.payeeName!==review.payeeName
   ?[source.id,source.reversalOf]:[]
 }))
}
function accountantCsv(year:string,rows:(WorkpaperRow&{review:Review})[]) {
 const header=['Tax year','Paying legal entity','Payee type','Payee reference','Payee name','Effective date',
  'Evidence reference','Source ID','Ledger source revision','Reverses journal','Classification','Exclusion reason',
  'Evidence USD cents','Reportable USD cents','Reviewed by','Reviewed at','Payment verified by','Payment verified at']
 const records=rows.map(row=>{
  const {source:s,review:r}=row
  return [year,s.legalEntity,s.kind,s.payeeReference,r.payeeName,s.date,s.reference,s.id,
   s.kind==='owner'?s.sourceRevision:'',s.kind==='owner'?s.reversalOf:'',
   classifications[r.classification],r.reason,s.amountCents,reportableCents(row),r.by,r.at,
   s.kind==='contractor'?s.verifiedBy:'',s.kind==='contractor'?s.verifiedAt:'']
 })
 return [header,...records].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n'
}

export async function workpaperCommand(db:D1Database,actor:Actor,name:string,input:Record<string,unknown>) {
 requireWorkpapers(actor)
 requireAction(actor,name)
 return mutate(db,actor,name,async c=>{
  if(name==='tax.workpaper.payment'){
   need(input.confirm==='yes','Confirm you checked proof that the contractor was paid')
   const paidOn=date(input.paidOn,'payment date'),year=workpaperYear(paidOn.slice(0,4),c.now)
   need(paidOn<=c.now.slice(0,10),'Payment date must be today or earlier')
   const legalEntity=text(input.legalEntity,'paying legal entity')
   const reference=text(input.reference,'bank or processor payment reference')
   const evidenceKey=await sha(JSON.stringify([legalEntity.toLowerCase(),reference.toLowerCase()]))
   const payment={
    kind:'contractor' as const,date:paidOn,legalEntity,reference,
    payeeReference:text(input.payeeReference,'accounting vendor reference'),
    payeeName:text(input.payeeName,'contractor payee name'),
    amountCents:cents(text(input.amount,'paid USD amount',40),'Paid amount'),
   }
   need(payment.amountCents>0,'Paid amount must be greater than zero')
   const previous=await db.prepare('SELECT data FROM cb_1099_payments WHERE evidence_key=?').bind(evidenceKey).first<{data:string}>()
   if(previous){
    const {id,verifiedBy,verifiedAt,...recorded}=JSON.parse(previous.data)
    need(JSON.stringify(recorded)===JSON.stringify(payment),'This payment reference already has different recorded details',409)
    return {id,year}
   }
   const id=newId(),source={...payment,id,verifiedBy:actor.id,verifiedAt:c.now}
   c.queries.push(query('INSERT INTO cb_1099_payments(id,paid_on,evidence_key,data) VALUES(?,?,?,?)',id,paidOn,evidenceKey,JSON.stringify(source)))
   c.entityId=id
   return {id,year}
  }

  const year=workpaperYear(input.year,c.now),rows=await rowsForYear(db,year)
  if(name==='tax.workpaper.review'){
   const row=rows.find(r=>r.source.id===input.sourceId)
   need(row,'Payment source not found for this tax year',404)
   need((row.review?.revision??'')===(input.revision??''),'Review changed. Reload it before saving',409)
   const classification=text(input.classification,'classification') as Classification
   need(Object.hasOwn(classifications,classification),'Choose a classification or exclusion')
   need(classification!=='rents'||row.source.kind==='owner','Choose an applicable contractor classification')
   need(classification!=='compensation'||row.source.kind==='contractor','Choose an applicable owner classification')
   const review:Review={
    revision:newId(),classification,by:actor.id,at:c.now,
    payeeName:row.source.kind==='contractor'?row.source.payeeName:text(input.payeeName,'owner payee name'),
    reason:classification==='excluded'?text(input.reason,'reason for exclusion',500):'',
   }
   c.queries.push(query('INSERT INTO cb_1099_reviews(source_id,tax_year,data) VALUES(?,?,?) ON CONFLICT(source_id) DO UPDATE SET data=excluded.data',row.source.id,year,JSON.stringify(review)))
   c.entityId=row.source.id
   return {id:row.source.id,year,revision:review.revision}
  }
  need(name==='tax.workpaper.freeze','Unknown tax workpaper command',404)
  need(year<c.now.slice(0,4),'Freeze the workpaper after the calendar year ends',409)
  need(input.confirm==='yes','Confirm the reviewed payments and exclusions')
  const digest=text(input.digest,'review digest',64)
  const previous=await db.prepare('SELECT id FROM cb_1099_exports WHERE tax_year=? AND digest=?').bind(year,digest).first<{id:string}>()
  if(previous)return {id:previous.id,year}
  need(!reversalConflicts(rows).size,'Use the same payee name and classification for each payment and its same-year reversal',409)
  need(digest===await sha(JSON.stringify(rows)),'Payment evidence or reviews changed. Reload before freezing the CSV',409)
  need(rows.length&&rows.every((row):row is WorkpaperRow&{review:Review}=>!!row.review),'Review every payment or reversal before freezing the CSV',409)
  const id=newId()
  c.queries.push(query('INSERT INTO cb_1099_exports(id,tax_year,digest,frozen_at,frozen_by,csv) VALUES(?,?,?,?,?,?)',id,year,digest,c.now,actor.id,accountantCsv(year,rows)))
  c.entityId=id
  return {id,year}
 })
}

export async function downloadWorkpaper(db:D1Database,actor:Actor,id:string) {
 requireWorkpapers(actor)
 await assertLive(db,actor)
 const file=await db.prepare('SELECT tax_year AS year,csv FROM cb_1099_exports WHERE id=?').bind(id).first<{year:string;csv:string}>()
 need(file,'Frozen accountant CSV not found',404)
 await assertLive(db,actor)
 return file
}
