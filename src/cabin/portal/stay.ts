import { collectionPlans } from '../direct/collection-store'
import { promotionGuestPanel } from '../promotions/guest'
import { guestIssuePanels } from '../issues/ui'
import { verificationGuestPanel } from '../verification/guest'
import { guestWorkForm } from '../work-orders/guest'
import { accessBlocked } from '../agreements/records'
import { guestRecovery } from '../recovery/guest'
import { homeSettings, usesDoorCode } from '../homes'
import { backupPurpose, currentBackup, lockFailure } from '../locks/backup'
import { checkoutInstant } from '../turnover-window'
import { record } from '../audit/write'
import { codeState } from '../codes'
import { between, when } from '../clock'
import { h } from '../ui/shared'
import { atHome } from '../ui/ops'
import { unseal } from '../seal'
import type { Bindings } from '../../auth.server'
import { portalGuide,portalTasks,reservationFacts,accessLive } from './page'
import { portalBalance } from './balance'
import { portalShell } from './shell'
import { checkoutAvailable, guestCheckoutAt } from './checkout'
import type { PortalContext } from './auth'

export function portalAccess(p:PortalContext){
 const {data, booking} = p, settings = homeSettings(data, booking.propertyId), now = Date.now()
 const code = data.codes.find(c=>c.bookingId===booking.id&&c.propertyId===booking.propertyId&&c.holder==='guest'&&c.status==='issued')
 const blocked = accessBlocked(data, booking.id), ended = now >= checkoutInstant(settings, booking)
 const checkedOutAt=guestCheckoutAt(booking)
 const {failure, task} = lockFailure(data, booking)
 return {settings,code,blocked,ended,checkedOutAt,live:!ended&&!checkedOutAt&&!!code&&accessLive(code,booking,blocked,now),
  failedLock: task?.status === 'open' ? failure : undefined}
}

async function guestBackupEntry(env: Bindings, p: PortalContext, access: ReturnType<typeof portalAccess>, balance?: Awaited<ReturnType<typeof portalBalance>>) {
 const {failedLock, live, settings} = access, {booking} = p
 if (!live || !failedLock) return null
 const approval = currentBackup(failedLock, booking, settings)
 if (!approval?.bodySealed) return null
 const payment = balance ?? await portalBalance(env, p.data, booking)
 if (payment.balanceCents !== null && payment.balanceCents > 0) return null
 const instructions = await unseal(env.SESSION_SECRET, backupPurpose(failedLock), approval.bodySealed)
 if (!instructions || Date.now() >= checkoutInstant(settings, booking)) return null
 const current = await env.DB.prepare('SELECT version FROM cb_meta WHERE id=1').first<{version:number}>()
 if (current?.version !== p.data.version) return null
 await record(env.DB,{id:'guest:'+booking.id,role:'guest',isAgent:false,operatorVersion:0},'guest.access.release',{
  kind:'lockFailures',id:failedLock.id,propertyId:booking.propertyId,bookingId:booking.id,revision:failedLock.revision,result:'released',
 })
 return instructions
}

