import type { Bindings } from '../../auth.server'
import { type Actor,type Booking,type Context,type Data,exact,need,sha } from '../model'
import { addedNightRent,checkStayExtension } from '../direct/rules'
import { homes } from '../direct/store'
import type { DirectHome,DirectStay } from '../direct/types'
import { homeSettings } from '../homes'
import { addDays } from '../inventory'
import { hasAction,permitsProperty,requireAction,requireProperty } from '../permissions/policy'
import { checkoutInstant } from '../turnover-window'
import { prepareDraft,promotionPrice,saveDraft } from './draft'
import { accountingPeriodClosed,eligible } from './eligibility'
import { offers,policy } from './store'
import { approveGapAction,type GapRecommendation,type PreparedPromotion,type PromotionPolicy } from './types'

const horizon=14*86_400_000

function isCandidate(b:Booking) {
 return b.status==='confirmed'&&b.kind!=='block'&&!!b.lifecycle?.price&&!b.guestErasedAt&&!b.restorePaused
}

const approvalGrants=[approveGapAction,'finance:read','reservations:read']

async function assess(c:Context,b:Booking,home:DirectHome|undefined,p:PromotionPolicy|undefined,readiness?:{direct:DirectStay[];periodClosed:boolean}) {
 const night=b.end.slice(0,10),end=addDays(night,1),settings=homeSettings(c,b.propertyId),checkout=checkoutInstant(settings,b)
 const view:GapRecommendation={bookingId:b.id,propertyId:b.propertyId,night,end}
 let draft:PreparedPromotion
 try {
  need(home,'Save this home’s nightly booking rates to estimate a price.',409)
  need(p?.enabled,'Enable and approve this home’s promotions policy first',409)
  const baseCents=addedNightRent(home,night),costCents=settings.dispatch?.rateCents??0
  const price=promotionPrice(c,b,p,baseCents,costCents)
  view.estimate={amountCents:price.amountCents,costCents,providerFeeReserveCents:p.providerFeeReserveCents,netCents:price.netCents}
  const previous=(await offers(c)).filter(o=>o.bookingId===b.id&&o.bookingRevision===b.revision&&o.kind==='gap'&&o.target.end===end&&!o.restorePaused)
  const active=previous.some(o=>o.status==='checkout'||['draft','sent'].includes(o.status)&&Date.parse(o.expiresAt)>Date.parse(c.now))
  need(!active,'An offer for this night already exists in paid stay offers.',409)
  checkStayExtension(home,c.data,b,end)
  draft=prepareDraft(c,b,p,{
   kind:'gap', end, baseCents, costCents, expiresAt:new Date(checkout).toISOString(),
   title:'Extend your stay by one night', description:'Keep the same home and guest count for one additional night.',
  })
  await eligible(c,draft,p,readiness)
  view.revision=await sha(JSON.stringify([
   b.id,b.revision,home.revision,p.revision,settings.revision,draft.target,draft.expiresAt,
   draft.managementRevision,draft.consentBaseline,draft.guestId,draft.email,view.estimate,previous.map(o=>o.revision),
  ]))
 } catch(error) {
  if(!(error instanceof Error)||![400,409].includes(Number((error as Error & {status?:number}).status)))throw error
  view.reason=error.message
  return {view}
 }
 return {view,draft}
}

export async function gapRecommendations(db:D1Database,actor:Actor,data:Data,directHomes:DirectHome[],direct:DirectStay[],policies:PromotionPolicy[]) {
 if(actor.isAgent||!['owner','manager'].includes(actor.role)||!approvalGrants.every(grant=>hasAction(actor,grant)))return undefined
 const now=new Date(),end=now.getTime()+horizon
 const upcoming=data.bookings.filter(b=>{
  if(!isCandidate(b)||!permitsProperty(actor,b.propertyId))return false
  const checkout=checkoutInstant(homeSettings({data},b.propertyId),b)
  return checkout>now.getTime()&&checkout<=end
 }).sort((a,b)=>a.end.localeCompare(b.end))
 if(!upcoming.length)return []
 const c:Context={db,actor,before:data,data,queries:[],now:now.toISOString(),entityId:null}
 const readiness={direct,periodClosed:await accountingPeriodClosed(c)}
 const results:GapRecommendation[]=[]
 for(const b of upcoming) {
  const {view}=await assess(c,b,directHomes.find(h=>h.propertyId===b.propertyId),policies.find(p=>p.propertyId===b.propertyId),readiness)
  results.push(view)
 }
 return results
}

export async function approveGapRecommendation(c:Context,p:Record<string,unknown>,env:Bindings) {
 for(const grant of approvalGrants)requireAction(c.actor,grant)
 need(p.confirm==='yes','Approve this recommendation before creating a draft',409)
 const b=c.data.bookings.find(row=>row.id===p.bookingId)
 need(b&&isCandidate(b),'Original stay not found',404)
 requireProperty(c.actor,b.propertyId)
 const checkout=checkoutInstant(homeSettings(c,b.propertyId),b),now=Date.parse(c.now)
 need(checkout>now&&checkout<=now+horizon,'The recommendation is outside the 14-day window.',409)
 const home=(await homes(c.db)).find(h=>h.propertyId===b.propertyId)
 const {view,draft}=await assess(c,b,home,await policy(c,b.propertyId))
 need(draft&&view.revision,view.reason??'This recommendation is no longer eligible.',409)
 exact({revision:view.revision},p.revision)
 const saved=await saveDraft(c,{...draft,gapRecommendationRevision:view.revision},env)
 return {id:saved.id,status:saved.status}
}
