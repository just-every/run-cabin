import type { Member, Property } from '../model'
import { reservationApiPath } from '../reservations/api'
import { badge, empty, field, form, h, hidden, select } from '../ui/shared'
import { reservationApiActions, type reservationApiCredentials } from './reservation-api'

export type ReservationApiCredentials = Awaited<ReturnType<typeof reservationApiCredentials>>

export function reservationApiPanel(properties:Property[],members:Member[],keys:ReservationApiCredentials,token?:string) {
 const issue=members.filter(m=>m.active).map(member=>{
  const homes=properties.filter(home=>reservationApiActions(member.scope,home.id).length)
  if(!homes.length)return ''
  return `<details><summary>Issue credential for ${h(member.name)}</summary>${
   form('reservationApi.issue','people',hidden('memberId',member.id)+select('propertyId','Home',homes.map(home=>[home.id,home.name]))+
    field('label','Credential label','text','','required maxlength="80"'),'Issue reservation credential')}</details>`
 }).join('')
 const entries=keys.map(key=>{
  const home=properties.find(p=>p.id===key.propertyId)
  const member=members.find(p=>p.id===key.memberId)
  const revoke=key.status==='Active'?form('reservationApi.revoke','people',hidden('id',key.id),'Revoke credential','class="danger"'):''
  return `<article class="record"><div class="record-title"><h3>${h(key.label)}</h3>${badge(key.status)}</div>
   <p>${h(member?.name??'Former team member')} · ${h(home?.name??'Removed home')} · Expires ${h(new Date(key.expiresAt).toISOString().slice(0,10))} UTC</p>
   ${home?`<p><code>${h(reservationApiPath+'/properties/'+home.id+'/reservations')}</code></p>`:''}${revoke}</article>`
 }).join('')
 return `<section class="panel" id="reservation-api"><h2>Reservation API credentials</h2>
  ${token?`<div class="notice"><strong>Copy this credential now. It is shown once.</strong><code class="token">${h(token)}</code></div>`:''}
  <p>Issue a 30-day credential for one home after the team member has signed in. It inherits their reservation read and create permissions for that home.</p>
  <p>Send <code>Authorization: Bearer &lt;credential&gt;</code> to the home’s endpoint below. Use GET to list reservations, or POST with a JSON body and an <code>Idempotency-Key</code> to create one.</p>
  <p><a href="https://run-cabin.com/docs/reservation-api">Reservation API guide</a></p>
  ${issue||empty('Grant a manager or reservation team member an individual home and a reservation action first.')}
  ${entries||empty('No reservation API credentials issued.')}</section>`
}
