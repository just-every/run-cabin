import { decimalUnits } from '../direct/presentation'
import { homes, saveHome } from '../direct/store'
import { integer, need, newId, sha, text, type Actor } from '../model'
import { date, key, parseCsv } from '../movein/providers/csv'
import { requireAction, requireProperty } from '../permissions/policy'
import { mutate } from '../storage'
import { maxRateCents, rateFileLimit, rateIssue, type RatePlan } from './planner'

const maxNights = 730

function usd(value: unknown, label: string, min = 1) {
  need(typeof value === 'string', `Enter ${label} in USD`)
  return integer(decimalUnits(value, label), label, min, maxRateCents)
}

function importNights(file: { name: string; text: string }): RatePlan['nights'] {
  let table
  try {
    table = parseCsv(file)
  } catch (error) {
    need(false, error instanceof Error ? error.message : 'Could not read rate CSV')
  }
  const columns = table.columns.map(key)
  const unsupported = table.columns.filter((_, i) => !['date', 'rate_usd'].includes(columns[i]))
  need(!unsupported.length, 'Unsupported CSV columns: ' + unsupported.join(', ') + '. Use date and rate_usd only.')
  need(columns.length === 2, 'Include both CSV columns: date and rate_usd')
  need(table.rows.length > 0 && table.rows.length <= maxNights, `Upload between 1 and ${maxNights} dated nightly rates`)
  const nights: RatePlan['nights'] = {}
  for (const row of table.rows) {
    const line = `CSV row ${row.location.row}`
    need(!row.error, `${line}: ${row.error}`)
    const day = row.values.date
    need(day && date(day) === day, `${line}: use a valid date as YYYY-MM-DD`)
    need(!nights[day], `${line}: duplicate date ${day}`)
    nights[day] = { importedCents: usd(row.values.rate_usd, `${line} nightly rate`) }
  }
  return nights
}

export function plannerCommand(db: D1Database, actor: Actor, name: string, input: Record<string, unknown>) {
  need((actor.role === 'owner' || actor.role === 'manager') && !actor.isAgent, 'Human manager access required', 403)
  requireAction(actor, 'finance:read')
  requireAction(actor, 'reservations:read')
  return mutate(db, actor, name, async c => {
    const propertyId = text(input.propertyId, 'property ID')
    requireProperty(actor, propertyId)
    const home = (await homes(db)).find(h => h.propertyId === propertyId)
    need(home, 'Save this home’s booking settings first', 404)
    need(home.revision === input.revision, 'This home changed. Reload and review its rates.', 409)
    const planner = home.ratePlanner ??= {}
    const { draft, published } = planner
    need((draft?.revision ?? '') === input.draftRevision, 'This draft changed. Reload and review its rates.', 409)

    if (name === 'direct.planner.upload') {
      const fileName = text(input.fileName, 'CSV file name')
      const label = text(input.sourceLabel, 'rate source', 120)
      const csv = input.csv
      need(typeof csv === 'string' && new TextEncoder().encode(csv).length <= rateFileLimit, 'Choose a rate CSV up to 64 KB')
      const nights = importNights({ name: fileName, text: csv })
      planner.draft = {
        revision: newId(),
        source: { label, fileName, sha256: await sha(csv), importedAt: c.now },
        floorCents: draft?.floorCents ?? published?.floorCents ?? home.pricing?.floorCents ?? 0,
        ceilingCents: draft?.ceilingCents ?? published?.ceilingCents ?? maxRateCents,
        nights,
      }
    } else if (name === 'direct.planner.revise') {
      need(published && !draft, 'Open the existing draft or publish rates before revising them', 409)
      const { publishedAt: _, ...plan } = structuredClone(published)
      planner.draft = { ...plan, revision: newId() }
    } else {
      need(draft, 'Upload a rate CSV to start a draft', 409)
      switch (name) {
        case 'direct.planner.limits': {
          const floor = usd(input.floorDollars, 'nightly floor', 0)
          const ceiling = usd(input.ceilingDollars, 'nightly ceiling')
          need(floor <= ceiling, 'Nightly floor cannot exceed the ceiling')
          draft.floorCents = floor
          draft.ceilingCents = ceiling
          draft.revision = newId()
          break
        }
        case 'direct.planner.override': {
          const day = text(input.date, 'night to override', 10)
          const night = draft.nights[day]
          need(date(day) === day && night, 'Choose a date from this draft', 404)
          if (input.overrideDollars === '') delete night.overrideCents
          else night.overrideCents = usd(input.overrideDollars, 'override rate')
          draft.revision = newId()
          break
        }
        case 'direct.planner.publish': {
          need(input.confirm === 'yes', 'Confirm these rates for direct booking')
          for (const [date, night] of Object.entries(draft.nights)) {
            const issue = rateIssue(draft, night)
            if (issue) need(false, `${date} is ${issue.toLowerCase()}. Review the draft before publishing.`, 409)
          }
          planner.published = { ...draft, publishedAt: c.now }
          delete planner.draft
          home.revision = newId()
          break
        }
        default:
          need(false, 'Unknown rate planner command', 404)
      }
    }

    saveHome(c, home, {
      revision: planner.draft?.revision ?? planner.published!.revision,
      result: planner.draft ? 'draft' : 'approved',
    })
    return { propertyId, revision: home.revision, ratePlanner: planner }
  })
}
