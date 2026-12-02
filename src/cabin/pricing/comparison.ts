import { localDay } from '../clock'
import { decimalUnits } from '../direct/presentation'
import { day } from '../direct/rules'
import { homes } from '../direct/store'
import { homeSettings } from '../homes'
import { addDays } from '../inventory'
import { exact, integer, manager, need, newId, property, text, type Actor, type Context, type Data } from '../model'
import { pageBase, records } from '../pages/core'
import { hasAction, requireAction, requireProperty } from '../permissions/policy'
import { assertLive } from '../storage'
import { expectedRate, pricingChannel, unchangedAdjustment } from './calculate'
import { publicPriceSource } from './source'
import { pricingChannels, type PricingChannel } from './types'

const windowNights = 60
const amountKeys = ['nightlyCents', 'cleaningCents', 'extraGuestCents'] as const
type RateAmounts = Record<typeof amountKeys[number], number>

export interface RateObservation {
  id: string
  revision: string
  propertyId: string
  date: string
  channel: PricingChannel
  observed: RateAmounts
  expected: RateAmounts
  sourceUrl: string | null
  recordedAt: string
  status: 'open' | 'closed'
  assigneeId: string | null
}

export const sameRate = (a: RateAmounts, b: RateAmounts) => amountKeys.every(key => a[key] === b[key])
export const rateSlot = (date: string, channel: PricingChannel) => date + '/' + channel

function requirePricingAccess(actor: Actor) {
  manager(actor)
  need(!actor.isAgent, 'Human access required for rate comparison', 403)
  requireAction(actor, 'finance:read')
}

function assignees(data: Data, propertyId: string): [string, string][] {
  const managers = data.members.filter(m => m.role === 'manager' && m.active && (!m.scope || (
    (m.scope.propertyIds.includes('*') || m.scope.propertyIds.includes(propertyId)) &&
    (m.scope.actions.includes('*') || m.scope.actions.includes('finance:read') && m.scope.actions.includes('direct.pricing.observe'))
  )))
  return [['owner', 'Installation owner'], ...managers.map((m): [string, string] => [m.id, m.name])]
}

export async function readRateComparison(db: D1Database, actor: Actor, params: URLSearchParams) {
  requirePricingAccess(actor)
  const propertyId = params.get('propertyId')
  if (propertyId !== null) requireProperty(actor, propertyId)
  const [data, configured] = await Promise.all([pageBase(db, actor), homes(db)])
  const choices = data.properties.filter(p => configured.some(home => home.propertyId === p.id))
    .map(({id, name}) => ({id, name}))
  const selected = propertyId ?? choices[0]?.id
  const home = configured.find(row => row.propertyId === selected)
  if (propertyId !== null) need(home && choices.some(p => p.id === propertyId), 'Home with saved rates not found', 404)
  if (home) await records(db, data, ['homeSettings', 'rateObservations'], "json_extract(data, '$.propertyId') = ?", [home.propertyId])
  await assertLive(db, actor)
  if (!home) return { choices }

  const start = day(params.get('from') ?? localDay(Date.now(), homeSettings(data, home.propertyId).timeZone))
  const last = day(addDays(start, windowNights - 1))
  const observations = data.rateObservations
  const indexed = new Map(observations.map(o => [rateSlot(o.date, o.channel), o]))
  const channels = pricingChannels.map(channel => ({channel, adjustment: home.pricing?.channels[channel] ?? unchangedAdjustment()}))
  const nights = Array.from({length: windowNights}, (_, offset) => {
    const date = addDays(start, offset)
    return {date, rates: pricingChannels.map(channel => ({
      channel, expected: expectedRate(home, date, channel), observation: indexed.get(rateSlot(date, channel)),
    }))}
  })
  const open = observations.filter(o => o.status === 'open')
    .sort((a, b) => a.date.localeCompare(b.date) || a.channel.localeCompare(b.channel))
  return { choices, comparison: {
    propertyId: home.propertyId, revision: home.revision, start, last, channels, nights, open,
    assignees: assignees(data, home.propertyId),
    canObserve: hasAction(actor, 'direct.pricing.observe'),
    canAssign: hasAction(actor, 'direct.pricing.assign'),
  } }
}

export type RateComparisonView = Awaited<ReturnType<typeof readRateComparison>>

export async function observeRate(c: Context, input: Record<string, unknown>) {
  requirePricingAccess(c.actor)
  requireAction(c.actor, 'direct.pricing.observe')
  const {id: propertyId} = property(c, input.propertyId)
  requireProperty(c.actor, propertyId)
  const home = (await homes(c.db)).find(row => row.propertyId === propertyId)
  need(home, 'Save this home’s booking settings first', 404)
  exact(home, input.homeRevision)

  const date = day(input.date), channel = pricingChannel(input.channel)
  const sourceUrl = publicPriceSource(text(input.sourceUrl, 'public price URL', 2000))
  need(sourceUrl, 'Enter a public listing URL without credentials or a private Cabin link')
  const observed = Object.fromEntries(amountKeys.map(key => {
    const dollars = key.replace(/Cents$/, 'Dollars')
    return [key, integer(dollars in input ? decimalUnits(input[dollars], dollars) : input[key], key, 0, 1_100_000_000)]
  })) as RateAmounts
  const expected = expectedRate(home, date, channel)
  const prior = c.data.rateObservations.find(o => o.propertyId === propertyId && o.date === date && o.channel === channel)
  const observationRevision = input.observationRevision ?? input['observationRevision:' + rateSlot(date, channel)] ?? ''
  need(observationRevision === (prior?.revision ?? ''), 'The observation changed. Review the latest price and enter a fresh observation.', 409)
  const status = sameRate(expected, observed) ? 'closed' : 'open'
  const observation: RateObservation = {
    id: prior?.id ?? newId(), revision: newId(), propertyId, date, channel, observed, expected,
    sourceUrl, recordedAt: c.now, status,
    assigneeId: status === 'open' && prior?.status === 'open' ? prior.assigneeId : null,
  }
  if (prior) Object.assign(prior, observation)
  else c.data.rateObservations.push(observation)
  c.entityId = observation.id
  return observation
}

export function assignRate(c: Context, input: Record<string, unknown>) {
  requirePricingAccess(c.actor)
  requireAction(c.actor, 'direct.pricing.assign')
  const row = c.data.rateObservations.find(o => o.id === input.id)
  need(row, 'Rate discrepancy not found', 404)
  requireProperty(c.actor, row.propertyId)
  exact(row, input.revision)
  need(row.status === 'open', 'Record a new discrepancy before assigning follow-up', 409)
  const assigneeId = text(input.assigneeId, 'follow-up assignee')
  need(assignees(c.data, row.propertyId).some(([id]) => id === assigneeId), 'Choose an active manager or the installation owner')
  row.assigneeId = assigneeId
  row.revision = newId()
  c.entityId = row.id
  return row
}
