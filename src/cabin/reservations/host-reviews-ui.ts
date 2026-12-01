import { timeLabel } from '../direct/presentation'
import type { Actor, Booking, Property } from '../model'
import { hasAction } from '../permissions/policy'
import { stayLabel } from '../ui/calendar-items'
import { empty, form, h, hidden, panel } from '../ui/shared'
import { maxDelayHours, ratingFields, reviewTextLimit, type HostReviewPolicy, type hostReviewQueue } from './host-reviews'

type Entry = ReturnType<typeof hostReviewQueue>[number]
type ReviewPage = { actor: Actor; bookings: Booking[]; properties: Property[]; hostReviews: Entry[]; hostReviewPolicies: HostReviewPolicy[] }

function reviewFields(value?: HostReviewPolicy['template'], copy = false) {
 const field = (name: 'publicReview' | 'privateNote', label: string, required: boolean) =>
  `<label>${label}<textarea name="${name}" rows="3" maxlength="${reviewTextLimit}"${required ? ' required' : ''}>${h(value?.[name] ?? '')}</textarea></label>`
   + (copy ? `<button type="button" class="quiet" data-copy-review="${name}">Copy ${label.toLowerCase()}</button>` : '')
 const ratings = ratingFields.map(([key, label]) => `<label>${label} stars<select name="${key}">${[1, 2, 3, 4, 5].map(n =>
  `<option value="${n}"${(value?.[key] ?? 5) === n ? ' selected' : ''}>${n} of 5</option>`).join('')}</select></label>`).join('')
 return field('publicReview', 'Public review', true) + field('privateNote', 'Private note', false) + `<div class="pair">${ratings}</div>`
  + (copy ? '<p role="status" data-review-copy-status></p>' : '')
}

function settings(s: ReviewPage) {
 if (!hasAction(s.actor, 'hostReview.configure')) return ''
 const policies = s.properties.map(home => {
  const policy = s.hostReviewPolicies.find(p => p.propertyId === home.id)
  const fields = hidden('propertyId', home.id) + hidden('revision', policy?.revision ?? '')
   + `<label class="check"><input type="checkbox" name="enabled" value="yes"${policy?.enabled ? ' checked' : ''}> Prepare drafts automatically</label>`
   + `<label>Hours after checkout<input name="delayHours" type="number" value="${policy?.delayHours ?? 24}" min="0" max="${maxDelayHours}" step="1" required></label>`
   + reviewFields(policy?.template)
  return `<details><summary>${h(home.name)} · ${policy?.enabled ? 'Enabled' : 'Off'}</summary>${form('hostReview.configure', 'reservations', fields, 'Approve template and save settings')}</details>`
 }).join('')
 return `<details><summary>Review templates and timing</summary>${policies}</details>`
}

function card(s: ReviewPage, row: Entry, booking: Booking, home: Property) {
 const time = (value: string) => `<time datetime="${h(value)}">${h(timeLabel(value, row.timeZone))}</time>`
 const status = row.reviewedAt ? 'Recorded as reviewed' : row.expired ? 'Review window closed' : row.paused ? 'Preparation paused'
  : row.draft ? 'Draft ready' : !row.checkedOut ? 'Awaiting checkout' : row.dueAt ? 'Awaiting preparation' : 'Automatic preparation off'
 const hiddenFields = hidden('bookingId', row.bookingId) + hidden('bookingRevision', row.bookingRevision) + hidden('revision', row.revision)
 const action = (name: string, label: string, fields = '') => !row.restored && hasAction(s.actor, name)
  ? form(name, 'reservations', hiddenFields + fields, label) : ''
 const toggle = row.expired || row.reviewedAt ? '' : row.paused ? action('hostReview.resume', 'Resume preparation') : action('hostReview.pause', 'Pause preparation')
 const edit = !row.reviewedAt && !row.expired && row.checkedOut && (row.draft || row.paused)
  ? action('hostReview.edit', 'Save draft', reviewFields(row.draft, true)) : ''
 const readOnly = row.draft && !edit ? `<p>${h(row.draft.publicReview)}</p>${row.draft.privateNote ? `<p>Private note · ${h(row.draft.privateNote)}</p>` : ''}
  <p>${ratingFields.map(([key, label]) => `${label} ${row.draft![key]} of 5`).join(' · ')}</p>` : ''
 const record = row.checkedOut && !row.reviewedAt ? action('hostReview.reviewed', 'Record as already reviewed') : ''
 const timing = row.reviewedAt ? `<p>Recorded ${time(row.reviewedAt)}</p>` : row.dueAt && !row.paused && !row.draft && !row.expired ? `<p>Preparation scheduled for ${time(row.dueAt)}</p>` : ''
 return `<article class="record" id="${h(row.id)}"><h3>${h(stayLabel(booking))} · ${h(home.name)}</h3>
  <p><a href="/app/calendar?reservation=${encodeURIComponent(booking.id)}">Reservation</a>${booking.channelAccountName ? ` · ${h(booking.channelAccountName)}` : ''}</p>
  <p><strong>${status}</strong> · Airbnb review deadline ${time(row.deadline)}</p>${row.restored ? '<p>Restored history · reservation service paused</p>' : ''}${timing}${edit}${readOnly}<div class="actions">${toggle}${record}</div></article>`
}

export function hostReviewsPanel(s: ReviewPage) {
 const bookings = new Map(s.bookings.map(b => [b.id, b])), homes = new Map(s.properties.map(p => [p.id, p]))
 const open: string[] = [], closed: string[] = []
 for (const row of s.hostReviews) {
  const booking = bookings.get(row.bookingId), home = homes.get(row.propertyId)
  if (booking && home) (row.reviewedAt || row.expired || row.restored ? closed : open).push(card(s, row, booking, home))
 }
 return panel('Airbnb host review queue', '<p>Copy the draft into Airbnb, set the star ratings there, and record the review here after submitting it.</p>'
  + settings(s) + (open.join('') || empty('No Airbnb stays in the review queue.'))
  + (closed.length ? `<details><summary>Review history</summary>${closed.reverse().join('')}</details>` : ''))
}
