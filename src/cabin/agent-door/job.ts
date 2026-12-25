import { defineTool, ToolRefusal, type ClassAndFacts, type JsonSchema, type ToolContext, type ToolDefinition } from '../../modules/agent-door/index.ts'
import { withMoneyDisplay } from '../../modules/agent-door/page-words.ts'
import type { Bindings } from '../../auth.server'
import { execute } from '../execute'
import { type Actor, type Context, type Data, manager, need } from '../model'
import { commandScope } from '../permissions/commands'
import { permitsProperty } from '../permissions/policy'
import { load } from '../storage'
import { stays } from '../direct/store'
import { nativeActor } from './people'
import { recordUri, type Collection } from './records'

/** What one call is going to do, worked out from the current records: the command a person's screen would send, and what policy and approver need to know. */
export interface Plan {
  command: string
  input: Record<string, unknown>
  classes: ClassAndFacts[]
  home?: string
  recipients?: string[]
  payee?: string
  amountCents?: number
  items: string[]
}
export interface Desk { env: Bindings; actor: Actor; data: Data; context: Context }
export interface Job {
  name: string
  title: string
  description: string
  scope?: 'records:write' | 'money:write'
  classes: ToolDefinition['classes']
  clauses: string[]
  properties: Record<string, JsonSchema>
  required: string[]
  output: Record<string, JsonSchema>
  authority?: ToolDefinition['authority']
  /** Brings records in from another service, so the owner's switch for imports covers it. */
  imports?: true
  /** Mail to people outside the company. The first one an owner's own key sends waits for their yes; `words` say what a lasting yes allows. */
  mails?: { kind: `cabin.${string}`; words: string }
  /** The record to read back afterwards. */
  kind?: Collection
  plan(args: Record<string, any>, desk: Desk): Plan | Promise<Plan>
  /** Must return `id`, the ID of the record in `kind`, and the declared output. */
  result(row: any, desk: Desk, args: Record<string, any>): Record<string, unknown> | Promise<Record<string, unknown>>
}

export const string = { type: 'string', minLength: 1, maxLength: 200 }
export const long = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength })
export const cents = (minimum = 0) => ({ type: 'integer', minimum, maximum: 100000000 })
export const count = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum })
export const day = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }
export const month = { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' }
export const flag = { type: 'boolean' }
export const strings = { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 2000 } }

