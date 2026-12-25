import { createAgentDoor, isAgentDoorPath, type AgentDoorOptions } from '../../modules/agent-door/index.ts'
import { createBusinessSettings } from '../../modules/business-settings/index.ts'
import { runtimeBindings, type Bindings } from '../../auth.server'
import { principal } from '../credentials'
import { cabinPeople, cabinTeam } from './people'
import { cabinResources } from './records'
import { cabinPrompts } from './prompts'
import { cabinTools } from './tools'
import { agentDocs } from './docs'
import { agentCatalogue, catalogueInstructions } from './catalogue'
import { trust } from './trust'
import { endWithLink, linkEnded, linkEndedLine } from './link-ended'
import { aiHold } from '../ai-hold'
import { ownAiLine } from '../ai-hold-ui'

const limits = { requestsPerMinute: 600, maxBodyBytes: 1048576 }

const notTools = [
  { clauses: ['MIGRATE-001', 'MIGRATE-002', 'MIGRATE-003', 'MIGRATE-004', 'MIGRATE-005', 'MIGRATE-006', 'MIGRATE-007'], reason: 'import-door' as const },
  { clauses: ['MOBILE-001'], reason: 'device' as const },
  { clauses: ['INTERFACE-001', 'SITE-002'], reason: 'screen' as const },
  { clauses: ['HTTP-001', 'RUNTIME-001', 'OPEN-001', 'DATA-001'], reason: 'installation' as const },
]

export function cabinAgentOptions(original: Bindings): AgentDoorOptions {
  const env = runtimeBindings(original)
  return { seed: 'cabin', name: 'Cabin', specialist: 'rental operations coordinator',
    db: env.DB, origin: env.AUTH_ORIGIN, trust: trust(env), people: cabinPeople(env),
    capabilities: ['tools', 'resources', 'prompts', 'policy', 'pause', 'audit', 'idempotency'],
    ...endWithLink(env, { tools: cabinTools(env), resources: cabinResources(env) }), prompts: cabinPrompts, notTools, limits,
    // The owner makes a key at /agents/keys. "Look only" opens records and no tool that writes. "Look and work" opens
    // every job of a rental month; company policy decides which of them wait for a person.
    ownKeys: { look: ['records:read'], work: ['drafts:write', 'records:write', 'money:write'] },
    // The owner turns imports off and on under Agents. RER_IMPORT_DOOR=off closes them for the whole installation.
    imports: { setting: env.RER_IMPORT_DOOR },
    // Existing local keys retain only the three draft verbs; they cannot gain resource scopes.
    async localCredentials(request) {
      if (!request.headers.get('authorization')?.startsWith('Bearer cabin_')) return null
      try {
        const actor = await principal(request, env, true)
        const key = await env.DB.prepare('SELECT label FROM cb_agent_keys WHERE id=?').bind(actor.keyId).first<{ label: string }>()
        return { sponsor: { id: actor.id }, agent: { id: `cabin-key:${actor.keyId}`, name: key!.label }, scopes: ['drafts:write'] }
      } catch { return null }
    },

  }
}

export function cabinAgentDoor(env: Bindings) {
  const options = cabinAgentOptions(env), door = createAgentDoor(options)
  return { ...door, async handle(request: Request) {
    const response = await door.handle(request), path = new URL(request.url).pathname
    // Base's page speaks of agents only. Until it takes such a line itself, Cabin adds what they mean for its own AI.
    if (path === '/agents' && request.method === 'GET' && response?.ok) {
      const headers = new Headers(response.headers), line = ownAiLine(await aiHold(runtimeBindings(env))); headers.delete('content-length')
      return new Response((await response.text()).replace(/<p data-agents-state>[^<]*<\/p>/, state => state + line), { status: response.status, headers })
    }
    // Nor does Base's page of the owner's keys know that they end with the link.
    if (path === '/agents/keys' && request.method === 'GET' && response?.ok && await linkEnded(runtimeBindings(env))) {
      const headers = new Headers(response.headers); headers.delete('content-length')
      return new Response((await response.text()).replace(/<p class="lead">.*?<\/p>/s, lead => lead + linkEndedLine), { status: response.status, headers })
    }
    if (path !== '/mcp' || !response?.ok || !response.headers.get('content-type')?.includes('application/json')) return response
    // Discovery and initialize share the public registry projection, never fixture arguments.
    const body = await response.clone().json() as { result?: { instructions?: string } }
    if (typeof body.result?.instructions !== 'string') return response
    body.result.instructions += ' ' + catalogueInstructions(agentCatalogue(options))
    return Response.json(body, { status: response.status, headers: response.headers })
  } }
}

/** Unconfigured installations still serve their native health and installation pages. */
export async function cabinAgentResponse(request: Request, env: Bindings): Promise<Response | null> {
  const path = new URL(request.url).pathname
  if (path === '/docs/agents') return agentDocs(request, cabinAgentOptions(env))
  if (!isAgentDoorPath(path)) return null
  return cabinAgentDoor(env).handle(request)
}

export function cabinBusinessSettings(original: Bindings) {
  const env = runtimeBindings(original)
  const binding = trust(env)
  return createBusinessSettings({ db: env.DB, trust: binding ? { v: 1, issuer: binding.issuer, audience: binding.appOrigin, subject: binding.installationId, email: env.OWNER_EMAIL, keys: binding.publicKeys } : null,
    business: { settings: 1, values: ['display_name'], team: { roles: { admin: 'manager', member: 'cleaner' } } }, team: cabinTeam(env) })
}
