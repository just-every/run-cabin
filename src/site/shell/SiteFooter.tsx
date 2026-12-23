import { Brand } from './Brand'
import { links } from './links'

/** One white row: the lockup, then Docs, Source and the licence; under it who makes Cabin. The product site only: an installation has no such line. */
export function SiteFooter() {
  return <footer className="site-footer">
    <div className="site-wrap"><div className="site-footer-row">
      <Brand size={40} />
      <nav aria-label="Footer"><a href={links.docs}>Docs</a><a href={links.source}>Source</a><a href={links.licence}>MIT licensed</a></nav>
    </div>
    <p className="site-footer-maker"><a href={links.maker}>Part of JustEvery</a></p></div>
  </footer>
}
