import type { Bindings } from '../auth.server'
import { type Actor, type Context, fail, guard, query, type Query } from './model'
import { mutate, RECORDS_CHANGED } from './storage'
// Whoever stops or pauses the agents stops Cabin's own AI too: AI drafts and
// automatic replies in the inbox, recovery wording and the channel browser
// agent. This file alone decides whether it stands still. Every path asks
// aiHold before it starts anything and writes through mutateAi, which asks the
// same SQL again inside the commit.
// A preparation token of an outside agent stands still for the same presses.
// It asks keyOpen, and what keyOpen returns goes into its commit.
/** 'here': Pause at /agents. 'business': "Stop all agent work" in this installation's Business, a signed pause that keeps
 * the link and ends with Resume there. 'stopped': the link to the Business was ended. No Resume can come from there any
 * more, so the owner goes on in the Inbox (inbox.ai.resume). */
export type AiHold = 'here' | 'business' | 'stopped'
const tables = ['agent_door_state', 'bs_settings']
/** One SQL expression: who holds Cabin's own AI now, or NULL. A policy that ran out or never came holds nothing. Neither
 * does another installation's policy, nor the last pause of a Business whose link was ended, once the owner let the AI go on here.
 * With `key`, an ID of cb_agent_keys as SQL: who holds that preparation token. The owner's word for Cabin's own AI lets
 * no outside agent in, so the end of the link ends every token made before it for good. One the owner makes afterwards works. */
async function holdSql(env: Bindings, key?: Query): Promise<Query> {
 const found = (await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?)`).bind(...tables).all<{ name: string }>()).results.map(row => row.name)
 const door = found.includes(tables[0]), settings = found.includes(tables[1])
 const stopped = settings ? 'EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=1)' : '0'
 const ended = !settings ? '0' : key ? `EXISTS(SELECT 1 FROM cb_agent_keys k JOIN bs_settings b ON b.singleton=1 WHERE k.id=${key.sql} AND k.created_at>CAST(round(unixepoch(b.applied_at,'subsec')*1000) AS INTEGER))`
  : "EXISTS(SELECT 1 FROM cb_records r JOIN bs_settings b ON b.singleton=1 AND b.stopped=1 WHERE r.kind='inbox' AND r.id='inbox' AND json_extract(r.data,'$.aiAfterStop.stop')=b.token)"
 return query(`CASE WHEN ${stopped} AND NOT ${ended} THEN 'stopped'${door ? ` WHEN EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND local_paused<>0) THEN 'here'
  WHEN NOT ${stopped} AND EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND json_extract(envelope,'$.paused')=1 AND json_extract(envelope,'$.iss')=? AND json_extract(envelope,'$.sub')=?) THEN 'business'` : ''} END`,
  ...(settings && key ? key.params : []), ...(door ? [env.RER_OWNER_CLAIM_ISSUER ?? '', env.RER_OWNER_CLAIM_INSTALLATION_ID ?? ''] : []))
}
export async function aiHold(env: Bindings): Promise<AiHold | null> {
 const hold = await holdSql(env)
 return (await env.DB.prepare(`SELECT ${hold.sql} AS hold`).bind(...hold.params).first<{ hold: AiHold | null }>())?.hold ?? null
}
/** Refuses the commit it is part of when the answer is no longer `expected`. */
export async function aiHoldGuard(env: Bindings, expected: AiHold | null): Promise<Query> {
 const hold = await holdSql(env)
 return guard(`(${hold.sql}) IS ?`, ...hold.params, expected)
}
/** Commits with what holds the AI at that moment. A Stop, a Resume or another commit in between is read again. */
export async function mutateAi<T>(env: Bindings, actor: Actor, name: string, change: (c: Context, hold: AiHold | null) => T | Promise<T>, audit?: (result: T) => boolean): Promise<T> {
 for (let attempt = 1; ; attempt++) {
  const hold = await aiHold(env)
  try { return await mutate(env.DB, actor, name, async c => { c.queries.push(await aiHoldGuard(env, hold)); return change(c, hold) }, audit) }
  catch (error) { if ((error as Error).message !== RECORDS_CHANGED || attempt === 5) throw error }
 }
}
const WHY: Record<AiHold, string> = {
 here: 'Agents are paused in this Cabin, so Cabin’s own AI is paused too. It goes on when the owner resumes agents under Agents.',
 business: '“Stop all agent work” is on in your Business, so Cabin’s own AI is paused too. It goes on after Resume there.',
 stopped: 'The link to your Business was ended, so Cabin’s own AI stopped too. The owner can let it go on in the Inbox.',
}
export const aiHoldWhy = (hold: AiHold) => WHY[hold]
const KEY_WHY: Record<AiHold, string> = {
 here: 'Agents are paused in this Cabin, so this token changes nothing here. It works again when the owner resumes agents under Agents.',
 business: '“Stop all agent work” is on in the Business of this Cabin, so this token changes nothing here. It works again after Resume there.',
 stopped: 'The link to the Business was ended after this token was made, so it changes nothing here any more. The owner can make a new one under Agent access.',
}
export const keyHoldWhy = (hold: AiHold) => KEY_WHY[hold]
/** Who holds the preparation token whose ID this SQL names. For the owner's list. */
export const keyHoldSql = (env: Bindings, id: string) => holdSql(env, query(id))
/** Refuses the change a preparation token asks for while agents are paused or stopped. The guard it returns goes into the
 * commit, for a press that lands in between. */
export async function keyOpen(env: Bindings, keyId: string): Promise<Query> {
 const sql = await holdSql(env, query('?', keyId))
 const hold = (await env.DB.prepare(`SELECT ${sql.sql} AS hold`).bind(...sql.params).first<{ hold: AiHold | null }>())?.hold
 if (hold) fail(KEY_WHY[hold], 403)
 return guard(`(${sql.sql}) IS NULL`, ...sql.params)
}
/** A person asked for AI help: one sentence why not. */
export async function needAi(env: Bindings) { const hold = await aiHold(env); if (hold) fail(WHY[hold], 409) }
