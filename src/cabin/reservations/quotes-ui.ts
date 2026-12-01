import { priceDetails } from '../pricing/ui'
import { h, form, hidden, select, field, panel, money, propertyName } from '../ui/shared'
import type { Quote } from '../direct/types'
import { hasAction } from '../permissions/policy'
const breakdown=(q:Quote)=>`<dl class="facts"><dt>Rent (${q.nights} nights)</dt><dd>${money(q.rentCents)}</dd><dt>Cleaning fee</dt><dd>${money(q.cleaningCents)}</dd><dt>Extra guests</dt><dd>${money(q.extraGuestCents)}</dd>${q.taxes.map(t=>`<dt>${h(t.label)} (${t.bps/100}%)</dt><dd>${money(t.amountCents)}</dd>`).join('')}<dt>Total · USD</dt><dd><strong>${money(q.totalCents)}</strong></dd><dt>Damage authorization</dt><dd>${money(q.depositCents)}</dd></dl>${q.pricing?priceDetails(q.pricing):''}`
import { currentQuote, type QuoteDraft, type StaffQuote } from './quotes'
const dates=(price?:Quote)=>`<div class="pair">${field('start','Quote arrival','date',price?.start??'')}${field('end','Quote checkout','date',price?.end??'')}</div>${field('guests','Quote guest count','number',String(price?.guests??2),'min="1" max="100"')}`
const delivery=(v?:ReturnType<typeof currentQuote>)=>`${field('expiresAt','Quote expires at (with time zone)','text',v?.expiresAt??new Date(Date.now()+86400000).toISOString(),'placeholder="2026-11-01T18:00:00Z"')}<label class="check"><input type="checkbox" name="hold" value="yes" ${v?.hold?'checked':''}>Hold these nights until this quote expires</label>`
const cancellation=(q:Quote)=>q.cancellationPolicy?`<p>Cancellation: ${h(q.cancellationPolicy.name)} · ${q.cancellationPolicy.retainedBps/100}% retained; no-show ${q.cancellationPolicy.noShowBps/100}%${q.cancellationPolicy.freeUntil?` · Free until ${h(q.cancellationPolicy.freeUntil)}`:''}</p>`:''

function draftCard(s:any,draft:QuoteDraft,canPrepare:boolean,canIssue:boolean){
 const {price}=draft
 const revision=hidden('revision',draft.revision)
 const refresh=canPrepare?`<details><summary>Reprice or change dates</summary>${form('quote.prepare','reservations',hidden('id',draft.id)+revision+dates(price),'Prepare updated draft')}</details>`:''
 const issue=canIssue?form('quote.issue','reservations',hidden('draftId',draft.id)+revision+field('guestName','Quote guest name')+field('email','Quote guest email','email')+delivery(),'Issue and email quote'):''
 return `<article class="record" id="quote-draft-${h(draft.id)}"><h3>Quote draft · ${h(propertyName(s,draft.propertyId))}</h3><p>${h(price.start)} → ${h(price.end)} · ${price.guests} guests${draft.preparedByLabel?' · Prepared by '+h(draft.preparedByLabel):''}</p>${breakdown(price)}${cancellation(price)}${issue}${refresh}</article>`
}
export function quotesPanel(s:any){
 const canPrepare=hasAction(s.actor,'quote.prepare'),canIssue=hasAction(s.actor,'quote.issue')
 const homes=(s.direct?.homes??[]).filter((home:any)=>home.enabled).map((home:any)=>[home.propertyId,propertyName(s,home.propertyId)])
 const create=canPrepare?(homes.length?`<details><summary>Prepare an itemized quote</summary>${form('quote.prepare','reservations',select('propertyId','Quote home',homes)+dates(),'Prepare quote draft')}</details>`:'<p>Publish a home in Direct bookings to prepare quotes.</p>'):''
 const drafts=[...s.quoteDrafts].reverse().map(draft=>draftCard(s,draft,canPrepare,canIssue)).join('')
 const canRevise=hasAction(s.actor,'quote.revise'),canExpire=hasAction(s.actor,'quote.expire')
 const rows=[...(s.staffQuotes??[])].reverse().map((row:StaffQuote)=>{
  const v=currentQuote(row),m=s.messages.find((m:any)=>m.id===row.messageId)
  const ref=hidden('id',row.id)+hidden('revision',row.revision)
  const datesAndTotal=v.price?` · ${h(v.price.start)} → ${h(v.price.end)} · ${v.price.guests} guests · ${money(v.price.totalCents)}`:''
  const guestLink=`<a href="/api/cabin/quotes/${h(row.id)}/link" rel="noreferrer">Open private guest quote</a>`
  const revise=canRevise&&v.price?`<details><summary>Revise dates, guests or expiry</summary>${form('quote.revise','reservations',ref+dates(v.price)+delivery(v),'Revise and email quote')}</details>`:''
  const expire=canExpire?form('quote.expire','reservations',ref,'Expire quote'):''
  const actions=row.status==='issued'?guestLink+revise+expire:row.bookingId?`<a href="/app/calendar?reservation=${encodeURIComponent(row.bookingId)}">Open resulting reservation</a>`:''
  const versions=v.price?`<details><summary>Retained quote versions (${row.versions.length})</summary>${row.versions.map(v=>`<section><h4>${h(v.at)}${row.acceptedRevision===v.revision?' · accepted terms':''}</h4>${breakdown(v.price)}${cancellation(v.price)}</section>`).join('')}</details>`:''
  return `<article class="record"><h3>${h(row.guestName)} · ${h(propertyName(s,row.propertyId))}</h3><p>${h(row.status)}${datesAndTotal}</p><p>Expires ${h(v.expiresAt)} · ${v.hold?'Inventory hold':'No inventory hold'}</p><p>Email: ${h(m?.status??'unavailable')}${m?.detail?' · '+h(m.detail):''}</p>${actions}${versions}</article>`
 }).join('')
 return panel('Guest quotes',`<p>Review the itemized price and cancellation terms before issuing. Drafts send no email and hold no nights. The guest signs and pays through direct checkout.</p>${create}${drafts}${rows}`)
}
