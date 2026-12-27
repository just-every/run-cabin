import { h,form,field,hidden,money } from '../ui/shared'
import { pricingChannels,type PriceSnapshot } from './types'
import { unchangedAdjustment } from './calculate'
import { directPreview } from './quote-summary'
import type { DirectHome } from '../direct/types'
export const channelNames={direct:'Direct',airbnb:'Airbnb',vrbo:'Vrbo','booking-com':'Booking.com'}
const amount=(name:string,label:string,value:number,max?:number)=>field(name,label,'number',(value/100).toFixed(2),`min="0" step="0.01"${max===undefined?'':` max="${max}"`}`)
const choose=(name:string,label:string,value:string,options:[string,string][])=>`<label>${h(label)}<select name="${h(name)}">${options.map(([id,text])=>`<option value="${h(id)}"${id===value?' selected':''}>${h(text)}</option>`).join('')}</select></label>`
const check=(name:string,label:string,value:boolean)=>`<label class="check"><input type="checkbox" name="${h(name)}" value="true"${value?' checked':''}>${h(label)}</label>`
export function pricingSettings(home:DirectHome){
 const p=home.pricing,ref=hidden('propertyId',home.propertyId)+hidden('revision',home.revision)
 const limits=form('direct.pricing.save','direct',ref+`<div class="pair">${amount('floorDollars','Nightly floor (USD)',p?.floorCents??0)}${amount('weeklyPercent','Weekly discount (%)',p?.weeklyBps??0,100)}</div>`+amount('monthlyPercent','Monthly discount (%)',p?.monthlyBps??0,100),'Save floor and discounts')
 const adjustments=p?pricingChannels.map(channel=>{
  const a=p.channels[channel]??unchangedAdjustment()
  return `<details><summary>${channelNames[channel]} pricing settings</summary>${form('direct.pricing.save','direct',ref+hidden('channel',channel)+choose('adjustmentKind','Adjustment type',a.kind,[['percent','Percentage'],['fixed','Fixed USD per night']])+choose('adjustmentDirection','Adjustment direction',a.value<0?'markdown':'markup',[['markup','Markup'],['markdown','Markdown']])+amount('adjustmentValue','Adjustment amount',Math.abs(a.value))+check('includeCleaning','Adjust cleaning fee',a.includeCleaning)+check('includeExtraGuests','Adjust extra-guest fees',a.includeExtraGuests)+amount('channelCommissionPercent','Expected channel commission (%)',a.commissionBps,100),'Save '+channelNames[channel]+' adjustment')}</details>`
 }).join(''):'<p>Save a floor and discounts to configure channel adjustments.</p>'
 return `<details><summary>Pricing settings</summary><p>Direct pricing uses any published nightly plan first, then the home’s saved rates. Monthly savings replace weekly savings at 28 nights; weekly savings start at 7 nights. Discounts apply to rent only. Each night is rounded to cents, then protected by the saved floor. Existing signed stays keep their calculation.</p>${limits}<p>Percentage adjustments can include selected fees. Fixed adjustments change each night and exclude fees. Direct has no channel commission; processor fees are separate.</p>${adjustments}<p>OTA publication and accepted rate readback are unavailable for Airbnb, Vrbo and Booking.com. These calculations do not send prices or discount plans.</p></details>`
}
export function priceDetails(p:PriceSnapshot,provenance=true){
 const a=p.adjustment,label=a.kind==='percent'?`${(a.value/100).toFixed(2)}%`:`${money(a.value)} per night`
 const fees=provenance && p.channel==='direct'
   ? `Cleaning and extra guests are included in the total. The rate adjustment applies to ${a.includeCleaning ? (a.includeExtraGuests ? 'both fees' : 'cleaning only') : (a.includeExtraGuests ? 'extra guests only' : 'neither fee')}.`
   : `Cleaning ${a.includeCleaning?'included':'excluded'}; extra guests ${a.includeExtraGuests?'included':'excluded'}.`
 return `<details><summary>Saved price calculation</summary><p>Source: ${p.source==='nightly-rate-plan'?'published nightly rate plan':'native saved rates'} · ${h(channelNames[p.channel])} adjustment ${h(label)}. ${fees} ${p.discountKind?'Native '+p.discountKind+' discount '+(p.discountBps/100).toFixed(2)+'%.':'No length discount.'}</p><ul>${p.nights.map(n=>`<li>${h(n.date)}${p.source==='nightly-rate-plan'?(n.planRevision?' · published plan':' · saved home rate'):''} · base ${money(n.baseCents)} · adjustment ${money(n.adjustmentCents)} · length saving ${money(n.lengthDiscountCents)}${n.returningDiscountCents?' · returning saving '+money(n.returningDiscountCents):''}${n.couponDiscountCents?' · coupon saving '+money(n.couponDiscountCents):''} · final ${money(n.amountCents)} · floor ${money(n.floorCents)}${n.floorApplied?' · Floor conflict: requested '+money(n.requestedCents)+', floor enforced.':''}</li>`).join('')}</ul>${provenance?`<p>Calculation revision ${h(p.policyRevision)} · saved ${h(p.savedAt)}.</p>`:''}</details>`
}
export function pricingPreview(state:any,result?:any){
 const homes=state.direct.homes.filter((h:DirectHome)=>h.pricing)
 if(!homes.length)return ''
 const q=result?.pricingPreview?result.quote:undefined,p=q?.pricing as PriceSnapshot|undefined
 const previews=homes.map((home:DirectHome)=>form('direct.pricing.preview','direct',hidden('propertyId',home.propertyId)+hidden('revision',home.revision)+`<h3>${h(state.properties.find((p:any)=>p.id===home.propertyId)?.name??home.slug)}</h3>`+choose('channel','Preview channel',q&&result.propertyId===home.propertyId?p?.channel??'direct':'direct',pricingChannels.map(c=>[c,channelNames[c]]))+`<div class="pair">${field('start','Preview arrival','date',q&&result.propertyId===home.propertyId?q.start:'')}${field('end','Preview checkout','date',q&&result.propertyId===home.propertyId?q.end:'')}</div>`+field('guests','Preview guests','number',String(q&&result.propertyId===home.propertyId?q.guests:2),'min="1" step="1"'),'Preview saved channel price')).join('')
 const home=homes.find((row:DirectHome)=>row.propertyId===result?.propertyId)
 const article=p && home ? `<article class="record" aria-label="Channel price result">
   <h3>${p.channel==='direct' ? `New Direct preview · ${h(state.properties.find((row:any)=>row.id===home.propertyId)?.name??home.slug)}` : h(channelNames[p.channel])+' saved price preview'}</h3>
   ${p.channel==='direct' ? `${directPreview(q,home)}
     <p class="muted">${p.homeRevision===home.revision ? 'This preview uses current rates.' : 'The home settings have changed. Preview again for current rates.'} It does not replace saved terms or reserve nights.</p>
     <p>Without a pet fee · estimated commission ${money(p.commissionCents)} · expected payout before processor fees ${money(p.expectedPayoutCents)}.</p>`
     : `<p>Rent ${money(q.rentCents)} · cleaning ${money(q.cleaningCents)} · extra guests ${money(q.extraGuestCents)}.</p><p>Guest total ${money(q.totalCents)} · estimated commission ${money(p.commissionCents)} · expected payout before processor fees ${money(p.expectedPayoutCents)}.</p>`}
   ${p.nights.some(n=>n.floorApplied)?'<p role="status">Floor conflict: the saved nightly floor was enforced.</p>':''}
   ${priceDetails(p)}</article>` : ''
 return `<section class="panel"><h2>Channel price preview</h2><p>Preview only. No channel has acknowledged these prices. Estimated payout uses your entered commission on rent and fees, excludes lodging taxes, and does not reconcile actual settlement or processor fees.</p>${previews}${article}</section>`
}
