import { homeSettings } from '../homes'
import { exact, integer, manager, need, newId, property, text, type Booking, type Context, type Data } from '../model'
import { requireAction, requireProperty } from '../permissions/policy'
import { mutate, SYSTEM } from '../storage'
import { checkoutInstant } from '../turnover-window'

const HOUR = 60 * 60 * 1000
const WINDOW_HOURS = 14 * 24
export const maxDelayHours = WINDOW_HOURS - 1
export const ratingFields = [['cleanliness', 'Cleanliness'], ['communication', 'Communication'], ['houseRules', 'House rules']] as const
export const reviewTextLimit = 1000

interface ReviewText {
 publicReview: string
 privateNote: string
 cleanliness: number
 communication: number
 houseRules: number
}

export interface HostReviewPolicy {
 id: string
 revision: string
 propertyId: string
 enabled: boolean
 delayHours: number
 template: ReviewText
 approvedAt: string
 approvedBy: string
}

export interface HostReview {
 id: string
 revision: string
 propertyId: string
 bookingId: string
 pausedAt?: string
 reviewedAt?: string
 reviewedBy?: string
 draft?: ReviewText & { preparedAt: string; templateRevision?: string }
}

type ReviewData = Pick<Data, 'bookings' | 'homeSettings' | 'hostReviewPolicies' | 'hostReviews'>

function isReviewable(b: Booking) {
 return b.channel === 'airbnb' && b.status === 'confirmed' && !b.cancelled && (b.kind ?? 'stay') === 'stay'
  && !b.guestErasedAt && !b.lifecycle?.outcome
}

function reviewEntries(data: ReviewData) {
 const policies = new Map(data.hostReviewPolicies.map(p => [p.propertyId, p]))
 const reviews = new Map(data.hostReviews.map(r => [r.bookingId, r]))
 return data.bookings.filter(isReviewable).map(booking => {
  const home = homeSettings(data, booking.propertyId)
  const checkout = checkoutInstant(home, booking)
  const policy = policies.get(booking.propertyId)
  return { booking, checkout, deadline: checkout + WINDOW_HOURS * HOUR, timeZone: home.timeZone, policy, review: reviews.get(booking.id) }
 })
}

export function hostReviewQueue(data: ReviewData, now: number) {
 return reviewEntries(data).filter(r => r.review || (!r.booking.restorePaused && now < r.deadline)).map(r => {
  const { booking, checkout, deadline, timeZone, policy, review } = r
  const restored = !!booking.restorePaused
  const due = !restored && policy?.enabled ? checkout + policy.delayHours * HOUR : null
  const open = now >= checkout && now < deadline
  return {
   id: review?.id ?? `host-review:${booking.id}`, propertyId: booking.propertyId, bookingId: booking.id,
   bookingRevision: booking.revision, revision: review?.revision ?? '', timeZone,
   deadline: new Date(deadline).toISOString(), dueAt: due === null ? null : new Date(due).toISOString(),
   reviewedAt: review?.reviewedAt, paused: !!review?.pausedAt, expired: now >= deadline, checkedOut: now >= checkout, restored,
   draft: restored || (open && !review?.reviewedAt) ? review?.draft : undefined,
  }
 }).sort((a, b) => a.deadline.localeCompare(b.deadline))
}

function reviewText(input: Record<string, unknown>): ReviewText {
 const stars = (field: typeof ratingFields[number][0], label: string) => reviewNumber(input[field], `${label} stars`, 1, 5)
 const note = typeof input.privateNote === 'string' ? input.privateNote.trim() : input.privateNote
 return {
  publicReview: text(input.publicReview, 'public review', reviewTextLimit),
  privateNote: note === undefined || note === '' ? '' : text(note, 'private note', reviewTextLimit),
  cleanliness: stars('cleanliness', 'Cleanliness'), communication: stars('communication', 'Communication'), houseRules: stars('houseRules', 'House rules'),
 }
}

function reviewNumber(value: unknown, label: string, min: number, max: number) {
 return integer(typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value, label, min, max)
}

const actions = ['hostReview.configure', 'hostReview.pause', 'hostReview.resume', 'hostReview.edit', 'hostReview.reviewed']

