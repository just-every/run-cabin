import type { Bindings } from '../../auth.server'
import { liveMailConfigured } from '../../mail-config.mjs'
import type { restoreState } from '../archive/review'
import { managedInstall } from '../channels'
import { homes } from '../direct/store'
import { stripeCredentials } from '../direct/stripe'
import { inboxSettings } from '../inbox/settings'
import type { Data } from '../model'
import { secureAccount } from './credentials'
import type { sharingState } from './store'

type BlockerStatus = 'Setup needed' | 'Revoked' | 'Outside grant' | 'Restore paused' | 'Unavailable' | 'Needs attention' | 'Test mode'
type Status = 'Ready' | 'Configured' | BlockerStatus
type Blocker = { status: BlockerStatus; role: string; step: string; href?: string }
type Check = { status: Status; detail?: string; blockers: Blocker[] }
type Provider = Awaited<ReturnType<typeof sharingState>>[number]
const owner = 'Installation owner', manager = 'Property manager'
const providerLink = (id: Provider['id']) => `#provider-${id}`
const configured = (detail: string, blockers: Blocker[] = []): Check => ({ status: 'Configured', detail, blockers })
const blocked = (first: Blocker, ...others: Blocker[]): Check => ({ status: first.status, blockers: [first, ...others] })
const setup = (role: string, step: string, href?: string): Blocker => ({ status: 'Setup needed', role, step, href })
const unavailable = (step: string): Blocker => ({ status: 'Unavailable', role: owner, step })
const restore = (step: string, role = owner, href = '#restore-review'): Blocker => ({ status: 'Restore paused', role, step, href })

function authority(provider: Provider, propertyId: string, actions: string[]): Blocker | undefined {
 const { security, id, name } = provider
 const href = providerLink(id)
 if (security.enabled === false || !provider.enabled) return provider.revision.startsWith('archive-review:')
  ? restore(`Reconnect ${name} for this home after reviewing the restored installation.`, owner, href)
  : { status: 'Revoked', role: owner, step: `Review and reconnect ${name} for this home.`, href }
 if (security.enabled && (!actions.every(action => security.actions.includes(action)) || !(security.propertyIds.includes('*') || security.propertyIds.includes(propertyId)))) {
  return { status: 'Outside grant', role: owner, step: `Review ${name} and authorize the required actions for this home.`, href }
 }
}

