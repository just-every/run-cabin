import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { applyFirstRun } from '../src/cabin/website/first-run'
import type { Bindings } from '../src/auth.server'
import worker from './worker'

const company = {
  about: 'Slow mornings in the hills.',
  email: 'guest-desk@stay.example',
  phone: '+1 (207) 555-0142 ext. 12',
  website: new URL('https://stays.example/' + '旅'.repeat(40)).href,
  offers: [{ name: 'Hilltop cabin', description: 'Porch with a view.' }],
}
const regular = withFirstRun(worker, { apply: applyFirstRun, content: company })
const blankDescription = withFirstRun(worker, {
  apply: applyFirstRun,
  content: { ...company, offers: [{ name: 'Lakeside lodge', description: '  ' }] },
})

export default {
  ...worker,
  fetch(request: Request, env: Bindings & { CABIN_TEST_EMPTY_DESCRIPTION?: string }) {
    return (env.CABIN_TEST_EMPTY_DESCRIPTION ? blankDescription : regular).fetch(request, env)
  },
}
