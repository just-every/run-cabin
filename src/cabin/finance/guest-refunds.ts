import type { Context,Statement,StatementLine,Booking } from '../model'
import type { Payout } from './types'
import type { StatementDetails } from './statement-notes'
import { stays } from '../direct/store'
import { offers } from '../promotions/store'
import { remaining,unsettled } from '../direct/refund-calculation'
import { allocationTerms } from '../properties/terms'
import { statementMonth } from './presentation'

/** Money returned, or asked to be returned, to a guest who paid Cabin by card. */
interface GuestRefund { id:string; paymentId:string; reference:string; booking:Booking; amountCents:number; damage:boolean; confirmed:boolean; at:string }
const dollars=(cents:number)=>`USD ${(cents/100).toFixed(2)}`
const stayDates=(b:Booking)=>`stay ${b.start.slice(0,10)} to ${b.end.slice(0,10)}`
const total=(rows:{amountCents:number}[])=>rows.reduce((n,r)=>n+r.amountCents,0)

async function guestRefunds(c:Context,scope:(b:Booking)=>boolean):Promise<GuestRefund[]>{
 const rows:GuestRefund[]=[],awaiting=['requested','pending','uncertain']
 const booking=(id:string)=>c.data.bookings.find(b=>b.id===id&&scope(b))
 for(const s of await stays(c.db)){
  const b=booking(s.bookingId);if(!b||s.demoPayment)continue
  for(const r of s.refunds??[])if(r.status==='succeeded'||awaiting.includes(r.status))rows.push({id:r.id,paymentId:r.paymentId,reference:r.providerId??r.id,booking:b,amountCents:r.amounts.totalCents,damage:r.kind==='deposit',confirmed:r.status==='succeeded',at:r.completedAt??r.requestedAt??r.createdAt})
 }
 for(const o of await offers(c)){
  const b=booking(o.bookingId),r=o.refund;if(!b||!r?.amountCents||!o.paymentId)continue
  if(r.status==='succeeded'||awaiting.includes(r.status))rows.push({id:o.id,paymentId:o.paymentId,reference:r.providerId??o.id,booking:b,amountCents:r.amountCents,damage:false,confirmed:r.status==='succeeded',at:r.completedAt??r.requestedAt??o.createdAt})
 }
 return rows.sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id))
}
const owns=(c:Context,propertyId:string,email:string)=>(b:Booking)=>b.propertyId===propertyId&&allocationTerms(c.data,b).ownerEmail.toLowerCase()===email.toLowerCase()

/** What is still open on money the owner has been, or is being, credited for. */
async function openQuestions(c:Context,refunds:GuestRefund[],scope:(b:Booking)=>boolean,credited:(paymentId:string,bookingId:string)=>boolean){
 const rows:NonNullable<StatementDetails['uncertain']>=refunds.filter(r=>!r.confirmed&&credited(r.paymentId,r.booking.id)).map(r=>({
  description:`Not certain yet: a refund of ${dollars(r.amountCents)} was requested on ${r.at.slice(0,10)} (${stayDates(r.booking)}) and the card processor has not confirmed it. It is not in these totals. Once confirmed it is deducted from a later statement.`,amountCents:r.amountCents,bookingId:r.booking.id}))
 for(const s of await stays(c.db)){
  const b=c.data.bookings.find(b=>b.id===s.bookingId&&scope(b))
  if(!b||b.status==='confirmed'||s.demoPayment||!s.paymentId||unsettled(s)||!credited(s.paymentId,b.id))continue
  const l=b.lifecycle,known=l?.outcome&&l.policy.known!==false&&l.settledChargeCents!==undefined
  const amountCents=remaining(s).totalCents-(known?l.settledChargeCents!:0)
  if(amountCents>0)rows.push({description:known
   ?`Not certain yet: this cancelled rental (${stayDates(b)}) leaves ${dollars(amountCents)} to return to the guest under its saved terms and no refund has been made. It is not in these totals.`
   :`Not certain yet: this rental (${stayDates(b)}) was cancelled and up to ${dollars(amountCents)} may go back to the guest. No refund has been made. It is not in these totals.`,amountCents,bookingId:b.id})
 }
 return rows
}

/** Refunds a payout statement must still settle with the owner.
 * Per card payment: confirmed refunds, less what approved statements already counted (as a payout
 * line, a deduction, or a ledger close), less what this statement's own payout lines carry. */
