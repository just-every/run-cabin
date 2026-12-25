import { h, heading, panel, form, field, hidden, empty, badge, propertyName } from './shared'
import { atHome } from './ops'
import { type AiHold, keyHoldWhy } from '../ai-hold'
export { movein } from './movein'

function approvalLine(s: any, a: any) {
 const record = [...s.calendarDrafts, ...s.turnovers, ...s.statements].find((r: any) => r.id === a.recordId)
 const label: Record<string, string> = { calendar: 'Calendar review', turnover: 'Turnover assignment', statement: 'Owner statement' }
 const who = a.actorName || s.members.find((m: any) => m.id === a.actorId)?.name || (a.actorId === s.actor.id ? s.actor.email : 'Former team member')
 return `${h(label[a.kind] || 'Approval')}${record ? ` · ${h(propertyName(s, record.propertyId))}` : ''} · approved by ${h(who)} · ${h(atHome(s, record?.propertyId ?? null, a.at))}`
}
const keyHeld: Record<AiHold, string> = { here: 'Paused', business: 'Paused', stopped: 'Ended' }
/** What the token's badge says, and why. A token that opens nothing any more is never shown as one that works again. */
function keyState(k: any): [badge: string, why?: string] {
  if (k.revokedAt) return ['Revoked']
  if (k.over === 'expired') return ['Expired', 'This token ran out and opens nothing any more. You can make a new one.']
  if (k.over === 'access') return ['Ended', 'Your own access changed after this token was made, so it opens nothing any more. You can make a new one.']
  return k.hold ? [keyHeld[k.hold as AiHold], keyHoldWhy(k.hold)] : ['Active']
}
export function agent(s: any, extras: any) {
  const result = extras.result?.result ?? extras.result
  const token = result?.token
  const keys = s.agentKeys.map((k: any) => { const [state, why] = keyState(k); return `<article class="record"><h3>${h(k.label)}</h3><p>${k.createdAt ? `Created ${h(atHome(s, null, k.createdAt))}` : ''}</p>${badge(state)}${why ? `<p class="muted">${h(why)}</p>` : ''}${!k.revokedAt ? form('agent.revoke','agent',hidden('id',k.id),'Revoke agent access','class="danger"') : ''}</article>` }).join('')
  return heading('A preparer, with boundaries','Agent access','Agents can prepare calendar reviews, turnover assignments and statements. A person approves each exact draft.') + (token ? `<div class="notice"><strong>Copy this token now. It will not be shown again.</strong><code class="token">${h(token)}</code></div>` : '') + panel('Let your own agent in','<p>Make a key for your own assistant. It can look at your records, or also do the jobs of a rental month under your agent policy, and you can stop it at any time.</p><div class="actions"><a href="/agents/keys">Make or stop a key</a><a href="/agents">See your agents and what waits for you</a></div>') + `<div class="columns">${panel('Create an agent credential',form('agent.create','agent',field('label','Agent label'),'Create preparation token'))}${panel('Connect your agent','<p>Use <code>Authorization: Bearer TOKEN</code> with <code>GET /api/cabin/agent/context</code> and <code>POST /api/cabin/agent/command</code>.</p><p>The agent may call <code>calendar.prepare</code>, <code>turnover.prepare</code> and <code>statement.prepare</code>. Human sessions approve. While agents are paused, these commands are refused. When the link to your Business is ended, every token made before that ends for good. Revocation takes effect immediately.</p><p><a href="https://github.com/just-every/run-cabin/blob/main/docs/commands.md">Command inputs and approval contract</a></p>')}</div>` + panel('Credentials',keys || empty('No agent credentials issued.')) + panel('Approval history',s.approvals.length ? `<ol>${s.approvals.slice(-30).reverse().map((a: any) => `<li>${approvalLine(s,a)}</li>`).join('')}</ol>` : empty('Recorded approvals will appear here.'))
}
