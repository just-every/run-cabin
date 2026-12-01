import { createMailSender } from './modules/mail/index.mjs'

export function productionMailConfig(env) {
 if (!env.MAIL_PROVIDER || ['none', 'later', 'development'].includes(env.MAIL_PROVIDER)) return undefined
 return { provider: env.MAIL_PROVIDER, mode: 'production', apiKey: env.MAIL_API_KEY,
  ...(env.MAIL_PROVIDER === 'rer' ? { relayUrl: env.MAIL_RELAY_URL } : {}),
  ...(env.MAIL_PROVIDER === 'cloudflare' ? { accountId: env.MAIL_ACCOUNT_ID } : {}) }
}

export function liveMailConfigured(env) {
 if (env.AUTH_LOCAL === 'true' || env.RER_DEMO === '1' || !env.MAIL_FROM?.trim()) return false
 const config = productionMailConfig(env)
 if (!config) return false
 try { createMailSender(config); return true } catch { return false }
}
