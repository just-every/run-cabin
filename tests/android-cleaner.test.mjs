import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { harness } from './harness.mjs'
import { homeDay } from './home-calendar.mjs'

const exec = promisify(execFile)
const app = 'com.runeditrun.cabin.cleaner.debug'
const adb = async (...args) => {
  try {
    return (await exec(process.env.ADB ?? 'adb', args, { timeout: args[0] === 'install' ? 180_000 : 30_000 })).stdout
  } catch (error) {
    // Input arguments can include a one-time email link.
    const detail = error.killed ? 'timed out' : args[0] === 'install' ? error.stderr?.trim() : ''
    throw Error('ADB failed while running ' + args[0] + (detail ? ': ' + detail : ''))
  }
}
const shell = (...args) => adb('shell', ...args)
const press = key => shell('input', 'keyevent', key)
const hierarchy = '/sdcard/cabin-test-view.xml'

async function view() {
  const dumped = await shell('uiautomator', 'dump', hierarchy)
  if (!dumped.includes(hierarchy)) return []
  const xml = await shell('cat', hierarchy)
  return [...xml.matchAll(/<node\b[^>]*>/g)].map(([node]) => {
    const attrs = Object.fromEntries([...node.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))
    const [left, top, right, bottom] = attrs.bounds.match(/\d+/g).map(Number)
    return { ...attrs, left, top, right, bottom, center: [Math.round((left + right) / 2), Math.round((top + bottom) / 2)] }
  })
}

const named = label => node => node.text === label || node['content-desc'] === label
const inputFor = label => node => node.class === 'android.widget.EditText' && named(label)(node)
const resource = suffix => node => node['resource-id'].endsWith('/' + suffix)

async function find(match, label, canScroll = false) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const nodes = await view()
    const node = nodes.find(match)
    if (node) return node
    const scroller = canScroll && attempt > 0 && nodes.find(row => row.class === 'android.widget.ScrollView' && row.scrollable === 'true')
    if (scroller) {
      const [x, y] = scroller.center
      // Leave room for the Android edge gestures.
      await shell('input', 'swipe', ...[x, scroller.bottom - 80, x, Math.round((scroller.top + y) / 2), 350].map(String))
    }
    await delay(350)
  }
  throw Error('Android did not show ' + label)
}
async function tap(match, label) {
  const node = await find(typeof match === 'string' ? named(match) : match, label ?? match, true)
  await shell('input', 'tap', ...node.center.map(String))
}
async function enter(label, text) {
  await tap(inputFor(label), label)
  // Test inputs are synthetic mail addresses, loopback URLs and plain captions.
  await shell('input', 'text', text.replaceAll(' ', '%s').replaceAll('&', '\\&'))
  await press('KEYCODE_BACK')
}
async function openApp() {
  await shell('am', 'start', '-W', '-n', app + '/com.runeditrun.cabin.cleaner.CleanerActivity')
}

async function mailLink(h, email) {
  const rows = (await h.db.prepare('SELECT message FROM rer_mail_development_outbox ORDER BY sequence DESC').all()).results
  const mail = rows.map(row => JSON.parse(row.message)).find(message =>
    message.to.includes(email) && message.text.includes('/auth/confirm?'))
  const link = mail?.text.match(/http:\/\/[^\s]+\/auth\/confirm\?token=[^\s]+/)?.[0]
  assert.ok(link, 'the development mail transport received a sign-in link')
  return link
}

