import { choose as originalChoose } from '../ui/ops'
import { h,form,hidden,select as originalSelect,money,propertyName } from '../ui/shared'
import { poolRooms } from '../capacity'
import { returnPanel } from './return-ui'
import type { Booking, Data } from '../model'
import type { Quote } from '../direct/types'
import { petTerms, savedQuote, stayDates } from '../pricing/quote-summary'
const select=(name:string,label:string,choices:[string,string][])=>originalSelect(name,label,choices).replace('<select ',`<select aria-label="${h(label)}" `)
const choose=(name:string,label:string,choices:[string,string][],value:string,placeholder:string,attrs:string)=>originalChoose(name,label,choices,value,placeholder,attrs).replace('<select ',`<select aria-label="${h(label)}" `)
const field=(name:string,label:string,value:unknown='',type='text',attrs='')=>`<label>${h(label)}<input name="${name}" type="${type}" value="${h(value??'')}" ${attrs}></label>`
const dates=(b:any)=>`<div class="pair">${field('start','Arrival',b?.start?.slice(0,10),'date','required')}${field('end','Checkout',b?.end?.slice(0,10),'date','required')}</div>`
const guest=(b:any)=>field('guestName','Guest name',b?.guestName,'text','required maxlength="120"')+`<div class="pair">${field('guestEmail','Guest email',b?.guestEmail,'email')}${field('guestPhone','Guest phone',b?.guestPhone,'tel')}</div>`+field('arrivalTime','Expected arrival time',b?.arrivalTime,'time')
const prices=(p:any)=>`<fieldset><legend>Agreed price in USD</legend><div class="pair">${field('rentDollars','Rent (USD)',((p?.rentCents??0)/100).toFixed(2),'number','min="0" step="0.01" required')}${field('feesDollars','Fees (USD)',((p?.feesCents??0)/100).toFixed(2),'number','min="0" step="0.01" required')}</div>${field('taxDollars','Tax (USD)',((p?.taxCents??0)/100).toFixed(2),'number','min="0" step="0.01" required')}<p class="muted">A saved charge is an amount due. Record actual receipts or refunds in the trust ledger; Cabin never treats these terms as a payment.</p></fieldset>`
export function bookingHomeFields(s: Pick<Data, 'properties' | 'propertyProfiles'>) {
 const visible = new Set(s.properties.map(home => home.id))
 const pools = new Set(s.properties.filter(home => poolRooms(s, home.id).some(id => visible.has(id))).map(home => home.id))
 const homes: [string, string][] = s.properties.map(home => [home.id, pools.has(home.id) ? `${home.name} (room pool available)` : home.name])
 return originalSelect('propertyId', 'Home', homes) + (pools.size ? choose('roomAssignment', 'Room assignment', [
  ['fixed', 'Use the selected home'], ['automatic', 'Assign any free room from the selected home’s pool'],
 ], 'fixed', '', 'required') : '')
}
export function createReservation(s:any){
 return `<details class="panel" id="create-reservation"><summary><strong>Create a priced reservation</strong></summary>${form('reservation.create','reservations',bookingHomeFields(s)+select('method','Booking method',[['phone','Phone'],['manual','Manual'],['direct','Direct'],['channel','Recorded channel booking']])+select('channel','Channel',[['direct','Direct'],['airbnb','Airbnb'],['vrbo','Vrbo'],['booking.com','Booking.com']])+field('sourceId','Unique booking or source reference','','text','required maxlength="160"')+guest(null)+dates(null)+prices(null)+`<fieldset><legend>Cancellation terms saved with this stay</legend>${field('policyName','Policy description','','text','required maxlength="300"')}${field('freeUntil','Free cancellation until (UTC, optional)','','text','placeholder="2026-11-01T16:00:00Z"')}<div class="pair">${field('retainedPercent','Cancellation charge (%)',0,'number','min="0" max="100" step="0.01" required')}${field('noShowPercent','No-show charge (%)',100,'number','min="0" max="100" step="0.01" required')}</div><p class="muted">100% is the full agreed total. This policy is frozen at booking.</p></fieldset>`,'Create reservation')}</details>`
}
function recordedTerms(b: Booking, quote?: Quote) {
 const p = b.lifecycle?.price
 const current = p ? `<p>Agreed rent ${money(p.rentCents)} · combined fees ${money(p.feesCents)} · tax ${money(p.taxCents)} · total ${money(p.totalCents)}.</p>` : ''
 const dates = `<p>${stayDates(b.start, b.end)}</p>`
 if (!quote) return dates + current + (p ? petTerms : '')

 const sameDates = b.start.slice(0, 10) === quote.start && b.end.slice(0, 10) === quote.end
 const sameAmounts = p && p.rentCents === quote.rentCents && p.feesCents === quote.cleaningCents + quote.extraGuestCents &&
   p.taxCents === quote.taxes.reduce((sum, tax) => sum + tax.amountCents, 0) && p.totalCents === quote.totalCents
 if (sameDates && sameAmounts) return `<h4>Saved direct quote</h4>${savedQuote(quote)}`

 const comparison = p ? `<p>${sameDates ? 'Same dates' : 'Dates changed'} · ${sameAmounts ? 'agreed amounts unchanged' : 'agreed amounts changed'} since the original quote.</p>` : ''
 return `${dates}${current}${comparison}
   <details><summary>Original direct quote · ${h(quote.start)} → ${h(quote.end)} · ${money(quote.totalCents)}</summary>
   <p>These lines belong to the original quote only.</p>${savedQuote(quote)}</details>`
}

