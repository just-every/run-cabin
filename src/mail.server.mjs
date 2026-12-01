import { createMailSender } from './modules/mail/index.mjs'
import { productionMailConfig } from './mail-config.mjs'

const mailOff = { async send() { return { status: 'rejected', provider: 'none', providerMessageId: null, code: 'mail_off' } } }

export function operatorMail(env) {
 if (env.MAIL_PROVIDER === 'none') return mailOff
 if (env.RER_DEMO === '1' || env.AUTH_LOCAL === 'true') {
  return createMailSender({ provider: 'development', mode: 'development' })
 }
 const config = productionMailConfig(env)
 if (!config) return undefined
 return {
  async send(message) {
   return createMailSender(config).send(message)
  },
 }
}