test('MOBILE-001: Android signs in, photographs a turnover and marks it ready for the manager', { timeout: 600_000 }, async () => {
  assert.match(await shell('getprop', 'ro.kernel.qemu'), /^1\s*$/, 'use an Android emulator')
  assert.equal((await shell('getprop', 'sys.boot_completed')).trim(), '1', 'wait for the emulator to finish booting')
  await adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk')
  await shell('pm', 'clear', app)
  const h = await harness()
  const port = new URL(h.origin).port
  const route = '/api/cabin/android/turnovers'
  const homeName = 'Fernwood Cabin'
  const zone = 'America/New_York'
  try {
    const home = await h.cmd('property.save', { name: homeName, ownerName: 'Morgan Lee',
      ownerEmail: 'morgan@stay.example', commissionBps: 1500 })
    const cleaner = await h.cmd('member.save', { name: 'Alex Rivera', email: 'alex@stay.example', pmsRole: 'cleaner',
      propertyIds: [home.id], actions: ['operations:read', 'turnover.complete'], active: true })
    await h.cmd('member.invite', { id: cleaner.id })
    const other = await h.person('Casey')
    const manager = await h.person('Mina', 'manager')
    const checklist = ['Beds made', 'Kitchen clean']
    await h.cmd('home.settings', { propertyId: home.id, address: '18 Fernwood Lane, Boone, NC',
      timeZone: zone, checkInTime: '16:00', checkOutTime: '00:00', cleanerId: cleaner.id, checklist, photosRequired: 1 })
    const reservation = await h.cmd('reservation.request', { propertyId: home.id, channel: 'direct',
      kind: 'stay', guestName: 'Dana Bell', start: homeDay(-3, zone), end: homeDay(0, zone) })
    const job = (await h.state()).turnovers.find(row => row.bookingId === reservation.bookingId)
    assert.ok(job, 'Cabin dispatched the checkout turnover')
    assert.equal(job.cleanerId, cleaner.id)
    assert.equal(job.status, 'approved')
    assert.equal((await h.send(route + '/' + job.id, undefined, other.cookie)).status, 404)

    await adb('reverse', 'tcp:' + port, 'tcp:' + port)
    await openApp()
    await enter('Cabin installation URL', h.origin)
    await enter('Email sign-in link', await mailLink(h, cleaner.email))
    await tap('Confirm sign-in')
    await find(named('Open ' + homeName), 'assigned turnover')
    const reassigned = await h.cmd('turnover.assign', { id: job.id, revision: job.revision, cleanerId: other.id })
    await tap('Open ' + homeName)
    await find(named('This turnover is no longer available to you.'), 'access refused after reassignment')
    await h.cmd('turnover.assign', { id: job.id, revision: reassigned.revision, cleanerId: cleaner.id })
    await tap('Refresh turnovers')
    await tap('Open ' + homeName)
    await tap('Mark ready')
    await find(named('Complete every checklist item.'), 'validation visible after submitting an empty checklist')
    for (const item of checklist) await tap(item)
    await enter('Note for the owner', 'All rooms checked')
    await tap('Take photo')
    await tap(resource('shutter_button'), 'camera shutter')
    await tap(resource('done_button'), 'camera confirmation')
    await find(named('Photos taken: 1 · Required: 1'), 'one captured photo')
    await tap('Mark ready')
    await find(named('Recently ready'), 'ready turnover in the cleaner app')

    const managerPage = await h.send('/app/turnovers', undefined, manager.cookie)
    assert.equal(managerPage.status, 200)
    const readySection = managerPage.text.match(/<h2>Recently ready<\/h2>([\s\S]*?)<\/section>/)?.[1]
    const card = readySection?.match(new RegExp('id="turnover-' + job.id + '"[^>]*>([\\s\\S]*?)</article>'))?.[1]
    assert.ok(card, 'the manager sees this job in Recently ready')
    assert.match(card, /Marked ready/)
    assert.match(card, /All rooms checked/)
    const evidence = await h.mf.dispatchFetch(h.origin + '/api/cabin/turnovers/' + job.id + '/photo',
      { headers: { cookie: manager.cookie } })
    assert.equal(evidence.status, 200)
    assert.equal(evidence.headers.get('content-type'), 'image/jpeg')
    assert.ok((await evidence.arrayBuffer()).byteLength > 1_000)

    await tap('Sign out')
    await enter('Work email', other.email)
    await tap('Email a sign-in link')
    await find(named('Check your email. Copy the link and paste it below.'), 'link request confirmation')
    await enter('Email sign-in link', await mailLink(h, other.email))
    await tap('Confirm sign-in')
    await find(named('No turnovers assigned to you.'), 'empty assignment list for the other cleaner')
    assert.ok(!(await view()).some(named('Open ' + homeName)))
    assert.equal((await h.send(route + '/' + job.id, undefined, other.cookie)).status, 404)
    assert.equal((await h.send('/api/cabin/turnovers/' + job.id + '/photo', undefined, other.cookie)).status, 404)

    const { id, revision, name, email, role } = other
    await h.cmd('member.save', { id, revision, name, email, role, active: false })
    await tap('Refresh turnovers')
    await find(named('Confirm sign-in'), 'sign-in screen after offboarding')
  } finally {
    await adb('reverse', '--remove', 'tcp:' + port).catch(() => {})
    await shell('am', 'force-stop', app).catch(() => {})
    await shell('rm', '-f', hierarchy).catch(() => {})
    await h.close()
  }
})
