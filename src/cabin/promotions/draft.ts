import type { Bindings } from '../../auth.server'
import { type Context,need,text,integer,newId,sha } from '../model'
import { day } from '../direct/rules'
import { homeSettings } from '../homes'
import { instant } from '../clock'
import { seal } from '../seal'
import { allocation,couponPrice,guestEligibility,requireContribution } from './eligibility'
import { offers,publicOffer,savePromotion } from './store'
import type { PreparedPromotion,PromotionBooking,PromotionOffer,PromotionPolicy } from './types'

const money=(v:unknown,label:string)=>integer(Number(v??0),label,0,100_000_000)
const time=(v:unknown)=>{const t=text(v,'access time',5);need(/^([01]\d|2[0-3]):[0-5]\d$/.test(t),'Use an HH:MM access time');return t}
export function promotionPrice(c:Context,b:PromotionBooking,p:PromotionPolicy,baseCents:number,costCents:number,coupon?:string) {
 const discountCents=couponPrice(c,p,b,coupon,baseCents),taxCents=Math.round((baseCents-discountCents)*p.taxBps/10000)
 const amountCents=baseCents-discountCents+taxCents
 return {baseCents,discountCents,taxCents,amountCents,costCents,...allocation(c,b,baseCents-discountCents,taxCents,costCents,p)}
}
export function prepareDraft(c:Context,b:PromotionBooking,policyRow:PromotionPolicy,p:Record<string,unknown>):PreparedPromotion {
 const guest=guestEligibility(c,b),kind=text(p.kind,'offer type') as PromotionOffer['kind']
 need(['gap','early','late','extra'].includes(kind),'Choose gap, early, late or extra')
 const s=homeSettings(c,b.propertyId),original={start:b.start,end:b.end,arrivalTime:b.arrivalTime,departureTime:b.departureTime},target={...original}
 if(kind==='gap'){target.end=day(p.end);need(target.end>b.end&&(Date.parse(target.end)-Date.parse(b.end))/86400000<=14,'Extend the existing checkout by 1 to 14 nights')}
 if(kind==='early'){target.arrivalTime=time(p.time);need(target.arrivalTime<(b.arrivalTime??s.checkInTime),'Early arrival must precede the current arrival')}
 if(kind==='late'){target.departureTime=time(p.time);need(target.departureTime>(b.departureTime??s.checkOutTime),'Late checkout must follow the current checkout')}
 const serviceAt=instant(`${kind==='early'?b.start:b.end}T${kind==='early'?target.arrivalTime:b.departureTime??s.checkOutTime}`,s.timeZone)
 need(serviceAt>Date.parse(c.now),'The offered service must be in the future',409)
 const expiresAt=new Date(String(p.expiresAt)).toISOString();need(Date.parse(expiresAt)>Date.parse(c.now)+31*60000&&Date.parse(expiresAt)<=Math.min(serviceAt,Date.parse(c.now)+14*86400000),'Expire the offer before service starts, within 14 days and at least 31 minutes from now')
 const baseCents=money(p.baseCents,'supplement price'),costCents=money(p.costCents,'incremental service cost'),coupon=p.coupon?text(p.coupon,'coupon',40).toUpperCase():undefined
 const price=promotionPrice(c,b,policyRow,baseCents,costCents,coupon),{amountCents,taxCents,discountCents}=price
 need(amountCents>=50,'The paid supplement must total at least USD 0.50')
 requireContribution(price,policyRow)
 const title=text(p.title,'offer title',160)
 const quantity=integer(Number(p.quantity??1),'extra quantity',1,1000)
 const terms=`${title}. ${kind==='gap'?`Stay extended to ${target.end}`:kind==='early'?`Check in ${target.start} at ${target.arrivalTime}`:kind==='late'?`Check out ${target.end} at ${target.departureTime}`:`Extra for your existing stay; quantity ${quantity}`}. USD ${(amountCents/100).toFixed(2)} including USD ${(taxCents/100).toFixed(2)} tax${discountCents?` and USD ${(discountCents/100).toFixed(2)} coupon discount`:''}. Cancel before ${new Date(serviceAt-policyRow.refundDeadlineHours*3600000).toISOString()} for a full refund; after that ${policyRow.refundRetainedBps/100}% is retained. ${text(p.description,'service terms',2000)}`
 return {id:newId(),revision:newId(),propertyId:b.propertyId,bookingId:b.id,bookingRevision:b.revision,policyRevision:policyRow.revision,kind,title,status:'draft',createdAt:c.now,createdBy:c.actor.id,expiresAt,...guest,original,target,...price,terms,coupon,quantity,refundRetainedBps:policyRow.refundRetainedBps,refundDeadlineAt:new Date(serviceAt-policyRow.refundDeadlineHours*3600000).toISOString()}
}
export async function saveDraft(c:Context,prepared:PreparedPromotion,env:Bindings) {
 const token=newId()+newId()
 const o={...prepared,tokenHash:await sha(token),tokenSealed:await seal(env.SESSION_SECRET,'promotion-offer',token)}
 const rows=await offers(c)
 rows.push(o)
 savePromotion(c,'promotionOffers',o)
 return {...publicOffer(o),url:env.AUTH_ORIGIN+'/offers/'+token}
}
