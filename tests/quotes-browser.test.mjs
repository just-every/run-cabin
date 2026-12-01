import {datedRatesJourney} from './direct-rules-browser.mjs'
import { rooms, sourceRoom, unavailable } from './capacity-support.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { quoteDay, quoteHarness, quoteHomeConfig } from './quotes-support.mjs'
import { randomUUID } from 'node:crypto'
import { docsHarness } from './agent-docs-support.mjs'
import { accessToken, autonomousPolicy } from '../src/modules/agent-door/conformance/crypto.mjs'
import { errorCode } from '../src/modules/agent-door/conformance/protocol.mjs'

const launch = () => chromium.launch({headless:true,...(process.env.CABIN_CHROMIUM?{executablePath:process.env.CABIN_CHROMIUM}:{}),args:['--use-mock-keychain','--password-store=basic',...(process.env.CABIN_CHROMIUM?['--no-sandbox']:[])]})

async function prepareInReservations(page, {propertyId,start,end,guests}) {
 await page.getByText('Prepare an itemized quote',{exact:true}).click()
 const form=page.locator('form').filter({has:page.getByRole('button',{name:'Prepare quote draft',exact:true})})
 await form.getByLabel('Quote home').selectOption(propertyId)
 await form.getByLabel('Quote arrival').fill(start)
 await form.getByLabel('Quote checkout').fill(end)
 await form.getByLabel('Quote guest count').fill(String(guests))
 await form.getByRole('button',{name:'Prepare quote draft',exact:true}).click()
}

