import { createOwnerMailProofHandler } from '@runeditrun/rer/modules/operator-auth'
import { nativeHistory } from './cabin/audit/native'
import { rejectedResponse } from './base/rejected-response'
import { createDependencies } from './modules/dependencies/index.mjs'
import { createIdpOwnerClaimHandler, createOwnerClaimHandler } from './modules/owner-claim/index.mjs'
import { businessOpenProof } from './modules/owner-claim/business-open.mjs'
import { trust } from './cabin/agent-door/trust'
import { firstRunResponse } from './base/setup'
import { fontHead } from './base/font-head'
import { fontDocumentResponse } from './base/font-response'
import { themeFrame } from './base/theme-frame'
import { createOperatorAuth, createAuthHandler, createSignInHandler, type AuthConfig, type MailMessage, type MailSender } from './modules/operator-auth/index.mjs'
import { operatorMail, operatorMailHooks } from './mail.server.mjs'
import branding from './branding.json'

// The edition's declared theme (public/rer-theme.css), as Base frames link it.
const theme = { href: '/rer-theme.css', productName: branding.name, accentColor: branding.primaryColor }

export interface Bindings {
 QUICKBOOKS_CLIENT_ID?: string
 QUICKBOOKS_CLIENT_SECRET?: string
 DB: D1Database
 STRIPE_TEST_SECRET_KEY?: string
 STRIPE_SECRET_KEY?: string
 /** Built browser files; hosted deploys run the Worker first (staticAssetResponse). */
 ASSETS?: Fetcher
 CABIN_WORKER_NAME?: string
 RER_DEPLOY_SOURCE?: string
 RER_DEPLOY_FINGERPRINT?: string
 RER_DEPLOY_VERSION?: string
 RER_VERSION?: { id: string }
 IDENTITY_PROVIDER?: string
 AUTH_ORIGIN: string
 AUTH_LOCAL?: string
 RER_DEV_ORIGIN?: string
 /** Local runtimes only: the checkout's key gate and dev identity switch. Deploy refuses both. */
 RER_MODELS_SERVICE?: string
 RER_MODELS_KEY?: string
 RER_DEMO?: string
 RER_DEV_KEY?: string
 RER_DEV_IDENTITY?: string
 RER_INSTALLATION_ID?: string
 RER_MANAGEMENT_ORIGIN?: string
 /** A signed owner claim (the hosted demo's front, RER Managed); set together or not at all. */
 RER_OWNER_CLAIM_PUBLIC_KEYS?: string
 RER_OWNER_CLAIM_ISSUER?: string
 RER_OWNER_CLAIM_INSTALLATION_ID?: string
 RER_OWNER_CLAIM_APP_ORIGIN?: string
 /** `off` keeps agents from bringing records in, whatever the owner chose under Agents. */
 RER_IMPORT_DOOR?: string
 AUTH_ALLOW_LIST?: string
 OWNER_EMAIL: string
 SESSION_SECRET: string
 INSTALLATION_KEY?: string
 INSTALLATION_KEY_PREVIOUS?: string
 SETUP_TOKEN?: string
 MAIL_PROVIDER?: 'development' | 'resend' | 'sendgrid' | 'cloudflare' | 'rer' | 'later' | 'none'
 MAIL_FROM?: string
 MAIL_RELAY_URL?: string
 MAIL_API_KEY?: string
 MAIL_ACCOUNT_ID?: string
 /** The owner's Seam API key: door codes go to connected smart locks (src/cabin/locks.ts). */
 SEAM_API_KEY?: string
 /** Texts to guests after the owner's US A2P registration (src/cabin/inbox/adapters/twilio.ts). */
 TWILIO_ACCOUNT_SID?: string
 TWILIO_AUTH_TOKEN?: string
 TWILIO_FROM?: string
 /** A Booking.com connectivity machine account for guest messages (src/cabin/inbox/adapters/booking.ts). */
 BOOKING_MESSAGING_USER?: string
 BOOKING_MESSAGING_PASSWORD?: string
}

export const runtimeBindings = (env: Bindings): Bindings => env.RER_DEV_ORIGIN && env.AUTH_LOCAL === 'true' ? { ...env, AUTH_ORIGIN: env.RER_DEV_ORIGIN } : env
export const authConfig = (env: Bindings): AuthConfig => ({ dependencies: true, allowList: env.AUTH_ALLOW_LIST?.split(/[\s,]+/).map(email => email.trim().toLowerCase()).filter(Boolean), origin: env.AUTH_ORIGIN, local: env.AUTH_LOCAL === 'true', OWNER_EMAIL: env.OWNER_EMAIL, SESSION_SECRET: env.SESSION_SECRET, INSTALLATION_KEY: env.INSTALLATION_KEY, INSTALLATION_KEY_PREVIOUS: env.INSTALLATION_KEY_PREVIOUS, SETUP_TOKEN: env.SETUP_TOKEN, MAIL_FROM: env.MAIL_FROM, branding: { productName: branding.name, accentColor: branding.primaryColor, signInPath: '/signin', theme: theme.href } })
type MailStatus = Awaited<ReturnType<MailSender['send']>>['status']

