import { createMailSender } from './modules/mail/index.mjs'

const mailOff = { async send() { return { status: 'rejected', provider: 'none', providerMessageId: null, code: 'mail_off' } } }

/** A demo and a local copy use the development sender: it accepts a message and sends nothing. */
export const silentMail = env => env.RER_DEMO === '1' || env.AUTH_LOCAL === 'true'

/** The Business relay delivers to the Business owner only. */
const ownerOnlyMail = env => env.MAIL_PROVIDER === 'rer' && !silentMail(env)

/** On the relay another address is answered like an unknown one: no link, no send, and nothing that says who is a teammate. */
export function operatorMailHooks(env) {
 if (!ownerOnlyMail(env)) return {}
 const toOwner = ({ email }) => email === env.OWNER_EMAIL.trim().toLowerCase()
 return { beforeMagicLink: toOwner, mailReaches: toOwner }
}

/** Whether sign-in mail from this Cabin reaches people other than the owner. */
export function teamMail(env) {
 return Boolean(env.MAIL_PROVIDER !== 'none' && operatorMail(env) && env.MAIL_FROM) && !silentMail(env) && !ownerOnlyMail(env)
}

export function operatorMail(env) {
 if (env.MAIL_PROVIDER === 'none') return mailOff
 if (silentMail(env)) {
  return createMailSender({ provider: 'development', mode: 'development' })
 }
 if (!env.MAIL_PROVIDER || env.MAIL_PROVIDER === 'later' || env.MAIL_PROVIDER === 'development') return undefined
 return {
  async send(message) {
   return createMailSender({ provider: env.MAIL_PROVIDER, mode: 'production', apiKey: env.MAIL_API_KEY, ...(env.MAIL_PROVIDER === 'rer' ? { relayUrl: env.MAIL_RELAY_URL } : {}), ...(env.MAIL_PROVIDER === 'cloudflare' ? { accountId: env.MAIL_ACCOUNT_ID } : {}) }).send(message)
  },
 }
}