export async function goLiveReadiness(env: Bindings, data: Data, sharing: Provider[], review: Awaited<ReturnType<typeof restoreState>>) {
 if (!sharing.length || !data.properties.length) return []
 if (review?.reviewed === 0) {
  const pause = blocked(restore('Review the restored installation before reconnecting providers.'))
  return data.properties.map(home => ({ propertyId: home.id, checks: { calendars: pause, payments: pause, messaging: pause, codes: pause } }))
 }
 const managed = managedInstall(env)
 const provider = (id: Provider['id']) => sharing.find(p => p.id === id)!
 const [directHomes, stripe, twilio, booking, seam] = managed ? [[], null, false, false, false] as const : await Promise.all([
  homes(env.DB), stripeCredentials(env).catch(() => null),
  secureAccount(env, 'twilio').catch(() => false), secureAccount(env, 'booking').catch(() => false), secureAccount(env, 'seam').catch(() => false),
 ])
 const email = liveMailConfigured(env)
 const inbox = inboxSettings(data)
 return data.properties.map(home => {
  const id = home.id, calendarLink = `#channel-home-${id}`
  const check = (providerId: Provider['id'], ...actions: string[]) => authority(provider(providerId), id, actions)
  const links = data.connections.filter(row => row.propertyId === id)
  const calendarBlocker = managed ? unavailable('Use a self-hosted installation for live calendar feeds.') : check('calendars', 'calendar:read')
  const calendarIssues: Blocker[] = []
  if (links.some(row => row.restorePaused)) calendarIssues.push(restore('Replace each restored calendar with a fresh feed link, then sync it.', manager, calendarLink))
  if (links.some(row => !row.restorePaused && row.status === 'stale')) calendarIssues.push({ status: 'Needs attention', role: manager, step: 'Review the failing feed, replace its link if needed, then sync it again.', href: calendarLink })
  if (links.some(row => !row.restorePaused && (row.status === 'pending' || row.status === 'ok' && !row.lastSuccessAt))) {
   calendarIssues.push({ status: 'Needs attention', role: manager, step: 'Run the first sync and check its result.', href: calendarLink })
  }
  const synced = links.filter(row => !row.restorePaused && row.status === 'ok' && row.lastSuccessAt).length
  const calendarDetail = synced ? `${synced} of ${links.length} connected feeds last synced successfully.` : undefined
  const calendars: Check = calendarBlocker ? blocked(calendarBlocker, ...calendarIssues)
   : calendarIssues.length ? { status: calendarIssues[0].status, blockers: calendarIssues, detail: calendarDetail }
   : synced ? { status: 'Ready', detail: calendarDetail, blockers: [] }
   : blocked(setup(manager, 'Connect this home’s iCal feed and check its first sync.', calendarLink))

  const direct = directHomes.find(row => row.propertyId === id)
  const paymentIssues = [
   check('stripe', 'payment:write', 'payment:read'),
   stripe ? stripe.mode === 'test' ? { status: 'Test mode', role: owner, step: 'Switch Stripe to live mode when ready to take real payments.', href: '/app/direct' } as const : undefined
    : setup(owner, 'Connect Stripe in Direct bookings and select live mode.', '/app/direct'),
   !direct?.enabled ? setup(manager, 'Save and enable direct bookings for this home.', '/app/direct')
    : !direct.cancellationPolicy ? setup(manager, 'Review and save this home’s cancellation policy in Direct bookings.', '/app/direct') : undefined,
  ].filter(issue => issue !== undefined)
  const payments = managed ? blocked(unavailable('Use a self-hosted installation for Stripe payments.'))
   : paymentIssues.length ? blocked(paymentIssues[0], ...paymentIssues.slice(1)) : configured('Direct bookings are enabled and Stripe is in live mode.')

  const emailIssue = check('mail', 'message:send') ?? (!email ? setup(owner, 'Configure a production email sender and its From address.', providerLink('mail'))
   : env.MAIL_PROVIDER === 'rer' && inbox.address ? setup(owner, 'Use an email provider that supports the Inbox reply address.', providerLink('mail')) : undefined)
  const smsIssue = managed ? unavailable('Use a self-hosted installation for Twilio texts.')
   : check('twilio', 'message:send') ?? (!twilio ? setup(owner, 'Connect Twilio with an approved sending number.', providerLink('twilio')) : undefined)
  const bookingIssue = managed ? unavailable('Use a self-hosted installation for Booking.com partner messaging.')
   : check('booking', 'message:send') ?? (!booking ? setup(owner, 'Obtain partner approval and connect the Booking.com messaging account.', providerLink('booking'))
    : !inbox.channelIds?.[id] ? setup(manager, 'Save this home’s Booking.com property ID in Inbox.', '/app/inbox') : undefined)
  const routes = [['Email', emailIssue], ['Text messages', smsIssue], ['Booking.com', bookingIssue]] as const
  const available = routes.filter(([, issue]) => !issue).map(([name]) => name)
  const messageIssues = routes.flatMap(([name, issue]) => issue ? [{ ...issue, step: `${name} — ${issue.step}` }] : [])
  const messageStatus = messageIssues.find(issue => issue.status === 'Revoked' || issue.status === 'Restore paused' || issue.status === 'Outside grant')?.status ?? 'Setup needed'
  const messaging: Check = available.length ? configured(`Configured routes: ${available.join(', ')}. Each stay needs a matching contact or channel reference.`, messageIssues)
   : { status: messageStatus, blockers: messageIssues }

  const lockIssues = [
   check('seam', 'access:write'),
   seam ? undefined : setup(owner, 'Connect the Seam workspace for this home.', providerLink('seam')),
   data.homeSettings.some(row => row.propertyId === id && row.lockDeviceId) ? undefined : setup(manager, 'Save this home’s smart-lock device ID in Turnovers.', '/app/turnovers'),
  ].filter(issue => issue !== undefined)
  const codes = managed ? blocked(unavailable('Use a self-hosted installation for automatic door codes.'))
   : lockIssues.length ? blocked(lockIssues[0], ...lockIssues.slice(1)) : configured('A Seam account and smart-lock device are configured.')

  return { propertyId: id, checks: { calendars, payments, messaging, codes } }
 })
}
