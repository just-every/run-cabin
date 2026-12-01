import type { Context, Data } from '../../model'
import { need, newId } from '../../model'
import { threads } from '../threads'
import { dueAt, ensureCase, notifyMember } from './cases'
import { activeManager, teamSettings } from './settings'
import type { Inquiry } from '../../reservations/inquiries'
export function inboxManager(data:Data,id:string|null,propertyId:string){
 const member=activeManager(data,id),scope=member?.scope
 if(!scope||((scope.propertyIds.includes('*')||scope.propertyIds.includes(propertyId))&&(scope.actions.includes('*')||scope.actions.includes('inbox:read'))))return member
}
/** Reuse the inbox case and its routing when screening needs a person's decision. */
export function inquiryFollowup(c:Context,q:Inquiry,reopen:boolean){
 const t=threads(c.data).find(t=>t.id===q.threadId)
 need(t,'The reviewed inquiry has no active conversation',409)
 const team=teamSettings(c.data),row=ensureCase(c,t),assigned=inboxManager(c.data,row.assigneeId,q.propertyId)
 const to=assigned??inboxManager(c.data,team.escalationMemberId,q.propertyId)
 need(to,'Configure an accountable inbox escalation manager for this home in Settings first',409)
 if(!reopen&&assigned)return
 Object.assign(row,{propertyId:q.propertyId,status:'open',assigneeId:to.id,route:'Inquiry pre-approval screening',acceptedAt:null,acceptedByName:null})
 row.waitingSince??=c.now
 row.dueAt=dueAt(row,team)
}
const rank={pending:0,approaching:1,elapsed:2}
const stage=(q:Inquiry,now:number,minutes:number)=>now>=Date.parse(q.deadline)?'elapsed':now>=Date.parse(q.deadline)-minutes*60000?'approaching':'pending'
export function inquiryDeadlinesDue(data:Data,now:number){const team=teamSettings(data);return data.inquiries.some(q=>q.status==='inquiry'&&!q.restorePaused&&rank[stage(q,now,team.urgentMinutes)]>rank[q.deadlineStage])}
/** A local clock never confirms provider expiry. Each deadline stage reopens accountable native follow-up once. */
export function syncInquiryDeadlines(c:Context){
 const team=teamSettings(c.data),now=Date.parse(c.now)
 for(const q of c.data.inquiries){
  if(q.status!=='inquiry'||q.restorePaused)continue
  const next=stage(q,now,team.urgentMinutes)
  if(rank[next]<=rank[q.deadlineStage])continue
  const t=threads(c.data).find(t=>t.id===q.threadId),to=inboxManager(c.data,team.escalationMemberId,q.propertyId)
  if(!t||!to)continue
  const row=ensureCase(c,t)
  Object.assign(row,{status:'open',urgency:'urgent',assigneeId:to.id,route:'Source inquiry deadline',acceptedAt:null,acceptedByName:null,dueAt:new Date(now+team.repeatMinutes*60000).toISOString()})
  row.escalations.push({at:c.now,toId:to.id,toName:to.name})
  notifyMember(c,row,t,to.id,`Inquiry deadline ${next}: ${q.guestName}`,`Source inquiry ${q.sourceId} for ${q.start} to ${q.end}, ${q.guests} guests, USD ${(q.quoteCents/100).toFixed(2)}. Source deadline ${q.deadline}. ${next==='elapsed'?'The deadline has elapsed locally.':'The deadline is approaching.'} Channel outcome remains unresolved. Open the source thread and reconcile there; Cabin has sent no channel decision.`)
  q.deadlineStage=next;q.revision=newId()
 }
}
