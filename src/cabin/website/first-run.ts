import type { FirstRunContent } from '@runeditrun/rer/modules/first-run'
import type { Bindings } from '../../auth.server'
import branding from '../../branding.json'
import { event } from '../audit/write'
import { newId, need, query, text } from '../model'
import { bookingSite, publicContact, type BookingSite, type SitePage } from './store'

const installer = { id: 'cabin:installer', role: 'system', isAgent: false, operatorVersion: 0 }
const action = 'first_run.booking_site'

export async function installedGuestSite(db: D1Database) {
  return !!await db.prepare('SELECT 1 FROM cb_events WHERE action=? AND actor_id=? LIMIT 1')
    .bind(action, installer.id).first()
}

function offerPage(offers: unknown): SitePage[] {
  if (!Array.isArray(offers) || !offers.length) return []
  const body = offers.map(offer => {
    const name = text(offer.name, 'company offer name', 160)
    const description = offer.description
    if (description == null || (typeof description === 'string' && !description.trim())) return name
    return name + '\n' + text(description, 'company offer description', 12000)
  }).join('\n\n')
  need(body.length <= 12000, 'Keep the company offer names and descriptions within 12,000 characters in total')
  return [{ slug: 'stays-and-services', title: 'Stays and services', body, description: '' }]
}

export async function applyFirstRun({ DB }: Bindings, content: FirstRunContent) {
  if (await bookingSite(DB)) return
  const pages = offerPage(content.offers)
  const contact = publicContact(content.email, content.phone, content.website)
  if (!content.name && !content.about && !pages.length && !Object.keys(contact).length) return

  const site: BookingSite = {
    revision: newId(),
    name: branding.name,
    intro: typeof content.about === 'string' ? content.about : '',
    color: branding.primaryColor,
    origin: '',
    domainVerified: false,
    domainChallenge: '',
    seoDescription: '',
    analytics: false,
    privacy: '',
    guestHome: true,
    contact,
    pages,
    listings: [],
  }
  const audit = event(installer, action, new Date().toISOString(), {
    kind: 'booking-site', id: 'booking-site', revision: site.revision,
  }, query('changes() = 1'))
  // D1 batches run in one transaction. Only the insertion winner writes an
  // audit event, and a failed audit rolls back the website.
  await DB.batch([
    DB.prepare("INSERT INTO cb_booking_site(id,data) VALUES('site',?) ON CONFLICT(id) DO NOTHING").bind(JSON.stringify(site)),
    DB.prepare(audit.sql).bind(...audit.params),
  ])
}
