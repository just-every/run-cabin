import { ToolRefusal, type AgentDoorOptions } from '../../modules/agent-door/index.ts'
import type { Bindings } from '../../auth.server'
import { trust } from './trust'

// When the Business ends the link, its last signed policy runs on for up to 15 minutes. The door ends the Business's own
// agents at once. The owner's keys from /agents/keys work under that same policy, so Cabin ends them here at once too.
type Doors = Pick<AgentDoorOptions, 'tools' | 'resources'>

/** Whether the Business ended the link that this Cabin is still deployed with. */
export async function linkEnded(env: Bindings): Promise<boolean> {
  return !!trust(env) && !!await env.DB.prepare('SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=1').first()
}

/** Every tool and record refuses the owner's own keys after that. The door classifies each call before it answers, and
 * again before it carries out one that a person approved. */
export function endWithLink(env: Bindings, { tools, resources }: Doors): Doors {
  async function open(agent: string) {
    if (agent.startsWith('own:') && await linkEnded(env)) throw new ToolRefusal('business_link_ended',
      'The link between this Cabin and its Business was ended, so this key does not work here.', { next: 'Stop work here and tell the person you work for.' })
  }
  return {
    tools: tools.map(tool => ({ ...tool, async classify(args, ctx, completed) { await open(ctx.agent.id); return tool.classify(args, ctx, completed) } })),
    resources: resources?.map(resource => ({ ...resource, async classify(record, ctx) { await open(ctx.agent.id); return resource.classify(record, ctx) } })),
  }
}

/** On /agents/keys, where the owner would otherwise make a key that opens nothing. */
export const linkEndedLine = '<p class="notice" data-link-ended>The link to your Business was ended, so no key works here. Your own script can still prepare drafts with a preparation token. <a href="/app/agent">Open Agent access</a></p>'
