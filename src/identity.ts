// This edition's identity: what its installed Lobby and its run site say.
// The deployment name and colour are the ones setup saves in src/branding.json; replace
// the purpose and tagline with the product's own when it has one.
import type { EditionIdentity } from './base/identity'
import branding from './branding.json'
import site from '../deploy-site.json'

export const identity: EditionIdentity = {
  // The seed's own name, credited in the Lobby footer; `deployment` is the name setup saves.
  product: 'Cabin',
  deployment: branding.name,
  purpose: '{deployment} keeps vacation rental calendars, cleaner turnovers and owner statements together.',
  tagline: 'Open source vacation rental software for hosts and managers.',
  signInPath: '/signin',
  // The run site `rer deploy --site` publishes (deploy-site.json).
  runSite: `https://${site.domain}`,
  // An installed instance serves the Lobby at /.
  installedHome: 'lobby',
  theme: '/rer-theme.css',
  mark: '/brand/mark.svg',
  band: '/brand/band.svg',
  fonts: '/fonts/fonts.css',
  accentColor: branding.primaryColor,
}
