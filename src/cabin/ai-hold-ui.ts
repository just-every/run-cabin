import { type AiHold, aiHoldWhy } from './ai-hold'
import { h, form, hidden } from './ui/shared'
import { inboxSettings } from './inbox/settings'

/** Why Cabin's own AI stands still, what that means on this page, and what starts it again. */
export function aiHoldNotice(s: any, meanwhile: string) {
 const hold = s.aiHold as AiHold | null | undefined
 if (!hold) return ''
 const next = s.actor.role !== 'owner' ? '' : hold === 'here' ? '<p><a href="/agents">Open Agents</a></p>'
  : hold === 'stopped' ? form('inbox.ai.resume', 'inbox', hidden('revision', inboxSettings(s).revision), 'Let Cabin’s AI go on', 'class="inline"') : ''
 return `<div class="notice" role="status" data-ai-hold="${hold}"><p><strong>Cabin’s AI stands still.</strong> ${h(aiHoldWhy(hold))}</p><p>${h(meanwhile)}</p>${next}</div>`
}
/** On /agents, under the state of the agents. */
export function ownAiLine(hold: AiHold | null) {
 const what = 'AI drafts, automatic guest replies, recovery wording and the channel browser agent'
 return `<p data-agents-own-ai>${hold === 'stopped' ? `${h(aiHoldWhy(hold))} <a href="/app/inbox">Open Inbox</a>`
  : hold ? `Cabin’s own AI stands still too: ${what}. Guest messages wait for a person. Scheduled messages and templates go on.`
  : `Pause also stops Cabin’s own AI: ${what}.`}</p>`
}