type WaitUntil = (promise: Promise<unknown>) => void

export function operatorAuth(env: Bindings, observeMail?: (status: MailStatus) => void, waitUntil?: WaitUntil) {
 const sender = env.MAIL_PROVIDER === 'none' ? undefined : operatorMail(env)
 const mailSender = sender && observeMail ? {
  async send(message: MailMessage) {
   const result = await sender.send(message)
   observeMail(result.status)
   return result
  },
 } : sender
 const link = trust(env)
 return createOperatorAuth({ db: env.DB, config: authConfig(env), mailSender, hooks: operatorMailHooks(env),
  // A signed Open of the linked Business shows that its owner is there, without a mail.
  ...(link ? { businessOpenProof: businessOpenProof({ db: env.DB, trust: link }) } : {}),
  waitUntil,
  clientIp: request => request.headers.get('CF-Connecting-IP') ?? '' })
}

const ownerMailProof = createOwnerMailProofHandler((env: Bindings) => ({
 db: env.DB,
 config: authConfig(env),
 mailSender: operatorMail(env),
 mailProofDeployment: env,
}))

const privateHeaders = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow' }
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
async function html(body: string) {
 const frame = await themeFrame(theme)
 return new Response(`<!doctype html><html lang="en"${frame.htmlClass}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(branding.name)}</title>${fontHead}${frame.head}</head><body><main>${frame.brand}${body}</main></body></html>`, { headers: { ...privateHeaders, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; ${frame.policy}` } })
}

async function handleAuthResponse(request: Request, original: Bindings, waitUntil?: WaitUntil): Promise<Response | null> {
 const env = runtimeBindings(original), url = new URL(request.url)
 // A signed owner claim when its keys are configured; a missing part fails closed.
 if (env.RER_OWNER_CLAIM_PUBLIC_KEYS) {
  const signed = await createOwnerClaimHandler({ db: env.DB, reviewBeforeClaim: true, authConfig: authConfig(env), clientIp: req => req.headers.get('CF-Connecting-IP') ?? '', issuer: env.RER_OWNER_CLAIM_ISSUER ?? '', installationId: env.RER_OWNER_CLAIM_INSTALLATION_ID ?? '', appOrigin: env.AUTH_ORIGIN, expectedEmail: env.OWNER_EMAIL, publicKeys: JSON.parse(env.RER_OWNER_CLAIM_PUBLIC_KEYS) })(request)
  if (signed) return signed
 }
 if (url.pathname.startsWith('/.well-known/rer-') || url.pathname.startsWith('/auth/dependencies/')) {
  const linked = await createDependencies({ db: env.DB, INSTALLATION_KEY: env.INSTALLATION_KEY, INSTALLATION_KEY_PREVIOUS: env.INSTALLATION_KEY_PREVIOUS, origin: env.AUTH_ORIGIN, name: branding.name, provider: env.IDENTITY_PROVIDER, local: env.AUTH_LOCAL === 'true', auth: operatorAuth(env), claimOwner: token => createIdpOwnerClaimHandler({db:env.DB,authConfig:authConfig(env),clientIp:()=>request.headers.get('CF-Connecting-IP')??''})(new Request(env.AUTH_ORIGIN+'/auth/owner-claim',{method:'POST',headers:{Host:new URL(env.AUTH_ORIGIN).host,Origin:env.AUTH_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({token})})) }).handle(request)
  if (linked) return linked
 }
 if (url.pathname === '/auth/owner-claim') return createIdpOwnerClaimHandler({db:env.DB,authConfig:authConfig(env),clientIp:req=>req.headers.get('CF-Connecting-IP')??''})(request)
 // The shared server-rendered sign-in page: plain forms that work before any script.
 if (url.pathname === '/signin') {
  const page = await createSignInHandler(operatorAuth(env, undefined, waitUntil), {
   defaultReturnTo: '/setup',
  })(request)
  if (page) return fontDocumentResponse(page)
 }
 const proof = await ownerMailProof(request, env)
 if (proof) return proof
 if (url.pathname.startsWith('/auth/')) {const auth=operatorAuth(env,undefined,waitUntil);return fontDocumentResponse(await nativeHistory(request,env,auth,()=>createAuthHandler(auth)(request)))}
 if (url.pathname === '/setup' || url.pathname === '/app' || url.pathname.startsWith('/app/')) {
  const setup = await firstRunResponse(request, env, operatorAuth(env), { theme })
  if (setup) return setup
 }

 return null
}

/** With `waitUntil` a sign-in answer does not wait for its mail, so its timing never tells who has an account. */
export async function authResponse(request: Request, original: Bindings, waitUntil?: WaitUntil): Promise<Response | null> {
 const response = await handleAuthResponse(request, original, waitUntil)
 return response ? rejectedResponse(request, response) : null
}
