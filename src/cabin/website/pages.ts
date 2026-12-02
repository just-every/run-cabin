import { embedContext } from './embed'
import type { Data } from '../model'
import type { DirectHome, Quote } from '../direct/types'
import type { BookingSite } from './store'
import { quote } from '../direct/rules'
import { homeSettings } from '../homes'
import { localDay } from '../clock'
import { h, money } from '../ui/shared'
import { shell, post } from '../direct/public-ui'
export interface WebsiteFrame {embedReturn?:URL;brandName?:string;color?:string;head?:string;footer?:string;index?:boolean;inquiryOnly?:boolean}
export function frame(site:BookingSite|null,url:URL,index=false,staffOrigin=url.origin):WebsiteFrame{
 const staffPath=(url.origin===staffOrigin?'':staffOrigin)+'/signin?returnTo=%2Fapp'
 const canonical=(site?.domainVerified?site.origin:url.origin)+url.pathname
 return {embedReturn:embedContext(site,url),brandName:site?.name,color:site?.color,index,head:index?`<meta name="description" content="${h(site?.seoDescription??'Book a vacation home directly with your host.')}"/><link rel="canonical" href="${h(canonical)}">`:'',footer:`${site?.pages.map(p=>`<a href="/book/pages/${h(p.slug)}">${h(p.title)}</a>`).join(' · ')??''}${site?.guestHome?`<p><a href="${h(staffPath)}" target="_top">Staff sign-in</a></p>`:''}${site?.privacy?`<p>${h(site.privacy)}</p>`:''}${site?.analytics?`<p>Optional analytics count page views by date and page, without identity or cross-site tracking. No analytics run before your consent.</p>${'<form method="post" action="/book/consent"><button name="choice" value="allow">Allow anonymous counts</button><button name="choice" value="deny">Decline analytics</button></form>'}`:''}`}
}
function contactPanel(contact:BookingSite['contact']){
 if(!contact?.email&&!contact?.phone&&!contact?.website)return ''
 const dial=contact.phone?.match(/^(\+?[\d().\s-]+?)(?:\s*(?:;ext=|ext\.?|x)\s*(\d+))?$/i)
 const phone=dial?.[1].replace(/[().\s-]/g,'')??''
 const email=contact.email?.replace(/^(.+)@/,(_,local:string)=>encodeURIComponent(local)+'@')
 const links=[
  email?`<a href="mailto:${h(email)}">${h(contact.email)}</a>`:'',
  contact.phone?(/^\+?\d{7,15}$/.test(phone)?`<a href="tel:${h(phone)}${dial?.[2]?';ext='+dial[2]:''}">${h(contact.phone)}</a>`:h(contact.phone)):'',
  contact.website?`<a href="${h(contact.website)}">Visit the host’s website</a>`:'',
 ].filter(Boolean)
 return `<section class="panel"><h2>Contact your host</h2><p>Ask about dates, rates or a stay.</p><ul>${links.map(link=>`<li>${link}</li>`).join('')}</ul></section>`
}
const queryFields=(params:URLSearchParams,max=100)=>`<label>Arrival<input type="date" name="start" value="${h(params.get('start')??'')}" required></label><label>Checkout<input type="date" name="end" value="${h(params.get('end')??'')}" required></label><label>Guests<input name="guests" type="number" min="1" max="${max}" value="${h(params.get('guests')??'2')}" required></label>`
const gallery=(site:BookingSite|null,data:Data,propertyId:string)=>{const page=site?.listings.find(p=>p.propertyId===propertyId),profile=data.propertyProfiles.find(p=>p.propertyId===propertyId);return page?.photoIds.filter(id=>profile?.photos.some(p=>p.id===id)).map((id,i)=>`<figure><img src="/book/photos/${h(id)}" alt="${h(data.properties.find(p=>p.id===propertyId)?.name)} — photo ${i+1}" loading="lazy"></figure>`).join('')??''}
export function directory(site:BookingSite|null,url:URL,data:Data,homes:DirectHome[],staffOrigin:string){
 const contact=contactPanel(site?.contact)
 const catalog=site?.pages.find(page=>page.slug==='stays-and-services')
 if(site&&!homes.length&&(catalog||contact||site.guestHome)){
  return shell(site.name,`<h1>${h(site.name)}</h1>${site.intro?`<p class="intro">${h(site.intro)}</p>`:''}${catalog?`<section class="panel"><h2>${h(catalog.title)}</h2><div class="intro">${h(catalog.body)}</div></section>`:''}${contact||'<p>Online availability hasn’t been published yet.</p>'}`,200,{...frame(site,url,true,staffOrigin),inquiryOnly:true})
 }
 const searched=['start','end','guests'].some(k=>url.searchParams.has(k)),amenity=url.searchParams.get('amenity')??'';let error=''
 const matches=homes.flatMap<{home:DirectHome;price:Quote|null}>(home=>{const profile=data.propertyProfiles.find(p=>p.propertyId===home.propertyId);if(amenity&&!profile?.amenities.some(v=>v.toLowerCase().includes(amenity.toLowerCase())))return [];if(!searched)return [{home,price:null}];try{const price=quote(home,data.bookings,Object.fromEntries(url.searchParams),localDay(Date.now(),homeSettings(data,home.propertyId).timeZone),undefined,data);if(profile&&price.guests>profile.occupancyLimit)return [];return [{home,price}]}catch(e){if((e as any).status===400)error=(e as Error).message;return []}})
 return shell(site?.name??'Find your stay',`<p class="eyebrow">Book directly</p><h1>${h(site?.name??'Find your next stay')}</h1><p class="intro">${h(site?.intro??'Choose a home and check live dates and prices with your host.')}</p><section class="panel"><h2>Find an available home</h2><form method="get" action="/book">${queryFields(url.searchParams)}<label>Amenity (optional)<input name="amenity" value="${h(amenity)}" maxlength="120"></label><button>Search homes</button></form></section>${error&&!matches.length?`<p role="alert">${h(error)}</p>`:''}<p role="status">${matches.length} ${searched?'available ':''}home${matches.length===1?'':'s'}</p><div class="guest-grid">${matches.map(({home,price})=>`<article class="panel"><div class="booking-gallery">${gallery(site,data,home.propertyId)}</div><h2><a href="/book/${h(home.slug)}${searched?'?'+h(url.searchParams.toString()):''}">${h(data.properties.find(p=>p.id===home.propertyId)?.name)}</a></h2><p>${h(home.description)}</p><p>${price?money(price.totalCents)+' total · '+price.nights+' nights · USD':money(home.nightlyCents)+' per night · before fees and tax'}</p><p>${h(data.propertyProfiles.find(p=>p.propertyId===home.propertyId)?.amenities.join(' · ')??'')}</p></article>`).join('')}</div>${!matches.length?'<p>Try different dates, fewer guests or another amenity. Availability includes reservations, owner use, maintenance and checkout holds.</p>':''}${contact}`,200,frame(site,url,true,staffOrigin))
}
export function listingPage(site:BookingSite|null,url:URL,data:Data,home:DirectHome,staffOrigin:string,offer?:{token:string;name:string}){
 const profile=data.propertyProfiles.find(p=>p.propertyId===home.propertyId),page=site?.listings.find(p=>p.propertyId===home.propertyId),name=data.properties.find(p=>p.id===home.propertyId)?.name??home.slug,today=localDay(Date.now(),homeSettings(data,home.propertyId).timeZone)
 return shell(name,`<a href="/book">← All homes</a><h1>${h(name)}</h1>${offer?`<p class="notice">Welcome back, ${h(offer.name)}. Your private returning-guest rate saves 10% on rent.</p>`:''}<p class="intro">${h(home.description)}</p><div class="booking-gallery">${gallery(site,data,home.propertyId)}</div><div class="guest-grid"><section class="panel"><h2>Choose your stay</h2><p>${money(home.nightlyCents)} per night before fees and tax · ${home.minNights}–${home.maxNights} nights · up to ${Math.min(home.maxGuests,profile?.occupancyLimit??home.maxGuests)} guests</p>${post('/book/'+home.slug+'/quote',queryFields(url.searchParams,home.maxGuests)+'<label>Coupon code (optional)<input name="couponCode" maxlength="40"></label>'+(offer?`<input type="hidden" name="offerToken" value="${h(offer.token)}">`:''),'Check price and availability')}<p>Arrival dates from ${h(today)}. Inventory and the exact total are checked again before booking.</p></section><section class="panel"><h2>Amenities and policies</h2><ul>${profile?.amenities.map(v=>`<li>${h(v)}</li>`).join('')??''}</ul><p class="intro">${h(profile?.houseRules??'')}</p><p>${h(home.cancellationPolicy?.name??'Cancellation and refunds are reviewed by your host.')}</p><p>Minimum gap: ${home.minGapNights} nights. Cleaning ${money(home.cleaningCents)} per stay; extra guests ${money(home.extraGuestCents)} per guest per night above ${home.includedGuests}. Taxes and any damage authorization appear in your exact quote.</p></section></div>${page?.guide?`<section class="panel"><h2>Your guide to the area</h2><div class="intro">${h(page.guide)}</div></section>`:''}`,200,{...frame(site,url,!offer,staffOrigin),head:frame(site,url,!offer,staffOrigin).head?.replace(h(site?.seoDescription??'Book a vacation home directly with your host.'),h(page?.description||home.description.slice(0,300)))})
}