export async function stayPage(request:Request,env:Bindings,p:PortalContext,reported=false){
 const {data,booking,link}=p,home=data.properties.find(h=>h.id===booking.propertyId)!,path='/stay/'+link.token
 const access=portalAccess(p),{settings:s,code,blocked,ended,checkedOutAt:out,live,failedLock}=access
 const backup=await guestBackupEntry(env,p,access)
 const checkout=out?`<section class="panel"><h2>Checkout</h2><p role="status">Checked out <time datetime="${h(out)}">${h(atHome(data,home.id,out))}</time>. Your host can see your departure.</p></section>`
  :checkoutAvailable(booking,s)?`<section class="panel"><h2>Checkout</h2><p>Confirm once everyone in your party has left the property.</p><form method="post" action="${path}/checkout"><input type="hidden" name="revision" value="${h(booking.revision)}"><button type="submit">Confirm checkout</button></form></section>`:''
 const body=ended||out?'<p class="notice">Your stay has ended, so your '+(usesDoorCode(s)?'door code and ':'')+'arrival instructions are no longer shown.</p>'
  :blocked||!code?'<p class="notice">Complete your required tasks before door access is released. Your host will confirm when access is ready.</p>'
  :!live?'<p class="notice">Your host has withheld access. Contact your host.</p>'
  :failedLock&&!backup?'<p class="notice">The entry lock needs attention. Contact your host if you need help with arrival.</p>'
  :`${backup?`<div class="code-card"><h2>Backup entry</h2><p class="prewrap">${h(backup)}</p><p>Use these instructions during your stay, ${h(between(code.validFrom,code.validUntil))}.</p></div>`
   :!usesDoorCode(s)?'':`<div class="code-card"><p class="eyebrow">Your door code</p><p class="code">${h(code.code)}</p><p class="chip ${codeState(code)==='active'?'chip-good':''}"><span class="dot"></span>${h(codeState(code)==='active'?'Active now':codeState(code)==='scheduled'?'Not active yet':'Expired')}</p><p>Works ${h(between(code.validFrom,code.validUntil))}.</p></div>`}
   <dl class="facts"><dt>Check in</dt><dd>${h(when(code.validFrom))}</dd><dt>Check out</dt><dd>${h(when(code.validUntil))}</dd><dt>Address</dt><dd>${s.address?`<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(s.address)}" rel="noreferrer">${h(s.address)}</a>`:'Your host will send the address.'}</dd></dl>
   ${backup||!usesDoorCode(s)?'':`<p class="muted">${code.lock.state==='set'?'This code is set on the door lock.':'Your host sets this code on the door keypad before you arrive.'}</p>`}`
 let offers=await promotionGuestPanel(env,booking.id)
 for(const offer of (await env.DB.prepare("SELECT id,data FROM cb_records WHERE kind='promotionOffers' AND json_extract(data,'$.bookingId')=?").bind(booking.id).all<{id:string;data:string}>()).results){const raw=JSON.parse(offer.data),token=raw.tokenSealed?await unseal(env.SESSION_SECRET,'promotion-offer',raw.tokenSealed):null;if(token)offers=offers.replace(`href="/offers/${token}"`,`href="${path}/offers/${offer.id}"`)}
 const paymentPlan=(await collectionPlans(env.DB)).find(p=>p.bookingId===booking.id&&!p.restored&&p.status!=='cancelled'),paymentLink=paymentPlan?`<section class="panel"><h2>Payments</h2><p>Review your saved collection schedule and secure card setup.</p><a href="${path}/payments">Open payments</a></section>`:''
 const tasks=(await portalTasks(env,data,booking,path)).replace(/href="\/book\/stay\/agreement\/[a-f0-9-]{72}"/g,`href="${path}/agreement"`)
 const identity=verificationGuestPanel(data,booking.id).replace(/href="\/book\/verification\/[a-f0-9-]{72}"/g,`href="${path}/verification"`)
 const reporting=!ended?guestWorkForm()+guestRecovery(data,booking.id)+`<section class="panel"><h2>Report a problem</h2><p>Your host reviews the problem and approves the response. For an emergency, contact local emergency services.</p><form method="post"><label>Issue type<select name="category"><option value="other">Host review</option><option value="access">Access problem</option><option value="maintenance">Maintenance</option><option value="cleaning">Cleaning</option><option value="emergency">Emergency — call 911 now</option></select></label><label>What needs attention?<textarea name="reason" rows="4" maxlength="2000" required></textarea></label><button type="submit">Report to your host</button></form></section>`:''
 return portalShell(home.name,`<section class="panel stay-sheet"><p class="eyebrow">Your stay</p><h1>${h(home.name)}</h1><dl class="facts">${reservationFacts(booking,s)}</dl>${body}</section>${checkout}${tasks}${paymentLink}${live?portalGuide(data,s,home.id,path):''}${identity}${offers}${guestIssuePanels(data,booking.id)}${new URL(request.url).searchParams.get('maintenance')==='reported'?'<p class="notice" role="status">Maintenance report saved. Your host and maintenance team will follow up.</p>':''}${reporting}${reported?'<p class="notice" role="status">Problem reported. Your host has a recovery case and will follow up.</p>':''}<form method="post" action="${path}/signout"><button>End this guest session</button></form>`)
}
export async function stayJson(env:Bindings,p:PortalContext){
 const {data,booking}=p,access=portalAccess(p),{settings,code,live,failedLock}=access,balance=await portalBalance(env,data,booking)
 const backup=await guestBackupEntry(env,p,access,balance)
 const primary=live&&code&&!failedLock&&usesDoorCode(settings)?{code:code.code,validFrom:code.validFrom,validUntil:code.validUntil,state:codeState(code)}:null
 const backupEntry=backup&&code?{instructions:backup,validFrom:code.validFrom,validUntil:code.validUntil}:null
 const agreement=data.rentalAgreements.find(a=>a.bookingId===booking.id),verification=data.verifications.find(v=>v.bookingId===booking.id)
 return Response.json({home:data.properties.find(h=>h.id===booking.propertyId)?.name,reservation:{id:booking.id,guestName:booking.guestName,status:booking.status,start:booking.start,end:booking.end},tasks:{agreement:agreement?{required:agreement.required,signed:!!agreement.documents.at(-1)?.signature}:null,verification:verification?{status:verification.status}:null,payment:balance},access:primary,backupEntry,guide:live&&settings.guide?{version:settings.guide.version,arrival:settings.guide.arrival,guidebook:settings.guide.guidebook,files:settings.guide.files,updatedAt:settings.guide.updatedAt}:null,houseRules:live?data.propertyProfiles.find(h=>h.propertyId===booking.propertyId)?.houseRules??'':null},{headers:{'cache-control':'no-store','referrer-policy':'no-referrer'}})
}
