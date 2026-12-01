import type { DirectHome } from '../direct/types'
import type { PricingChannel, QuoteRate } from './types'

export const rateFileLimit = 64_000
export const maxRateCents = 100_000_000

export interface PlannedNight {
  importedCents: number
  overrideCents?: number
}

export interface RatePlan {
  revision: string
  source: { label: string; fileName: string; sha256: string; importedAt: string }
  floorCents: number
  ceilingCents: number
  nights: Record<string, PlannedNight>
}

export interface PublishedRatePlan extends RatePlan {
  publishedAt: string
}

export interface RatePlanner {
  draft?: RatePlan
  published?: PublishedRatePlan
}

export function plannedAmount(night: PlannedNight) {
  return night.overrideCents ?? night.importedCents
}

export function rateIssue(plan: RatePlan, night: PlannedNight) {
  const amount = plannedAmount(night)
  if (amount < plan.floorCents) return 'Below floor'
  if (amount > plan.ceilingCents) return 'Above ceiling'
}

export function savedNightlyRate(home: DirectHome, date: string, channel: PricingChannel): QuoteRate {
  const published = channel === 'direct' ? home.ratePlanner?.published : undefined
  const night = published?.nights[date]
  if (published && night) {
    return { date, amountCents: plannedAmount(night), rateId: null, plan: published }
  }
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
  const rate = home.rates?.find(r => r.start <= date && date < r.end && (r.weekday === null || r.weekday === weekday))
  return { date, amountCents: rate?.nightlyCents ?? home.nightlyCents, rateId: rate?.id ?? null }
}
