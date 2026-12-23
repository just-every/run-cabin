// The run site (run-cabin.com) as `rer build --site` writes it: a visitor reaches /run from the homepage's
// primary action, every page's links and files resolve inside the site, and no page links an instance-only route.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('../..', import.meta.url).pathname
const site = join(root, 'dist/site')
const pages = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? pages(join(dir, entry.name)) : entry.name.endsWith('.html') ? [join(dir, entry.name)] : [])
const served = path => [path, `${path}.html`, join(path, 'index.html')].some(candidate => existsSync(join(site, candidate)) && !candidate.endsWith('/'))
const attrs = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map(match => match[1].replaceAll('&amp;', '&'))

test('the run site builds, its primary action opens /run, and every link and file it names resolves', () => {
  execFileSync(join(root, 'node_modules/.bin/rer'), ['build', '--site'], { cwd: root, stdio: 'pipe' })
  const home = readFileSync(join(site, 'index.html'), 'utf8')
  assert.match(home, /<a class="site-pill" href="\/run">/, 'the homepage leads with Run Cabin to /run')
  assert.ok(served('run'), '/run is built')
  const words = html => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ')
  const promises = words(home)
  assert.match(promises, /Cabin syncs Airbnb, Vrbo and Booking\.com calendars, drafts replies to your guests, .* turns payout reports into owner statements\./)
  assert.match(promises, /Not yet Channel messages, Expedia, hotel room types and built-in dynamic pricing\./)
  assert.doesNotMatch(promises, /PriceLabs|Seconds later|answers your guests|every payout into|rate limited|All channels in sync/, 'the homepage promises only what Cabin does')
  assert.ok(attrs(home, 'href').includes('https://demo.run-cabin.com/'), 'Try the demo opens the hosted demo')
  const run = words(readFileSync(join(site, 'run.html'), 'utf8'))
  assert.match(run, /Managed By request We run it for you\. [^$]*Not on Managed yet: live channel calendars, card payments, incoming guest messages, AI drafts, smart locks and QuickBooks sync\. US\$/, 'the Managed door names what it lacks before its price')
  const all = pages(site)
  assert.ok(all.length > 3, 'the homepage, /run, the docs and the not-found page')
  for (const file of all) {
    const html = readFileSync(file, 'utf8'), where = relative(site, file)
    const refs = [...attrs(html, 'href'), ...attrs(html, 'src'), ...attrs(html, 'srcSet').concat(attrs(html, 'srcset')).flatMap(set => set.split(',').map(part => part.trim().split(/\s+/)[0]))]
    if (!['contract.html', '404.html'].includes(where)) assert.equal(html.split('<a href="https://justevery.com/cabin/">Part of JustEvery</a>').length, 2, `${where} says once in its footer who makes Cabin`)
    for (const ref of refs.filter(ref => ref.startsWith('/') && !ref.startsWith('//'))) {
      const path = decodeURIComponent(ref.split(/[?#]/)[0])
      assert.doesNotMatch(path, /^\/(signin|login|sign-in|setup|app|auth)(\/|$)/, `${where} links the instance-only ${path}`)
      if (path !== '/') assert.ok(served(path), `${where} names ${path}, which the site does not serve`)
    }
  }
})
