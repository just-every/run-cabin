import { plannerCommand } from '../pricing/planner-commands'
import { chargebackCommand } from './chargebacks'
import { configurePricing,pricingChannel } from '../pricing/calculate'
import { assignRate,observeRate } from '../pricing/comparison'
import { quote as priceQuote } from './rules'
import { localDay } from '../clock'
import { manualReceipt } from './manual-receipts'
import { collectionCommand } from './collections'
import { collectionPlans,publicCollection } from './collection-store'
import { bookingSite,websiteCommand } from '../website/store'
import { agreementCommand,publishTemplate } from '../agreements/commands'
import type { Bindings } from '../../auth.server'
import { manager,need,text,integer, type Actor } from '../model'
import { assertLive,mutate } from '../storage'
import { homes,stays,stay,saveHome,saveStay } from './store'
import { configure,day } from './rules'
import { overlaps } from '../inventory'
import { refresh,settleDeposit,reconcileDepositAction } from './payments'
import { providerState,providerCommand } from './provider'
import { decimalUnits } from './presentation'
import { keepDeposit } from './deposit-watch'
import { recordReturn } from '../reservations/returned'
import { homeSettings } from '../homes'
import { configureVerification,validateReviewer } from '../verification/policy'
import { verificationCommand } from '../verification/commands'
import { refundCommand } from './refunds'
import { lateCommand } from './late-charges'
import { loadVerifications,mayReview,synchronizeVerification } from '../verification/records'
export async function directState(env:Bindings,actor:Actor) {
 if(!['owner','manager'].includes(actor.role)||actor.isAgent)return {homes:[],stays:[]}
 await assertLive(env.DB,actor);const verifications=await loadVerifications(env.DB);const data={collections:(await collectionPlans(env.DB)).map(publicCollection),site:await bookingSite(env.DB),homes:await homes(env.DB),stays:(await stays(env.DB)).map(({bookingLinkSealed,...row})=>{const v=verifications.find(v=>v.bookingId===row.bookingId);if(v&&!mayReview(actor,v))delete row.identity;return row}),provider:await providerState(env)};await assertLive(env.DB,actor);return data
}
export async function directCommand(env:Bindings,actor:Actor,name:string,input:Record<string,unknown>) {
 manager(actor);await assertLive(env.DB,actor)
 if(name.startsWith('direct.planner.'))return plannerCommand(env.DB,actor,name,input)
 if(name.startsWith('direct.chargeback.'))return chargebackCommand(env.DB,actor,name,input)
 const receipt=await manualReceipt(env,actor,name,input);if(receipt!==undefined)return receipt
 const collection=await collectionCommand(env,actor,name,input);if(collection!==undefined)return collection
 const website=await websiteCommand(env,actor,name,input);if(website!==undefined)return website
 const refund=await refundCommand(env,actor,name,input);if(refund!==undefined)return refund
 const late=await lateCommand(env,actor,name,input);if(late!==undefined)return late
 const verification=await verificationCommand(env,actor,name,input);if(verification!==undefined)return verification
 if(name.startsWith('direct.agreement.'))return agreementCommand(env,actor,name,input)
 if(name.startsWith('direct.stripe.'))return providerCommand(env,actor,name,input)
 if(name==='direct.pricing.observe')return mutate(env.DB,actor,name,c=>observeRate(c,input))
 if(name==='direct.pricing.assign')return mutate(env.DB,actor,name,c=>assignRate(c,input))
 if(name==='direct.pricing.save'||name==='direct.pricing.preview')return mutate(env.DB,actor,name,async c=>{
  const propertyId=text(input.propertyId,'property ID'),row=(await homes(env.DB)).find(h=>h.propertyId===propertyId);need(row,'Save this home’s booking settings first',404);need(row.revision===input.revision,'This home changed. Reload before saving.',409)
  if(name==='direct.pricing.preview'){
   need(row.pricing,'Save pricing settings before previewing',409)
   return {pricingPreview:true,propertyId,quote:priceQuote(row,c.data.bookings,input,localDay(Date.parse(c.now),homeSettings(c,propertyId).timeZone),undefined,c.data,pricingChannel(input.channel))}
  }
  row.revision=crypto.randomUUID();row.pricing=configurePricing(input,row.pricing,row.revision,c.now);saveHome(c,row);return row
 })
 if(name==='direct.rate.save'||name==='direct.rate.remove')return mutate(env.DB,actor,name,async c=>{
  const propertyId=text(input.propertyId,'property ID'),row=(await homes(env.DB)).find(h=>h.propertyId===propertyId);need(row,'Save this home’s booking settings first',404);need(row.revision===input.revision,'This home changed. Reload before saving.',409)
  const rates=row.rates??=[]
  if(name==='direct.rate.remove'){const id=text(input.rateId,'rate ID');need(rates.some(r=>r.id===id),'Rate not found',404);row.rates=rates.filter(r=>r.id!==id)}
  else {const start=day(input.start),end=day(input.end),weekday=input.weekday==='all'?null:integer(Number(input.weekday),'Day of week',0,6),nightlyCents=integer('nightlyDollars' in input?decimalUnits(input.nightlyDollars,'nightly rate'):Number(input.nightlyCents),'Nightly rate',1,100_000_000);need(end>start,'Rate end must follow its start');need(!rates.some(r=>overlaps(r,{start,end})&&(r.weekday===null||weekday===null||r.weekday===weekday)),'These dates already have a rate for that day. Remove the existing rate first.',409);row.rates=[...rates,{id:crypto.randomUUID(),start,end,weekday,nightlyCents}]}
  row.revision=crypto.randomUUID();saveHome(c,row);return row
 })
 if(name==='direct.configure')return mutate(env.DB,actor,name,async c=>{
  const propertyId=text(input.propertyId,'property ID');need(c.data.properties.some(p=>p.id===propertyId),'Property not found',404)
  const old=(await homes(env.DB)).find(h=>h.propertyId===propertyId);need(!old||old.revision===input.revision,'This home changed. Reload before saving.',409)
  const row=configure(input,propertyId,old);row.rates=old?.rates??[];row.pricing=old?.pricing;row.ratePlanner=old?.ratePlanner;const policy=configureVerification(input,env.AUTH_ORIGIN);if(policy){await validateReviewer(c,policy);row.verificationPolicy=policy;row.requireIdentity=policy.mode!=='none'}else if(old?.verificationPolicy)row.verificationPolicy=old.verificationPolicy
  publishTemplate(c,{...input,propertyId,agreement:row.agreement,agreementRequired:input.agreementRequired??c.data.rentalTemplates.find(t=>t.propertyId===propertyId)?.required??false},env.AUTH_ORIGIN);need(!(await homes(env.DB)).some(h=>h.slug===row.slug&&h.propertyId!==row.propertyId),'Another home uses this booking address',409);saveHome(c,row);await synchronizeVerification(c,row);return row
 })
 const id=text(input.id,'stay ID');await stay(env.DB,id)
 if(name==='direct.checkout.complete')return mutate(env.DB,actor,name,async c=>{const row=await stay(env.DB,id);need(row.phase==='confirmed'&&!row.checkedOutAt,'Only a confirmed stay awaiting checkout can be checked out',409);const booking=c.data.bookings.find(b=>b.id===row.bookingId);need(booking,'Booking not found',404);const {direct}=await recordReturn(c,booking);c.entityId=id;return direct})
 if(name==='direct.refresh')return refresh(env,id,actor)
 if(name==='direct.deposit.reconcile')return reconcileDepositAction(env,actor,id,input)
 if(name==='direct.deposit.keep')return keepDeposit(env,actor,id,input)
 if(name==='direct.deposit.release')return settleDeposit(env,actor,id,'release')
 if(name==='direct.deposit.capture')return settleDeposit(env,actor,id,'capture',integer('amountDollars' in input?decimalUnits(input.amountDollars,'damage amount'):Number(input.amountCents),'Capture amount',1),text(input.reason,'damage reason',1000),text(input.evidence,'evidence reference',2000))
 if(name==='direct.tax.filed')return mutate(env.DB,actor,name,async c=>{const row=await stay(env.DB,id),jurisdiction=text(input.jurisdiction,'jurisdiction');need(row.paymentId&&!row.demoPayment,'Tax has not been collected for this stay',409);need(row.quote.taxes.some(t=>t.jurisdiction===jurisdiction),'This stay has no tax in that jurisdiction');row.taxFilings??=[];need(!row.taxFilings.some(f=>f.jurisdiction===jurisdiction),'Filing evidence is already recorded',409);row.taxFilings.push({jurisdiction,reference:text(input.reference,'filing confirmation reference',1000),actorId:actor.id,at:c.now});saveStay(c,row);return row})
 need(false,'Unknown direct booking command',404)
}
