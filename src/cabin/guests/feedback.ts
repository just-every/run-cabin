import type { Bindings } from '../../auth.server'
import { lifecycleRecipient } from '../inbox/lifecycle-policy'
import { openGuestIssue } from '../issues/records'
import { need, newId, type Actor, type Data } from '../model'
import { deliverNotices } from '../notify'
import { portalShell } from '../portal/shell'
import { bodyBytes } from '../request-body'
import { load, mutate, RECORDS_CHANGED } from '../storage'
import { h } from '../ui/shared'
import { completedStay, feedbackExpired, verifyFeedbackLink } from './feedback-link'

const unavailable = 'This feedback link is unavailable. Contact your host if you would like to share feedback.'
const commentLimit = 2000

async function requestFor(env: Bindings, data: Data, id: string, signature: Uint8Array<ArrayBuffer>, now: number) {
 const message = data.messages.find(m => m.id === id && m.source === 'scheduled' && m.direction === 'out' && m.status === 'sent' && m.feedbackLinkIssued)
 const row = message && data.scheduled.find(r => r.id === message.scheduledId && r.rule === 'review' && r.status === 'sent' && r.messageId === id)
 const booking = row && data.bookings.find(b => b.id === row.bookingId && b.id === message.bookingId && b.propertyId === row.propertyId && b.propertyId === message.propertyId)
 const home = booking && data.properties.find(p => p.id === booking.propertyId)
 need(message && row && booking && home && completedStay(data, booking, now), unavailable, 404)
 const recipient = await lifecycleRecipient(env.DB, booking)
 need(await verifyFeedbackLink(env, recipient, message, signature), unavailable, 404)
 need(!feedbackExpired(message, now), 'This feedback link has expired. Contact your host if you would like to share feedback.', 410)
 return { row, booking, home }
}

function feedbackPage(home: string, submitted: boolean, error?: { message: string; status: number }, values?: { rating: string | null; comment: string }) {
 const ratings = ['Very poor', 'Poor', 'Fair', 'Good', 'Excellent']
 const form = `<p>Your rating and comment are shared privately with your host team.</p><form method="post">
 <label>How was your stay?<select name="rating" required><option value="">Choose a rating</option>${ratings.map((label, n) => `<option value="${n + 1}"${values?.rating === String(n + 1) ? ' selected' : ''}>${n + 1} · ${label}</option>`).join('')}</select></label>
 <label>Private comment (optional)<textarea name="comment" rows="5" maxlength="${commentLimit}">\n${h(values?.comment ?? '')}</textarea></label>
 <button type="submit">Send private feedback</button></form>`
 return portalShell(home, `<section class="panel"><h1>Private stay feedback</h1>${error ? `<p class="notice error" role="alert">${h(error.message)}</p>` : ''}${submitted ? '<p role="status">Thank you. Your private feedback was recorded.</p>' : form}</section>`, error?.status)
}

export async function stayFeedbackResponse(request: Request, env: Bindings) {
 const url = new URL(request.url)
 const match = /^\/stay-feedback\/([a-f0-9-]{36})\/([a-f0-9]{64})$/.exec(url.pathname)
 let home: string | undefined
 let values: { rating: string | null; comment: string } | undefined
 try {
  need(url.origin === env.AUTH_ORIGIN && (!request.headers.has('host') || request.headers.get('host') === url.host), unavailable, 404)
  need(request.method === 'GET' || request.method === 'POST', 'Method not allowed', 405)
  if (request.method === 'POST') need(request.headers.get('origin') === env.AUTH_ORIGIN && request.headers.get('sec-fetch-site') !== 'cross-site', 'Open the feedback page before submitting.', 403)
  need(match, unavailable, 404)
  const [, id, hex] = match, signature = Uint8Array.from(hex.match(/../g)!, byte => parseInt(byte, 16))
  need(await env.DB.prepare("SELECT 1 FROM cb_records WHERE id=? AND kind='messages' AND json_extract(data,'$.status')='sent' AND json_extract(data,'$.feedbackLinkIssued')=1").bind(id).first(), unavailable, 404)
  const entry = await requestFor(env, await load(env.DB), id, signature, Date.now())
  home = entry.home.name
  if (request.method === 'GET' || entry.row.feedback) return feedbackPage(home, !!entry.row.feedback)

  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  need(type === 'application/x-www-form-urlencoded', 'Submit feedback using this form.', 415)
  const form = new URLSearchParams(new TextDecoder().decode(await bodyBytes(request, 25_000)))
  values = { rating: form.get('rating'), comment: form.get('comment') ?? '' }
  const { rating: score } = values
  const comment = values.comment.trim()
  need(score && /^[1-5]$/.test(score) && form.getAll('rating').length === 1, 'Choose a rating from 1 to 5.')
  need(form.getAll('comment').length <= 1 && comment.length <= commentLimit, `Use a comment up to ${commentLimit} characters.`)
  const rating = Number(score), guest: Actor = { id: 'guest:' + entry.booking.id, email: '', role: 'system', operatorVersion: 0, isAgent: false }

  // If another request wins the version guard, reload and acknowledge its saved response.
  for (let attempt = 0; ; attempt++) {
   try {
    const opened = await mutate(env.DB, guest, 'guest.feedback.submit', async c => {
     const { row, booking } = await requestFor(env, c.data, id, signature, Date.parse(c.now))
     if (row.feedback) return false
     row.feedback = { rating, comment, submittedAt: c.now }
     row.revision = newId()
     c.entityId = row.id
     if (rating > 2) return false
     const reason = `Private post-stay feedback · ${rating}/5${comment ? '\n\n' + comment : ''}`
     openGuestIssue(c, booking, reason, 'feedback', env.OWNER_EMAIL, undefined, id)
     return true
    }, () => false)
    if (opened) await deliverNotices(env).catch(() => console.error('Cabin feedback notice delivery failed'))
    return feedbackPage(home, true)
   } catch (error) {
    if ((error as Error).message !== RECORDS_CHANGED) throw error
    const current = await requestFor(env, await load(env.DB), id, signature, Date.now())
    if (current.row.feedback) return feedbackPage(home, true)
    if (attempt >= 2) throw error
   }
  }
 } catch (error) {
  const { status, message } = error as { status?: number; message: string }
  if (!status) throw error
  if (home && [400, 409, 413, 415].includes(status)) return feedbackPage(home, false, { message, status }, values)
  return portalShell('Cabin', `<section class="panel"><h1>Private stay feedback</h1><p role="alert">${h(message)}</p></section>`, status)
 }
}
