import type { DirectHome } from '../direct/types'
import type { Actor } from '../model'
import { hasAction } from '../permissions/policy'
import { field, form, h, hidden, money } from '../ui/shared'
import { plannedAmount, rateIssue, savedNightlyRate, type RatePlan } from './planner'

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dollars = (cents: number) => (cents / 100).toFixed(2)

function rateCalendar(plan: RatePlan, compareHome?: DirectHome) {
  const months = new Map<string, string[]>()
  for (const date of Object.keys(plan.nights).sort()) {
    const month = date.slice(0, 7)
    if (!months.has(month)) months.set(month, [])
    months.get(month)!.push(date)
  }
  return [...months].map(([month, dates], index) => {
    const first = new Date(month + '-01T00:00:00Z')
    const offset = first.getUTCDay()
    const days = new Map(dates.map(date => [Number(date.slice(-2)), date]))
    const issues = dates.filter(date => rateIssue(plan, plan.nights[date])).length
    const monthName = monthFormat.format(first)
    const rows = Array.from({ length: Math.ceil((offset + Math.max(...days.keys())) / 7) }, (_, week) =>
      '<tr>' + weekdays.map((_, column) => {
        const date = days.get(week * 7 + column - offset + 1)
        if (!date) return '<td></td>'
        const night = plan.nights[date]
        const issue = rateIssue(plan, night)
        const amount = plannedAmount(night)
        const current = compareHome && savedNightlyRate(compareHome, date, 'direct').amountCents
        return `<td><time datetime="${h(date)}">${Number(date.slice(-2))}</time><strong>${money(amount)}</strong>${night.overrideCents !== undefined ? `<small>CSV ${money(night.importedCents)} · overridden</small>` : ''}${current !== undefined && current !== amount ? `<small>Current base ${money(current)}</small>` : ''}${issue ? `<small class="rate-issue">${h(issue)}</small>` : ''}</td>`
      }).join('') + '</tr>').join('')
    return `<details${!index || issues ? ' open' : ''}><summary>${h(monthName)}${issues ? ` · ${issues} outside limits` : ''}</summary><div class="rate-calendar-scroll" role="region" tabindex="0" aria-label="${h(monthName)} rates"><table class="rate-calendar" aria-label="${h(monthName)} rates"><thead><tr>${weekdays.map(day => `<th scope="col">${day}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></details>`
  }).join('')
}

function sourceDetails(plan: RatePlan) {
  const { source } = plan
  return `<p><strong>Source</strong> ${h(source.label)} · ${h(source.fileName)} · uploaded <time datetime="${h(source.importedAt)}">${h(source.importedAt.slice(0, 10))} UTC</time></p>`
}

export function nightlyRatePlanner(home: DirectHome, actor: Actor, justSaved: boolean) {
  const { draft, published } = home.ratePlanner ?? {}
  const may = (action: string) => hasAction(actor, 'direct.planner.' + action)
  if (!hasAction(actor, 'finance:read') || !hasAction(actor, 'reservations:read')) return ''
  if (!draft && !published && !may('upload')) return ''
  const ref = hidden('propertyId', home.propertyId) + hidden('revision', home.revision) + hidden('draftRevision', draft?.revision ?? '')
  const upload = may('upload') ? form('direct.planner.upload', 'direct', ref
    + field('sourceLabel', 'Rate source (such as a provider export or your forecast)', 'text', '', 'maxlength="120"')
    + '<label>Dated USD rate CSV<input type="file" name="rateFile" accept=".csv,text/csv" required></label>'
    + '<p>Use <code>date,rate_usd</code> as the header, with one night per row. Example: <code>2030-06-15,185.50</code>. Upload up to 730 nights and 64 KB.</p>',
  draft ? 'Replace draft with CSV' : 'Upload rate draft', 'enctype="multipart/form-data"') : ''

  let review = ''
  if (draft) {
    const issues = Object.values(draft.nights).filter(night => rateIssue(draft, night)).length
    const limits = may('limits') ? form('direct.planner.limits', 'direct', ref + '<div class="pair">'
      + field('floorDollars', 'Plan floor (USD)', 'number', dollars(draft.floorCents), 'min="0" step="0.01"')
      + field('ceilingDollars', 'Plan ceiling (USD)', 'number', dollars(draft.ceilingCents), 'min="0.01" step="0.01"')
      + '</div>', 'Save plan limits') : `<p>${money(draft.floorCents)} floor · ${money(draft.ceilingCents)} ceiling</p>`
    const override = may('override') ? form('direct.planner.override', 'direct', ref + '<div class="pair">'
      + field('date', 'Night to override', 'date')
      + '<label>Override rate (USD)<input name="overrideDollars" type="number" min="0.01" step="0.01"></label>'
      + '</div><p>Choose a date in the draft. Leave the rate blank to restore the CSV rate.</p>', 'Save nightly override') : ''
    const publish = issues
      ? `<p class="notice error" role="status">${issues} ${issues === 1 ? 'night is' : 'nights are'} outside the plan limits. Resolve them before publishing.</p>`
      : may('publish') ? form('direct.planner.publish', 'direct', ref
        + '<label class="check"><input type="checkbox" name="confirm" value="yes" required>I approve these nightly rates for new direct quotes.</label>',
      'Approve and publish rates') : ''
    review = `<h4>Review draft rates</h4>${sourceDetails(draft)}${limits}${rateCalendar(draft, home)}${override}${publish}`
  }
  const revise = published && !draft && may('revise') ? form('direct.planner.revise', 'direct', ref, 'Revise published rates') : ''
  const live = published ? `<details${justSaved && !draft ? ' open' : ''}><summary>Published direct rates</summary>${sourceDetails(published)}<p>Published <time datetime="${h(published.publishedAt)}">${h(published.publishedAt.slice(0, 10))} UTC</time> · ${money(published.floorCents)} floor · ${money(published.ceilingCents)} ceiling</p>${rateCalendar(published)}${revise}</details>` : ''
  return `<details${draft || justSaved ? ' open' : ''}><summary>Nightly rate planner</summary><p>Publishing replaces the current plan for new direct quotes. Other dates use the home’s seasonal or regular rates. Existing signed stays keep their agreed prices.</p>${review}${live}${upload ? `<details${draft ? '' : ' open'}><summary>Upload a rate CSV</summary>${upload}</details>` : ''}</details>`
}
