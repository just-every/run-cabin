/** A synthetic Stripe at the network edge: checkout, payment intents, refunds and payouts. No request leaves the test. */
export function stripeEdge(clock = () => Date.now()) {
 const sessions = new Map(), payments = new Map(), refunds = new Map(), payouts = [], calls = []
 const state = { refundStatus: 'succeeded', holdDays: 7, decline: false, loseAnswer: false }
 const last = path => path.split('/').at(-1)
 const metadata = form => Object.fromEntries([...form].filter(([key]) => key.startsWith('metadata[')).map(([key, value]) => [key.slice(9, -1), value]))
 async function fetch(request) {
  const url = new URL(request.url), path = url.pathname, id = path.split('/')[3]
  if (url.hostname !== 'api.stripe.com') return new Response('{}', { status: 502 })
  const form = new URLSearchParams(request.method === 'POST' ? await request.text() : '')
  calls.push(request.method + ' ' + path)
  if (path === '/v1/balance') return Response.json({ object: 'balance', livemode: false })
  if (path === '/v1/checkout/sessions') {
   let amount = 0
   for (const [key, value] of form) if (key.endsWith('[unit_amount]')) amount += Number(value)
   const paid = { id: 'pi_rent_' + sessions.size, status: 'succeeded', amount_received: amount, amount, currency: 'usd', payment_method: 'pm_test' }
   const session = { id: 'cs_' + sessions.size, url: 'https://checkout.stripe.com/c', metadata: metadata(form), customer: 'cus_test', status: 'complete', payment_status: 'paid', payment_intent: paid }
   sessions.set(session.id, session); payments.set(paid.id, paid)
   return Response.json(session)
  }
  if (path.startsWith('/v1/checkout/sessions/')) return Response.json(sessions.get(last(path)))
  if (path === '/v1/payment_intents' && request.method === 'GET') return Response.json({ data: [...payments.values()].filter(p => p.customer === url.searchParams.get('customer')), has_more: false })
  if (path === '/v1/payment_intents') {
   if (state.decline) return Response.json({ error: { type: 'card_error', code: 'card_declined', message: 'Your card was declined.' } }, { status: 402 })
   const amount = Number(form.get('amount')), manual = form.get('capture_method') === 'manual'
   const intent = { id: (manual ? 'pi_damage_' : 'pi_extra_') + payments.size, status: manual ? 'requires_capture' : 'succeeded', amount, amount_received: manual ? 0 : amount, amount_capturable: manual ? amount : 0, currency: 'usd', payment_method: 'pm_test', customer: form.get('customer'), metadata: metadata(form),
    latest_charge: manual ? { payment_method_details: { card: { capture_before: Math.floor(clock() / 1000) + state.holdDays * 86400 } } } : { id: 'ch_' + payments.size } }
   payments.set(intent.id, intent)
   if (state.loseAnswer) { state.loseAnswer = false; return Response.json({ error: { type: 'api_error', message: 'Try again.' } }, { status: 500 }) }
   return Response.json(intent)
  }
  if (path.startsWith('/v1/payment_intents/')) {
   const intent = payments.get(id)
   if (path.endsWith('/capture')) Object.assign(intent, { status: 'succeeded', amount_received: Number(form.get('amount_to_capture')), amount_capturable: 0 })
   if (path.endsWith('/cancel')) intent.status = 'canceled'
   return Response.json(intent)
  }
  if (path === '/v1/refunds' && request.method === 'POST') {
   const refund = { id: 're_' + refunds.size, payment_intent: form.get('payment_intent'), amount: Number(form.get('amount')), currency: 'usd', status: state.refundStatus, metadata: metadata(form) }
   refunds.set(refund.id, refund)
   return Response.json(refund)
  }
  if (path === '/v1/refunds') return Response.json({ data: [...refunds.values()].filter(r => r.payment_intent === url.searchParams.get('payment_intent')), has_more: false })
  if (path.startsWith('/v1/refunds/')) return Response.json(refunds.get(id))
  if (path === '/v1/payouts') return Response.json({ data: payouts.map(({ rows, ...payout }) => payout), has_more: false })
  if (path === '/v1/balance_transactions') return Response.json({ data: payouts.find(p => p.id === url.searchParams.get('payout')).rows, has_more: false })
  return Response.json({ error: { type: 'unexpected ' + path } }, { status: 404 })
 }
 /** One paid-out balance line, as Stripe reports it. */
 const row = (type, intent, amount, fee) => ({ id: 'txn_' + type + intent, type, currency: 'usd', amount, fee, net: amount - fee, source: { id: type + intent, payment_intent: intent } })
 return { fetch, sessions, payments, refunds, payouts, calls, state, row }
}
