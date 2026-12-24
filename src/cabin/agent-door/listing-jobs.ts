import type { ClassAndFacts } from '../../modules/agent-door/index.ts'
import { NEW_LISTING } from '../direct/new-listing'
import { homes } from '../direct/store'
import type { DirectHome } from '../direct/types'
import { homeSettings } from '../homes'
import { inboxSettings, RULES } from '../inbox/settings'
import { need } from '../model'
import { cents, changed, count, day, external, flag, homeOf, long, standard, string, type Desk, type Job } from './job'

const listing = async (desk: Desk, propertyId: string) => {
  homeOf(desk.data, propertyId)
  const row = (await homes(desk.env.DB)).find(row => row.propertyId === propertyId)
  need(row, 'Save this home’s booking page with cabin.listings.save first', 404)
  return row
}
/** A published page is read by strangers; an unpublished one is internal work. */
const seen = (published: boolean) => published ? external('public') : standard
const clock = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }
const cancellation = (row: DirectHome) => {
  const saved = row.cancellationPolicy
  return saved ? { policyName: saved.name, retainedBps: saved.retainedBps, noShowBps: saved.noShowBps, ...(saved.freeUntil ? { freeUntil: saved.freeUntil } : {}) } : {}
}

export const listingJobs: Job[] = [
  {
    name: 'cabin.homes.save', title: 'Create or change a home', description: 'Create a home (leave out propertyId; give every other field) or change the named fields of one. Cabin calls every rented thing a home. The owner’s email address opens that owner’s private portal.',
    classes: ['standard', 'commitment', 'access'], clauses: ['CONTROL-002', 'AUTH-002'], kind: 'homes',
    properties: { propertyId: string, name: long(160), ownerName: long(160), ownerEmail: long(254), commissionBps: count(0, 10000) }, required: [], output: { name: { type: 'string' } },
    // The subject is an owner's portal, never the sponsor's own sign-in: whoever may save a home already sees all of it.
    authority: async args => args.ownerEmail ? { subject: 'rental-owner:' + String(args.ownerEmail).trim().toLowerCase(), widens: true } : null,
    plan(args, desk) {
      const { propertyId, ...named } = args, old = propertyId ? homeOf(desk.data, propertyId) : undefined
      const classes: ClassAndFacts[] = [
        ...(!old || named.ownerEmail && named.ownerEmail.trim().toLowerCase() !== old.ownerEmail.toLowerCase() ? [{ class: 'access' as const, facts: { measure: 1, direction: 'widens' as const } }] : []),
        ...(old && named.commissionBps !== undefined && named.commissionBps !== old.commissionBps ? [{ class: 'commitment' as const, facts: { measure: 0, currency: 'USD', counterparty: 'known' as const } }] : []),
      ]
      return { command: 'property.save', input: { ...old, ...named }, classes: classes.length ? classes : standard, home: old?.id, items: changed(named) }
    },
    result: row => ({ id: row.id, name: row.name }),
  },
  {
    name: 'cabin.arrivals.save', title: 'Set arrival details', description: 'Address, check-in or pick-up and check-out or return times, checklist, default cleaner and whether guests need a door code. Only the named fields change. Say doorCode false when the listing has no door or lock: its guest messages then mention neither.',
    classes: ['standard'], clauses: ['CONTROL-002', 'OPS-001'], kind: 'arrivals',
    properties: { propertyId: string, address: long(300), timeZone: long(40), checkInTime: clock, checkOutTime: clock, doorCode: flag, checklist: { type: 'array', minItems: 1, maxItems: 50, items: long(250) }, photosRequired: count(1, 12), cleanerId: string, maintenanceId: string, ownerBookingMail: flag }, required: ['propertyId'], output: { doorCode: flag },
    plan(args, desk) {
      const home = homeOf(desk.data, args.propertyId), old = homeSettings(desk, home.id), { dispatch: _dispatch, guide: _guide, id: _id, ...saved } = old as typeof old & { guide?: unknown }
      need(old.revision || args.doorCode !== undefined, 'Say with doorCode whether guests of this listing need a door code. Cabin writes it into the guest messages.')
      return { command: 'home.settings', input: { ...saved, ...args }, classes: standard, home: home.id, items: changed(args) }
    },
    result: row => ({ id: row.id, doorCode: row.doorCode !== false }),
  },
  {
    name: 'cabin.listings.save', title: 'Create or change a booking page', description: 'The public booking page of a home: address (slug), description, prices in USD cents, guests, nights, deposit, taxes and the agreement guests sign. Only the named fields change; a new page needs slug, description, nightlyCents and agreement and stays unpublished until enabled is true. Existing bookings keep their price.',
    classes: ['standard', 'external'], clauses: ['CONTROL-002', 'RES-004'], kind: 'listings',
    properties: { propertyId: string, enabled: flag, slug: long(80), description: long(3000), nightlyCents: cents(1), cleaningCents: cents(), extraGuestCents: cents(), includedGuests: count(1, 100), maxGuests: count(1, 100), minNights: count(1, 365), maxNights: count(1, 365), minGapNights: count(0, 30), preparationNights: count(0, 30), advanceNoticeDays: count(0, 730), bookingWindowDays: count(1, 730), depositCents: cents(), releaseHours: count(0, 168), taxLabel: { type: 'string', maxLength: 120 }, taxBps: count(0, 10000), countyTaxLabel: { type: 'string', maxLength: 120 }, countyTaxBps: count(0, 10000), agreement: long(20000), policyName: long(300), retainedBps: count(0, 10000), noShowBps: count(0, 10000) }, required: ['propertyId'],
    output: { enabled: flag, url: { type: 'string' } },
    async plan(args, desk) {
      const home = homeOf(desk.data, args.propertyId), old = (await homes(desk.env.DB)).find(row => row.propertyId === home.id)
      const { pricing: _pricing, rates: _rates, ratePlanner: _planner, verificationPolicy: _verification, cancellationPolicy: _policy, ...saved } = old ?? {} as Partial<DirectHome>
      return { command: 'direct.configure', input: { ...NEW_LISTING, ...saved, ...(old ? cancellation(old) : {}), ...args }, classes: seen(args.enabled ?? old?.enabled ?? false), home: home.id, items: changed(args) }
    },
    result: (row, desk) => ({ id: row.propertyId, enabled: row.enabled, url: `${desk.env.AUTH_ORIGIN}/book/${row.slug}` }),
  },
  {
    name: 'cabin.rates.save', title: 'Set a price for dates', description: 'A nightly price in USD cents from start up to, not including, end; optionally for one weekday (0 Sunday to 6 Saturday). Dates that already have a price are refused: remove that rate first. Its ID is in the listings record.',
    classes: ['standard', 'external'], clauses: ['CONTROL-002', 'PRICE-003'], kind: 'listings',
    properties: { propertyId: string, start: day, end: day, nightlyCents: cents(1), weekday: count(0, 6) }, required: ['propertyId', 'start', 'end', 'nightlyCents'], output: { rateId: string },
    async plan(args, desk) {
      const row = await listing(desk, args.propertyId)
      return { command: 'direct.rate.save', input: { ...args, weekday: args.weekday ?? 'all', revision: row.revision }, classes: seen(row.enabled), home: row.propertyId, items: changed(args) }
    },
    result: (row, _desk, args) => ({ id: row.propertyId, rateId: row.rates.find((rate: { id: string; start: string; end: string; weekday: number | null }) => rate.start === args.start && rate.end === args.end && rate.weekday === (args.weekday ?? null)).id }),
  },
  {
    name: 'cabin.rates.remove', title: 'Remove a price for dates', description: 'Remove one dated rate by its ID from the listings record; those nights return to the normal price.',
    classes: ['standard', 'external'], clauses: ['CONTROL-002', 'PRICE-003'], kind: 'listings',
    properties: { propertyId: string, rateId: string }, required: ['propertyId', 'rateId'], output: {},
    async plan(args, desk) {
      const row = await listing(desk, args.propertyId), rate = row.rates?.find(rate => rate.id === args.rateId)
      need(rate, 'Rate not found', 404)
      return { command: 'direct.rate.remove', input: { ...args, revision: row.revision }, classes: seen(row.enabled), home: row.propertyId, items: [`${rate.start} to ${rate.end}: ${rate.nightlyCents} cents a night`] }
    },
    result: row => ({ id: row.propertyId }),
  },
  {
    name: 'cabin.messages.schedule', title: 'Set an automatic guest message', description: 'Turn one automatic guest message on or off, or change its hours, subject or wording for every home. Read the current ones with cabin.settings.read. checkin and checkout go out that many hours before the time, review after it.',
    classes: ['standard', 'external'], clauses: ['CONTROL-002', 'MESSAGE-003'],
    mails: { kind: 'cabin.guest_message', words: 'Agents may turn on automatic guest messages and change their wording.' },
    properties: { rule: { type: 'string', enum: [...RULES] }, enabled: flag, hours: count(0, 2160), subject: long(200), template: long(4000) }, required: ['rule'], output: { enabled: flag, hours: count(0, 2160) },
    plan(args, desk) {
      const current = inboxSettings(desk), input: Record<string, unknown> = { revision: current.revision }
      for (const rule of RULES) {
        const row = { ...current.schedule[rule], ...(rule === args.rule ? args : {}) }
        Object.assign(input, { [`${rule}Enabled`]: row.enabled, [`${rule}Hours`]: row.hours, [`${rule}Subject`]: row.subject, [`${rule}Template`]: row.template })
      }
      return { command: 'inbox.schedule', input, classes: input[`${args.rule}Enabled`] ? external('known') : standard, items: changed(args) }
    },
    result: (row, _desk, args) => ({ id: args.rule, enabled: row[args.rule].enabled, hours: row[args.rule].hours }),
  },
]
