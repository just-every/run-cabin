// The run site (run-cabin.com) `rer build --site` writes: the homepage with its
// Run action, /run, the docs from docs/*.md, and the not-found page. Every Run
// page string and command is in run.json; nothing here reads installation data.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { contractPageHtml } from '../base/contract-page'
import { runPageHtml, siteNotFoundHtml, type RunData, type SiteBuild, type SiteContext } from '../base/run-site'
import type { EditionIdentity } from '../base/identity'
import { identity } from '../identity'
import { DocsArticle } from './docs/DocsArticle'
import { DocsIndex } from './docs/DocsIndex'
import { docsHead, docsPages } from './docs/pages'
import { Landing } from './landing/Landing'
import { STAGE_SCRIPT } from './landing/stages/StageRail'
import run from './run.json'
import { links } from './shell/links'
import { runPricing } from '../base/run-pricing'

// Code cards get their Copy button only when script runs; without it the command is still there to select.
const COPY = "document.querySelectorAll('.docs-copy').forEach(b=>{b.hidden=false;b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(b.closest('.docs-code').querySelector('code').textContent);b.textContent='Copied';setTimeout(()=>{b.textContent='Copy'},1600)}catch{}})})"

/** The run site's own tokens (public/site/theme.css), for Base's Run and not-found pages; no floor art there. */
const siteIdentity: EditionIdentity = { ...identity, theme: '/site/theme.css', band: undefined }
const SHARE_IMAGE = `${identity.runSite}/site/share.jpg`

/** Base writes /run from shared words; Cabin's own line goes in after a place that must exist exactly once. */
function after(html: string, place: string, line: string): string {
  const [before, rest, ...more] = html.split(place)
  if (rest === undefined || more.length) throw new Error(`The Run page needs exactly one ${place}`)
  return before + place + line + rest
}
const MANAGED = '<p class="door-body">We run it for you. '
const MANAGED_NOT_YET = 'Not on Managed yet: live channel calendars, card payments, incoming guest messages, AI drafts, smart locks and QuickBooks sync.'

function cabinRunPage(html: string): string {
  const from = html.indexOf(MANAGED), end = html.indexOf('</p>', from)
  if (from < 0) throw new Error('The Run page has no Managed door.')
  const page = after(html, html.slice(from, end + 4), `<p class="door-body">${MANAGED_NOT_YET}</p>`)
  const facts = page.slice(page.indexOf('<footer class="facts">'), page.indexOf('</footer>'))
  return after(page, facts, `<p><a href="${links.maker}">Part of JustEvery</a></p>`)
}

export function sitePages({ styles, contract }: SiteContext): SiteBuild {
  const data: RunData = { ...run, pricing: runPricing }
  const document = (title: string, description: string, body: ReactElement, script = '') => '<!doctype html>' + renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta name="theme-color" content="#faf7f3" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Cabin" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:image" content={SHARE_IMAGE} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="icon" href="/favicon.ico" sizes="32x32" />
        <link rel="icon" type="image/svg+xml" href="/brand/favicon.svg" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preload" href="/fonts/inter-tight/inter-tight-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/inter/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="stylesheet" href="/fonts/fonts.css" />
        <link rel="stylesheet" href={siteIdentity.theme} />
        {styles.map(href => <link key={href} rel="stylesheet" href={href} />)}
      </head>
      <body>{body}{script ? <script dangerouslySetInnerHTML={{ __html: script }} /> : null}</body>
    </html>,
  )
  const head = (slug?: string) => { const { title, description } = docsHead(slug); return [title, description] as const }
  return {
    pages: [
      { path: '/', html: document('Cabin — Ready before they arrive', identity.tagline, <Landing />, STAGE_SCRIPT) },
      { path: '/run', html: cabinRunPage(runPageHtml(siteIdentity, data, contract)) },
      ...(contract ? [{ path: '/contract', html: contractPageHtml(siteIdentity, data, contract) }] : []),
      { path: '/docs', html: document(...head(), <DocsIndex />) },
      ...docsPages.map(page => ({ path: `/docs/${page.slug}`, html: document(...head(page.slug), <DocsArticle slug={page.slug} />, COPY) })),
      { path: '/404', html: siteNotFoundHtml(siteIdentity, data, contract) },
    ],
    assets: ['fonts', 'brand', 'site', 'favicon.ico', 'apple-touch-icon.png'],
  }
}
