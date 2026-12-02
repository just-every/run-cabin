import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { applyFirstRun } from '../src/cabin/website/first-run'
import worker from './worker'

export default withFirstRun(worker, {
  apply: applyFirstRun,
  content: {
    about: 'Slow mornings in the hills.',
    email: 'guest-desk@stay.example',
    offers: [{ name: 'Hilltop cabin', description: 'Porch with a view.' }],
  },
})
