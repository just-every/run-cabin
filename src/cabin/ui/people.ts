import { grantFields,grantEditor } from '../permissions/ui'
import { reservationApiPanel, type ReservationApiCredentials } from '../permissions/reservation-api-ui'
import { propertyEditor } from '../properties/ui'
import { cardFeeField, managementEditor } from '../properties/terms-ui'
import { canExportPropertyRegister, filterProperties } from '../properties/register'
import { h, heading, panel, form, field, hidden, empty, badge, owner } from './shared'
import { capacityForm } from '../dispatch/ui'
import { erasureEditor, privacyPanel } from './privacy'
import { cabinProfile } from '../profile'
import type { Property } from '../model'

function propertyFields(p?: Property) {
  const label = cabinProfile.propertyReferenceLabel
  return field('name', 'Property name', 'text', p?.name)
    + field('ownerName', 'Property owner name', 'text', p?.ownerName)
    + field('ownerEmail', 'Property owner email', 'email', p?.ownerEmail)
    + field('commissionPercent', 'Management commission (%)', 'number', p ? String(p.commissionBps / 100) : '15', 'min="0" max="100" step="0.01"')
    + (label ? `<label>${h(label)} (optional)<input name="registerReference" maxlength="80" value="${h(p?.registerReference)}"></label>` : '')
}

function propertyCard(s: any, p: Property) {
  const label = cabinProfile.propertyReferenceLabel
  const reference = label && p.registerReference ? `<p>${h(label)}: ${h(p.registerReference)}</p>` : ''
  const commission = p.commissionBps === undefined ? '' : `<p>Management commission: ${(p.commissionBps / 100).toFixed(2)}%</p>`
  const edit = owner(s) ? `<details><summary>Edit property</summary>${form('property.save', 'people', hidden('id', p.id) + hidden('revision', p.revision) + propertyFields(p), 'Save property changes')}</details>` : ''
  return `<article class="record"><h3>${h(p.name)}</h3><p>${h(p.ownerName)} · ${h(p.ownerEmail)}</p>${commission}${reference}${edit}${propertyEditor(s,p)}${owner(s)?managementEditor(s,p):''}${erasureEditor(s,'property',p)}</article>`
}

export function people(s: any, query = '', credentials:ReservationApiCredentials=[], token?:string, teamMail = true) {
  const properties = filterProperties(s.properties, query).map(p => propertyCard(s, p)).join('')
  const csv = '/api/cabin/properties.csv' + (query ? '?' + new URLSearchParams({ q: query }) : '')
  const download = canExportPropertyRegister(s.actor) ? `<a href="${h(csv)}">Download property CSV</a>` : ''
  const search = `<form method="get" action="/app/people" role="search"><label>Search properties<input type="search" name="q" maxlength="160" value="${h(query)}"></label><div class="actions"><button type="submit">Search</button>${query ? '<a href="/app/people">Clear search</a>' : ''}${download}</div></form>`
  const register = search + (properties || empty(query ? 'No properties match this search.' : 'No properties yet. Add your first home or open Move in.'))
  const members = s.members.map((m: any) => `<article class="record"><div class="record-title"><h3>${h(m.name)}</h3>${badge(m.active ? m.role : 'Inactive')}</div><p>${h(m.email)}</p>${owner(s)?grantEditor(s,m):''}${capacityForm(s, m)}${owner(s) && !m.active ? form('member.save','people',hidden('id',m.id)+hidden('revision',m.revision)+hidden('name',m.name)+hidden('email',m.email)+hidden('role',m.role)+hidden('active','true'),'Reactivate access','class="quiet"') : ''}${owner(s) && m.active ? form('member.invite','people',hidden('id',m.id),'Send sign-in invitation','class="quiet"') + form('member.save','people',hidden('id',m.id) + hidden('revision',m.revision) + hidden('name',m.name) + hidden('email',m.email) + hidden('role',m.role) + hidden('active','false'),'Deactivate access','class="danger"') : ''}${erasureEditor(s,'member',m)}</article>`).join('')
  const integration = owner(s) ? reservationApiPanel(s.properties,s.members,credentials,token) : ''
  return heading('Your portfolio','Properties & people',cabinProfile.propertyRegisterIntro ?? 'Keep owner details and commission rules with each home. Invite your team with property and action scopes. Rental ownership stays separate from installation administration.') + integration + `<div class="columns">${owner(s) ? panel('Add a property',form('property.save','people',propertyFields()+cardFeeField(),'Save property')) : panel('Property register','<p>The installation owner manages property details and commission terms.</p>')}${owner(s) ? panel('Add a team member',form('member.save','people',field('name','Name') + field('email','Email','email') + grantFields(s) + hidden('active','true'),'Save team member')) : panel('Team access','<p>The installation owner manages invitations and access. Cleaners can see only their own assignments and photographs.</p>')}</div>` + `<div class="columns">${panel('Properties',register)}${panel('People',(owner(s) && !teamMail ? '<p class="muted">Email from this Cabin does not reach your team, so sign-in invitations are not sent to them.</p>' : '') + (members ||empty('No team members yet.')))}</div>` + privacyPanel(s)
}