export function hostReviewCommand(c: Context, name: string, input: Record<string, unknown>) {
 if (!actions.includes(name)) return undefined
 manager(c.actor)
 requireAction(c.actor, name)
 if (name === 'hostReview.configure') {
  const home = property(c, input.propertyId)
  requireProperty(c.actor, home.id)
  const prior = c.data.hostReviewPolicies.find(p => p.propertyId === home.id)
  exact({ revision: prior?.revision ?? '' }, input.revision)
  const policy: HostReviewPolicy = {
   id: `host-review-policy:${home.id}`, revision: newId(), propertyId: home.id, enabled: input.enabled === true || input.enabled === 'yes',
   delayHours: reviewNumber(input.delayHours, 'Preparation delay in hours', 0, maxDelayHours),
   template: reviewText(input), approvedBy: c.actor.id, approvedAt: c.now,
  }
  if (prior) Object.assign(prior, policy); else c.data.hostReviewPolicies.push(policy)
  c.entityId = policy.id
  return policy
 }

 const booking = c.data.bookings.find(b => b.id === input.bookingId)
 need(booking && isReviewable(booking) && !booking.restorePaused, 'Airbnb stay not found', 404)
 requireProperty(c.actor, booking.propertyId)
 exact(booking, input.bookingRevision)
 const index = c.data.hostReviews.findIndex(r => r.bookingId === booking.id)
 const prior = c.data.hostReviews[index]
 exact({ revision: prior?.revision ?? '' }, input.revision)
 need(!prior?.reviewedAt, 'Staff already recorded a review for this stay', 409)
 const now = Date.parse(c.now), checkout = checkoutInstant(homeSettings(c, booking.propertyId), booking)
 const open = now >= checkout && now < checkout + WINDOW_HOURS * HOUR
 const row: HostReview = { ...prior, id: `host-review:${booking.id}`, revision: newId(), propertyId: booking.propertyId, bookingId: booking.id }
 if (name === 'hostReview.reviewed') {
  need(now >= checkout, 'Record a review after checkout', 409)
  row.reviewedAt = c.now
  row.reviewedBy = c.actor.id
 } else {
  need(now < checkout + WINDOW_HOURS * HOUR, 'The Airbnb review window has closed', 409)
  if (name === 'hostReview.pause') {
   need(!row.pausedAt, 'Preparation is already paused', 409)
   row.pausedAt = c.now
  }
  if (name === 'hostReview.resume') {
   need(row.pausedAt, 'Preparation is already active for this stay', 409)
   delete row.pausedAt
  }
  if (name === 'hostReview.edit') {
   need(open && (row.draft || row.pausedAt), 'Wait for a draft or pause preparation to write a review', 409)
   row.draft = { ...row.draft, ...reviewText(input), preparedAt: row.draft?.preparedAt ?? c.now }
  }
 }
 if (prior) c.data.hostReviews[index] = row
 else c.data.hostReviews.push(row)
 c.entityId = row.id
 return row
}

/** Keep staff decisions with the stay. Draft text may include details about the previous home. */
export function moveHostReviews(c: Context) {
 if (!c.data.hostReviews.length) return
 const bookings = new Map(c.data.bookings.map(b => [b.id, b]))
 for (const row of c.data.hostReviews) {
  const booking = bookings.get(row.bookingId)
  if (booking && booking.propertyId !== row.propertyId) {
   row.propertyId = booking.propertyId
   delete row.draft
   row.revision = newId()
  }
 }
}

function dueReviews(data: ReviewData, now: number) {
 if (!data.hostReviewPolicies.some(p => p.enabled)) return []
 return reviewEntries(data).flatMap(({ booking, policy, checkout, deadline, review }) => {
  if (booking.restorePaused || !policy?.enabled || now < checkout + policy.delayHours * HOUR || now >= deadline || review?.draft || review?.pausedAt || review?.reviewedAt) return []
  return [{ booking, policy, review }]
 })
}

export async function prepareHostReviews(db: D1Database, data: ReviewData) {
 if (!dueReviews(data, Date.now()).length) return
 await mutate(db, SYSTEM, 'hostReview.prepare', c => {
  const due = dueReviews(c.data, Date.parse(c.now))
  for (const { booking, policy, review } of due) {
   const row: HostReview = {
    id: `host-review:${booking.id}`, revision: newId(), propertyId: booking.propertyId, bookingId: booking.id,
    draft: { ...policy.template, preparedAt: c.now, templateRevision: policy.revision },
   }
   if (review) Object.assign(review, row); else c.data.hostReviews.push(row)
  }
  return due.length
 }, count => count > 0)
}
