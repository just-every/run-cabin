import type { Bindings } from '../../auth.server'
import { type Context, type Data, type GuestMessage, type Booking, need, text, integer, newId, property } from '../model'
import { load, mutate, SYSTEM } from '../storage'
import { homeSettings } from '../homes'
import { wall } from '../clock'
import { inboxSettings, stored, mailbox } from './settings'
import { facts } from './render'
import { messageKey } from './threads'
import { replySources } from './reply-sources'
export { replySources } from './reply-sources'

export const replyPolicy = (data: Pick<Data, 'inbox'>, propertyId: string | null) => inboxSettings(data).replyPolicies?.find(p => p.propertyId === propertyId)
/** Saved sources include live operational state; a changed source fences a waiting reply. */
export function policyCommand(c: Context, name: string, input: Record<string, unknown>) {
 if (name !== 'inbox.reply.policy') return undefined
 const home = property(c, input.propertyId), row = stored(c, input.revision)
 const from = text(input.from, 'reply hours start', 5), until = text(input.until, 'reply hours end', 5)
 need([from, until].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) && from < until, 'Choose a same-day reply window')
 const managerEmail = mailbox(input.managerEmail); need(managerEmail, 'Enter the responsible manager email')
 const old = row.replyPolicies?.find(p => p.propertyId === home.id)
 const title = String(input.instructionTitle ?? '').trim(), answer = String(input.instructionAnswer ?? '').trim()
 need(!!title === !!answer, 'Enter both an instruction title and its approved answer')
 const instructions = title ? [{ id: old?.instructions[0]?.id ?? newId(), title: text(title, 'instruction title', 100), answer: text(answer, 'approved instruction', 2000) }] : []
 const topics = ['checkin', 'checkout', 'instructions'].filter(t => input[t] === true || input[t] === 'on')
 const policy = { propertyId: home.id, revision: newId(), instructions, enabled: input.enabled === true || input.enabled === 'on', topics, minConfidence: integer(Number(input.minConfidence), 'Minimum confidence', 80, 100), from, until, replyMinutes: integer(Number(input.replyMinutes), 'Reply deadline minutes', 5, 1440), managerEmail, approvedBy: c.actor.id, authority:structuredClone(c.actor), approvedAt: c.now }
 need(!policy.enabled || topics.length, 'Choose at least one automatic reply topic')
 row.replyPolicies = [...(row.replyPolicies ?? []).filter(p => p.propertyId !== home.id), policy]
 return policy
}
export function attachControl(c: Context, origin: string, m: GuestMessage, ownerEmail = '') {
 const b = c.data.bookings.find(b => b.id === m.bookingId), p = replyPolicy(c.data, m.propertyId)
 if (!b || !(p?.managerEmail || ownerEmail)) return
 m.control = { topic: 'other', confidence: 0, needsHost: true, instructionId: null, baseline: JSON.stringify(replySources(c.data, origin, b)), assignedEmail: p?.managerEmail || ownerEmail, dueAt: new Date(Date.parse(c.now) + (p?.replyMinutes ?? 30) * 60_000).toISOString() }
}
/** The guest already has a reply to this question, or a person has written to them since. */
export function answered(data: Data, m: GuestMessage) {
 const asked = data.messages.findIndex(r => r.id === m.replyTo), key = messageKey(data, m)
 return data.messages.some((r, i) => i > asked && r.id !== m.id && r.direction === 'out' && r.source !== 'scheduled' && !!r.replyTo && (r.replyTo === m.replyTo || !r.control?.automatic) && (['pending', 'sending', 'sent', 'suppressed'].includes(r.status) || r.send?.state === 'uncertain') && messageKey(data, r) === key)
}
/** Automatic authority covers source-rendered facts only, never an AI-created promise. */
export function automaticStillAllowed(data: Data, origin: string, m: GuestMessage, now = Date.now()) {
 const control = m.control, b = data.bookings.find(b => b.id === m.bookingId), p = replyPolicy(data, m.propertyId)
 if (!control || !b || b.status !== 'confirmed' || b.guestErasedAt || !p?.enabled || control.needsHost || control.confidence < p.minConfidence || !p.topics.includes(control.topic) || answered(data, m)) return false
 const local = wall(now, homeSettings(data, b.propertyId).timeZone).slice(11)
 return local >= p.from && local < p.until && control.baseline === JSON.stringify(replySources(data, origin, b))
}
export function automaticReply(c: Context, origin: string, m: GuestMessage) {
 const control = m.control, b = c.data.bookings.find(b => b.id === m.bookingId), p = replyPolicy(c.data, m.propertyId)
 if (!control || !b || b.status !== 'confirmed' || b.guestErasedAt || !p?.enabled || m.source !== 'ai' || control.needsHost || control.confidence < p.minConfidence || !p.topics.includes(control.topic) || answered(c.data, m)) return
 const latest = c.data.messages.find(r => r.id === m.replyTo)
 if (!latest || /\b(early|earlier|late|later|refund|discount|credit|cancel|safe\w*|emergency|relocat\w*|spend|compensat\w*|before|after|instead|change)\b/i.test(latest.text)) return
 const local = wall(Date.parse(c.now), homeSettings(c, b.propertyId).timeZone).slice(11)
 if (local < p.from || local >= p.until || control.baseline !== JSON.stringify(replySources(c.data, origin, b))) return
 const f = facts(c.data, origin, b)
 const answer = control.topic === 'checkin' ? `Check-in at ${f.home} is ${f.checkin}. Address: ${f.address}. Your stay page: ${f.stay_link}` : control.topic === 'checkout' ? `Check-out from ${f.home} is ${f.checkout}.` : p.instructions.find(i => i.id === control.instructionId)?.answer
 if (!answer) return
 m.text = `Hi ${f.guest},\n\n${answer}`
 control.automatic = true
 m.status = 'pending'; m.sentBy = p.approvedBy;m.authority=p.authority; m.revision = newId()
 const approval = { id: newId(), kind: 'automatic-reply', recordId: m.id, revision: m.revision, actorId: p.approvedBy, at: c.now }
 c.data.approvals.push(approval); m.approvalId = approval.id; m.detail = 'Automatic reply within the saved property policy; rendered from approved sources.'
}
export async function escalateReplies(env: Bindings) {
 const data = await load(env.DB)
 const pending = data.messages.filter(m => m.status === 'draft' && m.control && !m.control.escalatedAt && (m.aiHeld || m.control.needsHost || m.control.confidence < (replyPolicy(data, m.propertyId)?.minConfidence ?? 80) || Date.parse(m.control.dueAt) <= Date.now()))
 if (!pending.length) return
 await mutate(env.DB, SYSTEM, 'inbox.reply.escalated', c => {
  for (const old of pending) {
   const m = c.data.messages.find(m => m.id === old.id)
   if (!m?.control || m.status !== 'draft' || m.control.escalatedAt) continue
   m.control.escalatedAt = c.now; m.revision = newId()
   c.data.notices.push({ id: newId(), revision: newId(), propertyId: m.propertyId ?? '', memberId: '', email: m.control.assignedEmail, kind: 'inbox', recordId: m.id, subject: 'Guest reply needs your decision', text: `A guest reply needs your decision in Cabin. ${m.aiHeld ? 'Cabin’s own AI stands still, so no reply goes out by itself.' : m.control.needsHost ? 'The question is uncertain or needs separate authority.' : 'The reply deadline has passed.'} Nothing was sent. Open the guest inbox to review the sources and draft.`, status: 'pending', detail: null, createdAt: c.now, sentAt: null })
  }
 })
}