export async function statementRefunds(c:Context,propertyId:string,email:string,payouts:Payout[]){
 const scope=owns(c,propertyId,email),rows=await guestRefunds(c,scope),confirmed=rows.filter(r=>r.confirmed)
 const approved=c.data.statements.filter(s=>s.status==='approved'&&s.propertyId===propertyId)
 const here=new Set(payouts.map(p=>p.id)),lines:StatementLine[]=[]
 const credited=(paymentId:string)=>c.data.payouts.some(p=>p.paymentId===paymentId&&p.grossCents>0&&(p.statementId||here.has(p.id)))
 const uncertain=await openQuestions(c,rows,scope,credited)
 for(const paymentId of new Set(confirmed.map(r=>r.paymentId))){
  if(!credited(paymentId))continue
  const refunds=confirmed.filter(r=>r.paymentId===paymentId)
  const early=refunds.map(r=>{
   const at=approved.filter(s=>s.lines.some(l=>l.category==='refund'&&l.refundId===r.id))
   const close=approved.find(s=>s.source==='ledger'&&s.ownerEmail.toLowerCase()===email.toLowerCase()&&s.month>=r.at.slice(0,7)&&s.close!.cutoff>=r.at)
   const moved=at.flatMap(s=>s.lines.filter(l=>l.category==='refund'&&l.refundId===r.id)),deducted=-total(moved.filter(l=>l.amountCents<0)),returned=total(moved.filter(l=>l.amountCents>0))
   // A later ledger close repeats what a payout statement already deducted: the refund still counts once.
   return {r,cents:Math.min(r.amountCents,deducted+(close?r.amountCents:0))-returned,statement:at.find(s=>total(s.lines.filter(l=>l.refundId===r.id))<0)??close}
  })
  const settled=c.data.payouts.filter(p=>p.paymentId===paymentId&&p.grossCents<0)
  const counted=-settled.filter(p=>p.statementId&&approved.find(s=>s.id===p.statementId)?.source!=='ledger').reduce((n,p)=>n+p.grossCents,0)
  const arriving=-settled.filter(p=>here.has(p.id)).reduce((n,p)=>n+p.grossCents,0)
  let open=total(refunds)-counted-early.reduce((n,e)=>n+e.cents,0)-arriving
  const push=(r:GuestRefund,amountCents:number,description:string)=>lines.push({description,amountCents,category:'refund',refundId:r.id,bookingId:r.booking.id})
  // The newest refunds are the ones no payout has brought yet.
  for(const {r,cents} of [...early].reverse()){
   const amount=Math.min(open,r.amountCents-cents);if(amount<=0)continue
   if(allocationTerms(c.data,r.booking).allocation){
    uncertain.push({description:`Refund ${r.reference} of ${dollars(amount)}, confirmed on ${r.at.slice(0,10)} (${stayDates(r.booking)}), is not in these totals: its agreement needs a reviewed split. Settle it in the ledger close.`,amountCents:amount,bookingId:r.booking.id})
   }else push(r,-amount,`Refund to the guest on ${r.at.slice(0,10)} · ${stayDates(r.booking)} · ${r.reference} · not in a payout yet`)
   open-=amount
  }
  for(const {r,cents,statement} of early){
   const amount=Math.min(-open,cents);if(amount<=0)continue
   push(r,amount,`Refund ${r.reference} · ${stayDates(r.booking)} · already deducted in the ${statement?statementMonth(statement.month)+' statement '+statement.id:'earlier statement'}, returned here because this payout contains it`)
   open+=amount
  }
 }
 const damage=new Set(rows.filter(r=>r.damage).map(r=>r.id))
 return {lines,uncertain,damage}
}
/** Owners with a refund to settle and no payout line this month still need a statement. */
export async function refundOwners(c:Context,propertyId:string,payoutsOf:(email:string)=>Payout[]){
 const rows=(await guestRefunds(c,b=>b.propertyId===propertyId)).filter(r=>r.confirmed),owners:string[]=[]
 for(const email of new Set(rows.map(r=>allocationTerms(c.data,r.booking).ownerEmail)))if((await statementRefunds(c,propertyId,email,payoutsOf(email))).lines.length)owners.push(email)
 return owners
}
/** Earlier statements that ended below zero, each brought forward exactly once. A later ledger close already opens from them. */
export function carriedLines(c:Context,propertyId:string,email:string):StatementLine[]{
 const approved=c.data.statements.filter(s=>s.status==='approved'&&s.propertyId===propertyId&&s.ownerEmail===email),closed=(s:Statement)=>approved.some(l=>l.source==='ledger'&&l.month>=s.month&&l.close!.cutoff>=s.approval!.at)
 const used=new Set(approved.flatMap(s=>s.lines.filter(l=>l.category==='carried').map(l=>l.statementId)))
 return approved.filter((s:Statement)=>s.carriesForward&&!used.has(s.id)&&!closed(s)).map(s=>({description:`Balance carried from the ${statementMonth(s.month)} statement ${s.id}`,amountCents:s.netCents,category:'carried' as const,statementId:s.id}))
}
/** A ledger close already holds every posted refund. It names what is not posted, or posted after its period. */
export async function closeQuestions(c:Context,propertyId:string,email:string,until:string,paid:(bookingId:string)=>boolean){
 const scope=owns(c,propertyId,email),rows=await guestRefunds(c,scope)
 return [...await openQuestions(c,rows,scope,(_,bookingId)=>paid(bookingId)),
  ...rows.filter(r=>r.confirmed&&r.at.slice(0,10)>=until&&paid(r.booking.id)).map(r=>({description:`Not in these totals: refund ${r.reference} of ${dollars(r.amountCents)} (${stayDates(r.booking)}) was confirmed on ${r.at.slice(0,10)}, after this period. It is deducted in the close for that month.`,amountCents:r.amountCents,bookingId:r.booking.id}))]
}
