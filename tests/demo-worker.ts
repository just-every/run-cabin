// The test Worker under modules/demo, as src/server.ts wraps the deployed one.
import { withDemo } from '../src/modules/demo/index.mjs'
import worker from './worker'
import { seedDemo } from '../src/demo'

// Count Stripe attempts before the demo's global fetch guard can suppress them.
const fetchWithDemoGuard = globalThis.fetch
let paymentRequests = 0
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString())
  if (url.hostname === 'stripe.com' || url.hostname.endsWith('.stripe.com')) {
    paymentRequests++
    throw new Error('Unexpected Stripe request in Cabin Demo')
  }
  return fetchWithDemoGuard(input, init)
}

const demo = withDemo(worker, { seed: seedDemo })
export default {
  ...demo,
  fetch(...args: Parameters<typeof worker.fetch>) {
    if (new URL(args[0].url).pathname === '/__test/payment-requests') return Response.json(paymentRequests)
    return demo.fetch(...args)
  },
}
