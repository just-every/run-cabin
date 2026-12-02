// The test Worker with a company's first-run content bundled, as src/server.ts wraps the app.
import worker from './worker'
import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { applyFirstRun } from '../src/cabin/first-run'
import { runtimeBindings, type Bindings } from '../src/auth.server'

const variants = {
  standard: {
    name: 'Birchwood Stays',
    timeZone: 'America/Denver',
    address: '218 Elk Horn Rd, Breckenridge, CO 80424',
    email: 'stays@birchwood.example',
    website: 'https://birchwood.example',
    about: 'Timber cabins in Summit County, managed directly by the owners.',
    offers: [
      {
        name: 'Elk Horn Cabin',
        price: 240,
        cleaning: 120,
        maxGuests: 6,
        minNights: 2,
        description: 'Three-bedroom timber cabin five minutes from the trailhead.',
        amenities: ['Wi-Fi', 'Hot tub', 'Fireplace'],
      },
    ],
    houseRules: 'Check-in after 4:00 pm, check-out by 10:00 am. No smoking. Quiet hours 10:00 pm to 8:00 am.',
  },
  emptyOffers: {
    name: 'Birchwood Stays',
    offers: [],
  },
}

type TestBindings = Bindings & { CABIN_FIRST_RUN_CASE?: keyof typeof variants }
const wrapped = new Map(Object.entries(variants).map(([key, content]) => [
  key,
  withFirstRun<TestBindings, typeof worker>(worker, {
    content,
    apply: (env, given) => applyFirstRun(runtimeBindings(env), given),
  }),
]))

export default {
  fetch(request: Request, env: TestBindings) {
    return wrapped.get(env.CABIN_FIRST_RUN_CASE ?? 'standard')!.fetch(request, env)
  },
}