test('BASE-AGENT-002: Reservations and MCP prepare the same quote and require fresh review before issuance',{timeout:120000},async()=>{
 const {h,c}=await docsHarness()
 let browser
 try{
  const initial=await h.state(),property=initial.properties[0],config=quoteHomeConfig(property.id)
  const home=await h.cmd('direct.configure',{...config,revision:initial.direct.homes[0].revision})
  const input={propertyId:property.id,start:quoteDay(15),end:quoteDay(18),guests:3}
  const member=await h.cmd('member.save',{name:'Synthetic reservations staff',email:'reservations@stay.example',pmsRole:'reservation',
   propertyIds:[property.id],actions:['reservations:read','quote.issue'],active:true})
  await h.cmd('member.invite',{id:member.id})
  const staffCookie=await h.signIn(member.email)
  const [name,value]=staffCookie.split('=')
  browser=await launch()
  const staff=await browser.newContext({viewport:{width:390,height:1000}})
  await staff.addCookies([{name,value,url:h.origin}])
  const page=await staff.newPage()
  const before=await h.state()
  const mailCount=async()=>(await h.db.prepare('SELECT count(*) AS count FROM rer_mail_development_outbox').first()).count
  const beforeMail=await mailCount()

  await page.goto(h.origin+'/app/reservations')
  await prepareInReservations(page,input)
  const nativeDraft=page.getByRole('article').filter({has:page.getByRole('heading',{name:/Quote draft ·/})})
  await expect(nativeDraft.getByText('$583.00',{exact:true})).toBeVisible()
  await expect(nativeDraft.getByText('Lodging tax (9%)',{exact:true})).toBeVisible()
  await expect(nativeDraft.getByText(/50% cancellation charge/)).toBeVisible()
  const [native]=(await h.state()).quoteDrafts

  await c.adopt(autonomousPolicy())
  const local=await h.cmd('agent.create',{label:'Synthetic existing draft key'})
  const deniedLocal=await c.tool('cabin.quotes.prepare',{...input,idempotency_key:randomUUID()},{token:local.token})
  assert.equal(deniedLocal.status,403)
  assert.equal(errorCode(deniedLocal),'insufficient_scope')
  const otherBusiness=await accessToken(c,{business:'synthetic-other-cabin'})
  const deniedBusiness=await c.tool('cabin.quotes.prepare',{...input,idempotency_key:randomUUID()},{token:otherBusiness})
  assert.equal(deniedBusiness.status,401)
  assert.deepEqual((await h.state()).quoteDrafts,[native])
  const prepare=async()=>c.tool('cabin.quotes.prepare',{...input,idempotency_key:randomUUID()})
  const answer=await prepare()
  assert.equal(errorCode(answer),null,JSON.stringify(answer.body))
  const agent=answer.result.structuredContent
  assert.equal(agent.price.totalCents,native.price.totalCents)
  assert.deepEqual(agent.price.taxes,native.price.taxes)
  const resource=await c.mcp('resources/read',{uri:'cabin://quotes/'+agent.id})
  assert.equal(errorCode(resource),null,JSON.stringify(resource.body))
  assert.deepEqual(JSON.parse(resource.result.contents[0].text).price,native.price)
  assert.equal((await c.mcp('resources/read',{uri:'cabin://quotes/'+agent.id},{token:otherBusiness})).status,401)
  assert.deepEqual((await h.state()).bookings,before.bookings)
  assert.deepEqual((await h.state()).messages,before.messages)
  assert.deepEqual((await h.state()).staffQuotes,before.staffQuotes)
  assert.equal(await mailCount(),beforeMail)
  assert.equal((await h.send('/book/harbor-house/quote',input)).status,200)
  const audit=(await h.state()).events.filter(e=>e.action==='quote.prepare')
  assert.deepEqual(audit.map(e=>e.entityId).sort(),[native.id,agent.id].sort())

  const other=await h.cmd('property.save',{name:'Other home',ownerName:'Other host',ownerEmail:'other@stay.example',commissionBps:1500})
  await h.cmd('direct.configure',{...quoteHomeConfig(other.id),slug:'other-home'})
  const privateDraft=await h.cmd('quote.prepare',{...input,propertyId:other.id})
  assert.deepEqual((await h.state(staffCookie)).quoteDrafts.map(d=>d.id).sort(),[native.id,agent.id].sort())
  await h.cmd('quote.issue',{draftId:privateDraft.id,revision:privateDraft.revision},staffCookie,404)
  const hiddenDraft=await h.send('/api/cabin/command',{name:'quote.prepare',input:{...input,id:privateDraft.id,revision:privateDraft.revision}},staffCookie)
  const missingDraft=await h.send('/api/cabin/command',{name:'quote.prepare',input:{...input,id:randomUUID(),revision:privateDraft.revision}},staffCookie)
  assert.equal(hiddenDraft.status,404)
  assert.equal(hiddenDraft.value.code,'record_not_found')
  assert.deepEqual(hiddenDraft.value,missingDraft.value)

  await page.goto(h.origin+agent.reviewPath)
  const card=page.locator('#quote-draft-'+agent.id)
  await expect(card.getByText('$583.00',{exact:true})).toBeVisible()
  await expect(card.getByText(/Prepared by/)).toBeVisible()
  const issue=async()=>{
   await card.getByLabel('Quote guest name').fill('Synthetic guest')
   await card.getByLabel('Quote guest email').fill('quote@stay.example')
   await card.getByRole('button',{name:'Issue and email quote',exact:true}).click()
  }
  const reprice=async()=>{
   await card.getByText('Reprice or change dates',{exact:true}).click()
   await card.getByRole('button',{name:'Prepare updated draft',exact:true}).click()
  }
  await h.cmd('direct.configure',{...config,revision:home.revision,nightlyCents:16000})
  await issue()
  await expect(page.getByText(/Rates, terms or availability changed/)).toBeVisible()
  await expect(card.getByText('$583.00',{exact:true})).toBeVisible()
  await reprice()
  await expect(card.getByText('$616.00',{exact:true})).toBeVisible()
  await expect(card.getByText(/Prepared by/)).toHaveCount(0)
  const repriced=(await h.state()).quoteDrafts.find(d=>d.id===agent.id)
  assert.equal(repriced.preparedBy,(await h.state(staffCookie)).actor.id)
  assert.equal(repriced.preparedByLabel,undefined)

  const block=await h.cmd('reservation.request',{...input,kind:'block',note:'Synthetic inventory conflict'})
  await issue()
  await expect(page.getByText(/These nights are no longer available/)).toBeVisible()
  assert.equal(errorCode(await prepare()),'quote_unavailable')
  const denied=await h.send('/api/cabin/command',{name:'quote.prepare',input},h.owner)
  assert.equal(denied.status,409)
  assert.equal(denied.value.code,'quote_unavailable')
  const booking=(await h.state()).bookings.find(b=>b.id===block.bookingId)
  await h.cmd('reservation.cancel',{id:booking.id,revision:booking.revision})
  await issue()
  await expect(page.getByText(/Rates, terms or availability changed/)).toBeVisible()
  assert.equal((await h.state()).staffQuotes.length,0)
  assert.equal(await mailCount(),beforeMail)
  await reprice()
  await expect(page.getByText('Quote draft saved for review below.')).toBeVisible()
  await issue()
  const saved=(await h.state()).staffQuotes[0]
  assert.equal(saved.versions[0].price.totalCents,61600)
  assert.equal(saved.holdBookingId,undefined)
  assert.ok(!(await h.state()).quoteDrafts.some(d=>d.id===agent.id))
  await h.cmd('quote.issue',{draftId:agent.id,revision:agent.revision},h.owner,409)
  await h.cmd('member.save',{id:member.id,revision:member.revision,name:member.name,email:member.email,pmsRole:'reservation',
   propertyIds:[property.id],actions:['reservations:read'],active:true})
  const readOnly=await h.state(staffCookie)
  assert.equal(readOnly.staffQuotes[0].versions[0].price,undefined)
  assert.ok(readOnly.quoteDrafts.some(d=>d.id===native.id))
  const reservations=await h.send('/app/reservations',undefined,staffCookie)
  assert.equal(reservations.status,200)
  assert.match(reservations.text,/Synthetic guest/)
  assert.doesNotMatch(reservations.text,/\$616\.00/)
 }finally{await browser?.close();await h.close()}
})