export const usd = (cents: number) => `USD ${(cents / 100).toFixed(2)}`
export const standard: ClassAndFacts[] = [{ class: 'standard', facts: { measure: 1 } }]
export const money = (measure: number): ClassAndFacts[] => [{ class: 'money', facts: { measure, currency: 'USD', counterparty: 'known' } }]
export const external = (counterparty: 'known' | 'public'): ClassAndFacts[] => [{ class: 'external', facts: { measure: 1, counterparty } }]
/** The named changes, for the person who may have to decide. */
export const changed = (args: Record<string, unknown>, skip: string[] = ['propertyId', 'bookingId']) =>
  Object.entries(args).filter(([key, value]) => value !== undefined && !skip.includes(key)).map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : value}`)
export const homeOf = (data: Data, id: string) => { const home = data.properties.find(row => row.id === id); need(home, 'Home not found', 404); return home }
export async function paidStay(desk: Desk, bookingId: string) {
  const row = (await stays(desk.env.DB)).find(row => row.bookingId === bookingId && permitsProperty(desk.actor, row.propertyId))
  need(row, 'This booking was not paid through Cabin’s booking page, so Cabin holds no payment or deposit for it.', 404)
  return row
}

async function open(env: Bindings, ctx: ToolContext): Promise<Desk> {
  const person = await nativeActor(env, ctx.person)
  manager(person)
  // The sponsor's own grants decide what is possible, company policy decides what waits for a person, and history names the agent.
  const actor: Actor = { ...person, agent: { id: ctx.agent.id, name: ctx.agent.name, label: ctx.actor.label } }
  // A plan is worked out only from homes this sponsor may see, so a refusal never describes another one.
  const all = await load(env.DB), seen = <T extends { propertyId?: string | null }>(rows: T[]) => rows.filter(row => permitsProperty(actor, row.propertyId ?? ''))
  const data: Data = { ...all, properties: all.properties.filter(row => permitsProperty(actor, row.id)), bookings: seen(all.bookings), statements: seen(all.statements), payouts: seen(all.payouts) }
  return { env, actor, data, context: { db: env.DB, actor, before: data, data, queries: [], now: new Date(ctx.now()).toISOString(), entityId: null } }
}
/** Cabin's own refusals say what is wrong in plain words, so the agent gets exactly what a person would read. */
export async function plain<T>(work: () => Promise<T>): Promise<T> {
  try { return await work() } catch (error) {
    const status = Number((error as { status?: number }).status)
    if (error instanceof ToolRefusal || !status) throw error
    throw new ToolRefusal('cabin_refused', (error as Error).message, { status, message: (error as Error).message })
  }
}

/** A Business admits its agents under a policy its owner wrote. An own key may work before there is one, so the door asks first. */
const firstMail = ({ kind, words }: NonNullable<Job['mails']>): ToolDefinition['standing'] => ({ words: { [kind]: words },
  kind: (_args, ctx, classes) => ctx.agent.id.startsWith('own:') && classes.some(item => item.class === 'external') ? kind : null })

export function jobTool(env: Bindings, job: Job): ToolDefinition {
  const prepare = (args: Record<string, unknown>, ctx: ToolContext) => plain(async () => {
    const desk = await open(env, ctx), plan = await job.plan(args, desk)
    await commandScope(env.DB, desk.actor, plan.command, plan.input)
    return { desk, plan }
  })
  const tool = defineTool({
    name: job.name, title: job.title, description: job.description, scope: job.scope ?? 'records:write', readOnly: false,
    inputSchema: { type: 'object', properties: job.properties, required: job.required, additionalProperties: false },
    outputSchema: { type: 'object', properties: { id: string, ...job.output }, required: ['id'], additionalProperties: false },
    classes: job.classes, clauses: job.clauses, ...(job.authority ? { authority: job.authority } : {}), ...(job.imports ? { imports: true } : {}), ...(job.mails ? { standing: firstMail(job.mails) } : {}),
    async classify(args, ctx, completed) {
      // A finished job may have used up what it was planned from; its own evidence stands.
      if (completed) { await plain(() => open(env, ctx)); return [...completed] }
      return (await prepare(args, ctx)).plan.classes
    },
    async revision(_args, ctx) { await nativeActor(env, ctx.person); return (await env.DB.prepare('SELECT version FROM cb_meta WHERE id=1').first<{ version: number }>())!.version },
    async summary(args, ctx) {
      const { desk, plan } = await prepare(args, ctx), home = plan.home ? homeOf(desk.data, plan.home) : undefined
      return { ...(home ? { target: { id: home.id, name: home.name } } : {}), ...(plan.recipients ? { recipients: plan.recipients } : {}), ...(plan.payee ? { payee: plan.payee } : {}),
        ...(plan.amountCents ? { amount: { value: plan.amountCents, currency: 'USD' } } : {}), items: [job.title, ...plan.items] }
    },
    async run(args, ctx) {
      const { desk, plan } = await prepare(args, ctx)
      const row = await plain(() => execute(env, desk.actor, plan.command, plan.input))
      const result = await job.result(row, { ...desk, data: await load(env.DB) }, args)
      if (!job.kind) return { result }
      const uri = recordUri(job.kind, String(result.id))
      ctx.emit(`${job.kind}.changed`, uri, { id: result.id })
      return { result, resources: [{ uri, name: `Cabin ${job.kind}` }] }
    },
  })
  // Every amount in Cabin is in cents; without this the approval page shows a bare number.
  return withMoneyDisplay(tool, { money: { USD: 'minor' }, commitment: { USD: 'minor' }, summary: { USD: 'minor' } })
}
