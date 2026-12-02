const privatePath = /^\/(?:stay\/[a-f0-9]{48}|ical\/[a-f0-9]{64}|(?:offers|book\/(?:stay(?:\/agreement)?|quote|verification|domain-proof))\/[a-f0-9-]{72}|owners\/confirm|auth\/confirm)(?:\/|$)/i

/** Keep the public listing address without session or tracking parameters. */
export function publicPriceSource(value: unknown): string | null {
  if (typeof value !== 'string' || !URL.canParse(value)) return null
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || privatePath.test(url.pathname)) return null
  return url.origin + url.pathname
}