function amendmentPreview(b: Booking) {
 return `<fieldset data-amendment-preview="${h(b.propertyId)}" data-priced="${!!b.lifecycle?.price}">
   <legend>Change preview · not saved</legend>
   <p>Changing dates does not check availability or recalculate prices. Enter only agreed amounts.</p>
   <div aria-live="polite" aria-atomic="true"></div>
   <button type="reset" class="quiet">Discard unsaved edits</button>
 </fieldset><script src="/stay-preview.js" type="module"></script>`
}

export function reservationEditor(s:any,b:any,quote?:Quote){
 if(b.kind==='block')return ''
 const l=b.lifecycle,p=l?.price,ref=hidden('id',b.id)+hidden('revision',b.revision)
 const balance=b.reservationBalance
 const status=l?.outcome??b.status
 const summary=`<h3>Reservation terms and history</h3><p>${h(l?.method??'Imported')} · ${h(l?.sourceId??b.uid)} · ${h(status)}</p>${p?`<dl class="facts"><dt>Current charge</dt><dd>${h(money(l?.settledChargeCents??p.totalCents))}</dd><dt>Recorded payments less refunds</dt><dd>${h(money(balance?.paidCents??0))}</dd><dt>${balance?.balanceCents<0?'Refund due':'Balance due'}</dt><dd>${balance?.balanceCents==null?'Unknown':h(money(Math.abs(balance.balanceCents)))}</dd><dt>Saved cancellation policy</dt><dd>${h(l.policy.name)} · ${l.policy.retainedBps/100}% retained${l.policy.freeUntil?' after '+h(l.policy.freeUntil):''}; no-show ${l.policy.noShowBps/100}%</dd></dl><p><a href="/app/ledger">Record or reconcile actual payment/refund evidence in the trust ledger</a>.</p>`:'<p>Price unknown: record agreed terms when amending this reservation.</p>'}${l?.allocation?`<p>Owner allocation ${h(money(l.allocation.ownerCents))} · management ${h(money(l.allocation.commissionCents))} · reserves ${h(money(l.allocation.reserveCents??0))} · agreement ${h(l.allocation.agreementId)}. These are contractual amounts; payout-matched statements retain their original postings.</p>`:''}`
 const conflict=l?.sourceConflict?`<section class="notice"><h4>Source amendment needs reconciliation</h4><p>The source supplied ${h(l.sourceConflict.start)} → ${h(l.sourceConflict.end)} · ${l.sourceConflict.cancelled?'cancelled':'confirmed'} after a native edit. Your current reservation was retained.</p>${form('reservation.reconcile','reservations',ref+select('resolution','Reviewed decision',[['keep','Keep the current reservation'],['source','Accept the source dates and cancellation']]),'Reconcile exact source revision')}</section>`:''
 const edit=b.status==='confirmed'?`<details><summary>Amend guest, dates, home or price</summary><p class="muted">Review the source record before saving. A manual amendment does not claim a channel API acknowledgement. Existing sent financial records stay frozen; additional collection or refund remains due.</p>${form('reservation.amend','reservations',ref+choose('propertyId','Home',s.properties.map((p:any)=>[p.id,p.name]),b.propertyId,'Choose a home','required')+guest(b)+dates(b)+prices(p)+amendmentPreview(b)+(l?.policy.known===false?field('policyName','Reviewed source cancellation policy','','text','required maxlength="300"')+field('retainedPercent','Cancellation charge (%)',0,'number','min="0" max="100" step="0.01" required')+field('noShowPercent','No-show charge (%)',0,'number','min="0" max="100" step="0.01" required'):'')+field('reason','Reason and source evidence','','text','required maxlength="2000"')+field('eventId','Source amendment event (optional)','','text','maxlength="160"'),'Save exact amendment')}</details><details><summary>Cancel or record no-show</summary>${form('reservation.end','reservations',ref+select('outcome','Outcome',[['cancelled','Cancelled'],['no_show','No-show after check-in']])+field('reason','Reason and source evidence','','text','required maxlength="2000"')+'<p class="muted">The saved cancellation policy determines the charge. Access and queued messages stop. Processor refunds and damage authorizations require a separate review in Direct bookings.</p>','End reservation','class="danger"')}</details>`:''
 const history=l?.history?.length?`<details><summary>Full reservation revision history (${l.history.length})</summary><ol>${[...l.history].reverse().map((v:any)=>`<li><strong>${h(v.reason)}</strong> · ${h(v.at)}<p>${h(propertyName(s,v.propertyId))} · ${h(v.guestName)} · ${h(v.start)} → ${h(v.end)} · ${h(v.status)}${v.price?' · '+h(money(v.price.totalCents)):''}<br>Source ${h(v.sourceId)} · revision ${h(v.revision)} · actor ${h(v.by)}</p></li>`).join('')}</ol></details>`:''
 return `<section>${summary}${recordedTerms(b,quote)}${conflict}${edit}${history}</section>${returnPanel(s,b)}`
}
