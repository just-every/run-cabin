import type { State } from '../model'
import type { Inquiry, InquiryScreeningRules } from './inquiries'
import { h, field, form, hidden, panel, empty, owner, propertyName } from '../ui/shared'
import { channelName } from '../inventory'

const verificationChoices = [
 ['unknown', 'Unknown or unavailable'], ['verified', 'Verified in the source'], ['unverified', 'Unverified in the source'],
]
function verificationField(q:Inquiry){
 return `<label>Guest verification in the source<select name="guestVerification">${verificationChoices.map(([value,label])=>
  `<option value="${value}"${value===(q.guestVerification??'unknown')?' selected':''}>${label}</option>`
 ).join('')}</select></label>`
}

export function inquiryScreeningSettings(s:State){
 if(!owner(s))return ''
 const rows=s.properties.map(home=>{
  const rules=s.inquiryScreeningRules.find(row=>row.propertyId===home.id)
  const number=(name:string,label:string,value:number,min:number,max:number)=>field(name,label,'number',String(value),`min="${min}" max="${max}"`)
  const fields=hidden('propertyId',home.id)+hidden('revision',rules?.revision??'')+
   `<label class="check"><input type="checkbox" name="enabled" value="yes"${rules?.enabled?' checked':''}> Screen inquiries for this listing</label>
    <div class="pair">${number('minNights','Minimum nights',rules?.minNights??1,1,365)}${number('maxNights','Maximum nights',rules?.maxNights??365,1,365)}</div>
    <div class="pair">${number('maxGuests','Maximum guests',rules?.maxGuests??1,1,1000)}${number('minLeadDays','Minimum lead time (days)',rules?.minLeadDays??0,0,730)}</div>`
  return `<details><summary>${h(home.name)} · ${rules?.enabled?'On':'Off'}</summary>${form('inquiry.screening.save','reservations',fields,'Save screening rules')}</details>`
 }).join('')
 return `<section class="panel" id="inquiry-screening"><h2>Inquiry pre-approval screening</h2><p>Set stay length, guest count and lead time for each listing. Screening also checks guest verification and availability.</p>${rows}</section>`
}

function screeningResult(s:State,q:Inquiry,rules:InquiryScreeningRules|undefined,threadId:string){
 const result=q.screening
 const current=rules?.enabled&&rules.revision===result?.ruleRevision
  &&(result.outcome!=='qualifies'||q.deadlineStage!=='elapsed')
 const row=s.threadCases.find(row=>row.id===threadId)
 const assignee=s.members.find(member=>member.id===row?.assigneeId)
 const followup=result?.outcome==='staff_review'&&row&&row.status!=='answered'
  ? `<p>Follow-up ${row.status==='accepted'?'accepted by':'assigned to'} ${h(row.acceptedByName??assignee?.name??'the inbox team')}.</p>` : ''
 const heading=result?.outcome==='qualifies'?'Qualifies for pre-approval':'Needs staff review'
 const summary=result?`<p><strong>${current?heading:`Previous screening: ${heading}`}</strong> · ${h(result.reason)}</p>
  <p class="muted">Checked <time datetime="${h(result.checkedAt)}">${h(result.checkedAt)}</time></p>${followup}`
  :rules?.enabled?'<p>Awaiting pre-approval screening.</p>':''
 const screen=owner(s)&&rules?.enabled?form('inquiry.screen','inbox?thread='+encodeURIComponent(threadId),
  hidden('id',q.id)+hidden('revision',q.revision)+verificationField(q),result?'Check again':'Screen inquiry'):''
 const settings=owner(s)&&!rules?.enabled?'<p><a href="/app/reservations#inquiry-screening">Configure pre-approval screening</a></p>':''
 return summary+screen+settings
}

export function inquiriesPanel(s:State,threadId?:string){
 const list=s.inquiries.filter(q=>q.status!=='erased'&&(!threadId||q.threadId===threadId))
 if(threadId&&!list.length)return ''
 const cards=list.map(q=>{
  const rules=s.inquiryScreeningRules.find(row=>row.propertyId===q.propertyId)
  const review=q.status==='needs_review'&&owner(s)&&!q.restorePaused?form('inquiry.review','reservations',
   hidden('id',q.id)+hidden('revision',q.revision)+
   '<label>Source thread identity<input name="sourceThreadId" required autocomplete="off"></label>'+
   (rules?.enabled?verificationField(q):'')+
   '<label class="check"><input type="checkbox" name="confirm" value="yes" required> I reviewed this exact source thread and guest identity</label>',
   'Review inquiry identity'):''
  const erase=owner(s)?`<details><summary>Erase inquiry identity</summary>${form('inquiry.erase','reservations',
   hidden('id',q.id)+hidden('revision',q.revision)+
   '<p>Previous downloaded archives need the later erasure journal to prevent restoring these details.</p><label class="check"><input type="checkbox" name="confirm" value="yes" required> Erase every inquiry in this source conversation</label>',
   'Erase inquiry','class="danger"')}</details>`:''
  return `<article class="record" id="${h(q.id)}">
   <h3>${h(q.guestName)} · ${h(channelName(q.channel))}</h3>
   <p><strong>${q.status==='needs_review'?'Awaiting source identity review':'Inquiry'}</strong> · ${h(propertyName(s,q.propertyId))}</p>
   <p>${h(q.start)} to ${h(q.end)} · ${q.guests} guests · ${q.currency} ${q.quoteCents===undefined?'quote restricted':(q.quoteCents/100).toFixed(2)}</p>
   <p>Source deadline: <time datetime="${h(q.deadline)}">${h(q.deadline)}</time></p>
   <p class="${q.deadlineStage==='elapsed'?'reason':'muted'}">${q.restorePaused?'Restored history is inactive. ':''}${q.deadlineStage==='elapsed'?'Deadline elapsed locally. ':q.deadlineStage==='approaching'?'Deadline approaching. ':''}Channel outcome unresolved. No inventory held.</p>
   <p><a href="${h(q.sourceUrl)}" target="_blank" rel="noreferrer">Open source conversation</a> · Source inquiry ${h(q.sourceId)} · Thread ${h(q.sourceThreadId)}</p>
   ${threadId&&!q.restorePaused?screeningResult(s,q,rules,threadId):''}
   ${q.threadId&&!threadId?`<p><a href="/app/inbox?thread=${h(q.threadId)}">Open reviewed inbox thread</a></p>`:''}
   ${review}${erase}
  </article>`
 }).join('')
 return panel('Source inquiries',cards||empty('Reviewed source inquiries appear here without reserving nights.'))
}
