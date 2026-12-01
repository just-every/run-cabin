import { promotionDue } from '../src/cabin/promotions/payments'
import { authResponse, type Bindings } from '../src/auth.server'
import { cabinResponse } from '../src/cabin/http'
import { directDue } from '../src/cabin/direct/payments'
import { syncDue } from '../src/cabin/channels'
import { CLOSURE_CRON, sweepClosureExceptions } from '../src/cabin/channel-agent/closures'
import { settle } from '../src/cabin/settle'
import { emailHandler, pollChannels } from '../src/cabin/inbox/inbound'
import { cabinAgentResponse, cabinBusinessSettings } from '../src/cabin/agent-door/index'
export default {
  async fetch(request: Request, env: Bindings) {
    return await cabinBusinessSettings(env).handle(request) ?? await cabinAgentResponse(request, env)
      ?? await authResponse(request, env) ?? await cabinResponse(request, env) ?? new Response('Not found', { status: 404 })
  },
  async scheduled(controller: ScheduledController, env: Bindings) {
    if (controller.cron === CLOSURE_CRON) return sweepClosureExceptions(env.DB)
    await Promise.all([syncDue(env),directDue(env),pollChannels(env)])
    await promotionDue(env)
    await settle(env)
  },
  async email(message: ForwardableEmailMessage, env: Bindings) { await emailHandler(message, env) },
}
