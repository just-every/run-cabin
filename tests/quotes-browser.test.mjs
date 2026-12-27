import {datedRatesJourney} from './direct-rules-browser.mjs'
import { rooms, sourceRoom, unavailable } from './capacity-support.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { quoteHarness } from './quotes-support.mjs'

test('RES-006: staff issue and revise a quote, then a mobile or desktop guest signs and completes one checkout', {timeout:120000},async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CABIN_CHROMIUM?{executablePath:process.env.CABIN_CHROMIUM}:{}),args:['--use-mock-keychain','--password-store=basic',...(process.env.CABIN_CHROMIUM?['--no-sandbox']:[])]})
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
   await page.goto(h.origin+'/app/reservations');await page.getByText('Issue an itemized quote',{exact:true}).click()
   const form=page.locator('form').filter({has:page.getByRole('button',{name:'Issue and email quote',exact:true})})
   await form.getByLabel('Quote home').selectOption(h.p.id);await form.getByLabel('Quote guest name').fill(h.input.guestName);await form.getByLabel('Quote guest email').fill(h.input.email)
   await form.getByLabel('Quote arrival').fill(h.input.start);await form.getByLabel('Quote checkout').fill(h.input.end);await form.getByLabel('Quote guest count').fill('3');await form.getByLabel('Hold these nights').check()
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

test('RES-004: compare a saved stay, an adjacent seasonal preview and a draft departure without replacing terms', async () => {
 const { stayPreviewJourney } = await import('./stay-preview.mjs')
 await stayPreviewJourney()
})

test('the nightly rate planner uploads, fits desktop and phone layouts, and publishes', {timeout:120000}, async () => {
 const {harness}=await import('./harness.mjs')
 const {pricingHome}=await import('./pricing-support.mjs')
 const h=await harness({assets:true,now:'2030-01-01T17:00:00Z'})
 let browser
 try{
  await pricingHome(h)
  browser=await chromium.launch({headless:true,...(process.env.CABIN_CHROMIUM?{executablePath:process.env.CABIN_CHROMIUM}:{}),args:['--use-mock-keychain','--password-store=basic',...(process.env.CABIN_CHROMIUM?['--no-sandbox']:[])]})
  const page=await browser.newPage({viewport:{width:390,height:900}})
  page.setDefaultTimeout(12000)
  const [name,value]=h.owner.split('=')
  await page.context().addCookies([{name,value,url:h.origin}])
  await page.goto(h.origin+'/app/direct')
  await page.getByText('Nightly rate planner',{exact:true}).click()
  await page.getByLabel(/Rate source/).fill('Synthetic calendar forecast')
  await page.getByLabel('Dated USD rate CSV').setInputFiles({
   name:'forecast.csv',mimeType:'text/csv',buffer:Buffer.from('date,rate_usd\n2030-02-01,220.35\n2030-02-02,240.51\n'),
  })
  await page.getByRole('button',{name:'Upload rate draft'}).click()
  const calendar=page.getByRole('table',{name:'February 2030 rates'})
  await expect(calendar.getByText('$220.35',{exact:true})).toBeVisible()
  for(const width of [390,1440]){
   await page.setViewportSize({width,height:900})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'calendar fits viewport '+width)
  }
  await page.setViewportSize({width:390,height:900})
  await page.getByLabel('I approve these nightly rates for new direct quotes.').check()
  await page.getByRole('button',{name:'Approve and publish rates'}).click()
  await expect(page.getByText('Nightly rates published for new direct quotes.')).toBeVisible()
  await expect(page.getByText('Published direct rates',{exact:true})).toBeVisible()
 }finally{await browser?.close();await h.close()}
})

test('the rate comparison fits desktop and phone and accepts a public price through the staff form',{timeout:120000},async()=>{
 const {harness}=await import('./harness.mjs'),{pricingHome}=await import('./pricing-support.mjs')
 const h=await harness({assets:true,now:'2030-01-01T17:00:00Z'})
 try{
  const p=await pricingHome(h)
  const browser=await chromium.launch({headless:true,executablePath:process.env.CABIN_CHROMIUM,args:process.env.CABIN_CHROMIUM?['--no-sandbox']:[]})
  try{
   const [name,value]=h.owner.split('=')
   for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:900}})
    try{
     await context.addCookies([{name,value,url:h.origin}])
     const page=await context.newPage()
     await page.goto(h.origin+'/app/direct')
     await page.getByRole('link',{name:'Compare rates across channels'}).click()
     await expect(page.getByRole('heading',{name:'Cross-channel rate comparison'})).toBeVisible()
     const table=page.getByRole('table',{name:'Expected nightly rates in USD'})
     await expect(table.getByRole('row')).toHaveCount(61)
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'rate comparison fits viewport')
     const stalePage=width===1440?await context.newPage():null
     if(stalePage)await stalePage.goto(page.url())
     const submit=async (tab,nightly)=>{
      const form=tab.locator('form').filter({has:tab.getByRole('button',{name:'Save observation'})})
      await form.getByLabel('Channel observed').selectOption(width===1440?'airbnb':'booking-com')
      await form.getByLabel('Public price URL').fill('https://stays.example/'+p.home.slug)
      await form.getByLabel('Nightly rate (USD)').fill(nightly)
      await form.getByLabel('Cleaning per stay (USD)').fill('75.01')
      await form.getByLabel('Per extra guest per night (USD)').fill('20.01')
      await form.getByRole('button',{name:'Save observation'}).click()
     }
     await submit(page,'180.01')
     await expect(page.getByRole('status').filter({hasText:'Public price observation saved.'})).toBeVisible()
     await expect(table.getByText('Matches expected')).toHaveCount(width===1440?1:2)
     if(stalePage){
      await submit(stalePage,'190.01')
      await expect(stalePage.getByRole('alert').filter({hasText:'The observation changed.'})).toBeVisible()
      await expect(stalePage.getByText('No open discrepancies for this home.')).toBeVisible()
      await submit(stalePage,'190.01')
      await expect(stalePage.getByText('Observed: $190.01 nightly', {exact:false})).toBeVisible()
      await page.reload()
      await submit(page,'180.01')
      await expect(table.getByText('Matches expected')).toHaveCount(1)
     }
    }finally{await context.close()}
   }
  }finally{await browser.close()}
 }finally{await h.close()}
})
