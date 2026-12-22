import { stripeEdge } from './stripe-edge.mjs'

/** Conformance only: the card processor, answered inside the test. */
const edge = stripeEdge()
export default { fetch: request => edge.fetch(request) }
