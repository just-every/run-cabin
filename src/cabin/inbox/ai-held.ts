import type { Bindings } from '../../auth.server'
import type { AiHold } from '../ai-hold'
import { mutateAi } from '../ai-hold'
import { completedStay } from '../guests/feedback-link'
import { type Context, type Data, type GuestMessage, newId } from '../model'
import { SYSTEM } from '../storage'
import { facts } from './render'
import { answered, attachControl, automaticReply } from './reply-policy'
import { templateDraft } from './templates'
// Guest questions while Cabin's own AI stands still (../ai-hold.ts). Each stays
// with a person as a draft that nothing sends by itself. aiHeld marks what the AI
// takes up when it goes on: 'draft' asks the model, 'reply' was answered by the
// model already and only has its saved policy checked again. Either happens once.
const LOST_MS = 3 * 60_000
/** The model was asked and no answer was saved: the run was cut off. Asking again could pay twice. */
const lost = (m: GuestMessage, now: number) => m.status === 'drafting' && !!m.aiCallAt && Date.parse(m.aiCallAt) < now - LOST_MS
const waitsToSend = (m: GuestMessage) => m.status === 'pending' && !!m.control?.automatic && m.send?.state !== 'uncertain'
/** The guest's question goes to a person, with the reply a template can give. */
export function templateInstead(c: Context, origin: string, m: GuestMessage, held?: GuestMessage['aiHeld']) {
 const b = c.data.bookings.find(r => r.id === m.bookingId), asked = c.data.messages.find(r => r.id === m.replyTo)
 const base = templateDraft(b ? facts(c.data, origin, b) : null, asked?.text ?? '')
 Object.assign(m, { source: 'template', status: 'draft', text: base.text, detail: base.detail, grounds: base.grounds, revision: newId() })
 delete m.aiCallAt; if (held) m.aiHeld = held; else delete m.aiHeld
}
/** An automatic reply that was ready to go waits for a person. */
export function holdReply(m: GuestMessage) {
 Object.assign(m, { status: 'draft', aiHeld: 'reply', detail: 'Written as an automatic reply from saved facts. It was not sent.', revision: newId() })
 m.control!.automatic = false
}
function takeUp(c: Context, origin: string, m: GuestMessage, ownerEmail: string) {
 const held = m.aiHeld, b = c.data.bookings.find(r => r.id === m.bookingId), ai = !!c.data.inbox.find(r => r.id === 'inbox')?.ai
 delete m.aiHeld
 // A person answered meanwhile, or the stay is over: the draft stays theirs.
 if (answered(c.data, m) || b && completedStay(c.data, b, Date.parse(c.now))) return
 if (held === 'reply') { const source = m.source; m.source = 'ai'; automaticReply(c, origin, m); if (m.status === 'draft') m.source = source; return }
 if (!ai) return
 const before = m.control
 attachControl(c, origin, m, ownerEmail)
 if (m.control && before) Object.assign(m.control, { dueAt: before.dueAt, ...(before.escalatedAt ? { escalatedAt: before.escalatedAt } : {}) })
 Object.assign(m, { source: 'ai', status: 'drafting', text: '', detail: null, grounds: [], revision: newId() })
}
const needs = (m: GuestMessage, hold: AiHold | null, now: number) => lost(m, now) || (hold ? m.status === 'drafting' && !m.aiCallAt || waitsToSend(m) : m.status === 'draft' && !!m.aiHeld)
/** Before anything is drafted or sent: hands waiting AI work to a person while it is held, and takes it up when it goes on. */
export async function followHold(env: Bindings, data: Data, now: AiHold | null) {
 if (!data.messages.some(m => needs(m, now, Date.now()))) return false
 await mutateAi(env, SYSTEM, now ? 'message.ai.held' : 'message.ai.resumed', (c, hold) => {
  for (const m of c.data.messages) if (needs(m, hold, Date.parse(c.now))) {
   if (m.status === 'drafting') { const cut = !!m.aiCallAt; templateInstead(c, env.AUTH_ORIGIN, m, cut ? undefined : 'draft'); if (cut) m.detail = ['Cabin asked its AI and does not know whether it answered. It does not ask again.', m.detail].filter(Boolean).join(' ') }
   else if (hold) holdReply(m)
   else takeUp(c, env.AUTH_ORIGIN, m, env.OWNER_EMAIL ?? '')
  }
 })
 return true
}