test('RES-006: staff issue and revise a quote, then a mobile or desktop guest signs and completes one checkout', {timeout:120000},async()=>{
 const browser=await launch()
 try{for(const width of [1440,390]){
  const h=await quoteHarness({assets:true}),staff=await browser.newContext({viewport:{width,height:1000}}),guest=await browser.newContext({viewport:{width,height:1000}})
  try{
   const evidence=process.env.CABIN_QUOTE_SHOTS??'test-results/quotes';await mkdir(evidence,{recursive:true})
   const [name,value]=h.owner.split('=');await staff.addCookies([{name,value,url:h.origin}]);const page=await staff.newPage();page.setDefaultTimeout(12000)
   const {a,b}=await rooms(h,h.p)
   await page.goto(h.origin+'/app/people');const editor=page.locator('article').filter({has:page.getByRole('heading',{name:h.p.name,exact:true})});await editor.getByText('Property details',{exact:true}).click()
   await expect(editor.getByLabel('Room A',{exact:true})).toBeChecked();await expect(editor.getByLabel('Room B',{exact:true})).toBeChecked()
   await editor.getByLabel('Property address',{exact:true}).fill('20 Harbor Road, Ithaca, NY');await Promise.all([page.waitForResponse(r=>r.request().isNavigationRequest()&&new URL(r.url()).pathname==='/app/people'),editor.getByRole('button',{name:'Save property details',exact:true}).click()])
   await page.locator('article').filter({has:page.getByRole('heading',{name:h.p.name,exact:true})}).getByText('Property details',{exact:true}).click()
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'property settings fit viewport')
   await page.screenshot({path:join(evidence,'linked-settings-'+width+'.png'),fullPage:true})
   await sourceRoom(h,a,h.input.start,h.input.end);await unavailable(h,h.home,h.input.start,h.input.end)
   const independent=await h.cmd('reservation.request',{propertyId:b.id,channel:'direct',guestName:'Independent room guest',start:h.input.start,end:h.input.end});assert.equal(independent.status,'accepted')
   await page.goto(h.origin+'/app/calendar?from='+h.input.start);await expect(page.getByText(/Shared inventory/).first()).toBeAttached();await page.getByRole('link',{name:'Earlier',exact:true}).focus();assert.equal(await page.getByRole('link',{name:'Earlier',exact:true}).evaluate(el=>getComputedStyle(el,'::after').opacity),'1');await page.screenshot({path:join(evidence,'room-sale-calendar-'+width+'.png'),fullPage:true})
   const refusal=await guest.newPage();await refusal.goto(h.origin+'/book/'+h.home.slug);await refusal.getByLabel('Arrival',{exact:true}).fill(h.input.start);await refusal.getByLabel('Checkout',{exact:true}).fill(h.input.end);await refusal.getByRole('button',{name:/Check price and availability/}).click();await expect(refusal.getByText(/no longer available/)).toBeVisible();await refusal.screenshot({path:join(evidence,'whole-refused-'+width+'.png'),fullPage:true});await refusal.close()
   await sourceRoom(h,a,h.input.start,h.input.end,true);const independentStay=(await h.state()).bookings.find(v=>v.id===independent.bookingId);await h.cmd('reservation.cancel',{id:independentStay.id,revision:independentStay.revision})
   await page.goto(h.origin+'/app/reservations');await prepareInReservations(page,h.input)
   const form=page.locator('form').filter({has:page.getByRole('button',{name:'Issue and email quote',exact:true})})
   await form.getByLabel('Quote guest name').fill(h.input.guestName);await form.getByLabel('Quote guest email').fill(h.input.email);await form.getByLabel('Hold these nights').check()
   await form.getByRole('button',{name:'Issue and email quote',exact:true}).click()
   await expect(page.getByRole('link',{name:'Open private guest quote'})).toBeVisible()
   await page.screenshot({path:join(evidence,'staff-issued-'+width+'.png'),fullPage:true})
   await page.getByText('Revise dates, guests or expiry',{exact:true}).click();const revise=page.locator('form').filter({has:page.getByRole('button',{name:'Revise and email quote',exact:true})});await revise.getByLabel('Quote guest count').fill('2');await revise.getByRole('button',{name:'Revise and email quote'}).click()
   await page.getByText('Retained quote versions (2)',{exact:true}).click();await expect(page.getByText('$550.00',{exact:true}).first()).toBeVisible()
   await page.screenshot({path:join(evidence,'staff-revised-'+width+'.png'),fullPage:true})
   const quote=(await h.state()).staffQuotes[0],path=await h.link(quote),g=await guest.newPage();g.setDefaultTimeout(12000)
   const cdp=await guest.newCDPSession(g);await cdp.send('Fetch.enable',{patterns:[{urlPattern:'https://checkout.stripe.com/*',requestStage:'Request'}]})
   cdp.on('Fetch.requestPaused',async event=>{const session=[...h.sessions.values()].at(-1);assert.ok(session);assert.ok(!JSON.stringify(event.request.headers).includes(path.split('/').at(-1)),'Stripe receives no private quote path in request headers');await cdp.send('Fetch.fulfillRequest',{requestId:event.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from(`<!doctype html><html><body><h1>Stripe test checkout (synthetic network edge)</h1><a href="${session.success_url}">Complete test payment</a></body></html>`).toString('base64')})})
   await g.route(h.origin+'/book/stay/**',async route=>{if(new URL(route.request().url()).searchParams.has('paid'))h.pay();await route.continue()})
   await g.goto(h.origin+path);await expect(g.getByRole('heading',{name:'Review your stay'})).toBeVisible();await expect(g.getByText('$550.00',{exact:true})).toBeVisible();await expect(g.getByText(/Cancellation policy: 50% cancellation/)).toBeVisible()
   assert.ok(await g.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'guest quote fits viewport')
   await g.screenshot({path:join(evidence,'guest-review-'+width+'.png'),fullPage:true})
   await g.getByLabel('Electronic signature (full name)',{exact:true}).fill(h.input.guestName);await g.getByLabel('I agree to this rental agreement').check();await g.getByRole('button',{name:'Sign and continue to Stripe'}).click();await g.getByRole('link',{name:'Complete test payment'}).click()
   await expect(g.getByRole('heading',{name:'Your stay is confirmed'})).toBeVisible();await g.screenshot({path:join(evidence,'guest-confirmed-'+width+'.png'),fullPage:true})
   await g.goto(h.origin+path);await expect(g.getByRole('heading',{name:'Your stay is confirmed'})).toBeVisible()
   const feeds=[];for(const p of [a,b])feeds.push(await h.cmd('export.publish',{propertyId:p.id}));for(const feed of feeds){const out=await h.send('/ical/'+feed.token+'/airbnb.ics');assert.match(out.text,/BEGIN:VEVENT/)}
   await page.goto(h.origin+'/app/calendar?from='+h.input.start);await page.screenshot({path:join(evidence,'whole-sale-calendar-'+width+'.png'),fullPage:true})
   const state=await h.state();assert.equal(h.creates,1);assert.equal(state.bookings.filter(b=>b.kind==='stay'&&b.status==='confirmed').length,1);assert.equal(state.staffQuotes[0].versions.length,2);assert.equal(state.direct.stays[0].quote.totalCents,55000)
   await page.goto(h.origin+'/app/reservations');await expect(page.getByRole('link',{name:'Open resulting reservation'})).toBeVisible();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'staff quotes fit viewport')
  }finally{await staff.close();await guest.close();await h.close()}
 }}finally{await browser.close()}
})

test('dated native rates and preparation settings govern the guest breakdown and refusal on desktop and phone',{timeout:120000},datedRatesJourney)

test('native pricing settings and channel previews explain fees, direct discounts and floor conflicts',{timeout:120000},async()=>{
 const {pricingBrowserJourney}=await import('./pricing-browser.mjs');await pricingBrowserJourney()
})
