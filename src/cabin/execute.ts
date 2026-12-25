import type { Bindings } from '../auth.server'
import { importsClosed } from '../modules/owner-claim/import-switch.mjs'
import { keyOpen } from './ai-hold'
import { importHistory } from './audit/imports'
import { channelAgentCommand } from './channel-agent/commands'
import { channelCommand } from './channels'
import { sharingCommand } from './connections/store'
import { directCommand } from './direct/admin'
import { command } from './domain'
import { isPayoutBatchPreview } from './finance/banking/payout-batch'
import { booksCommand } from './finance/books'
import { resendStatement } from './finance/delivery'
import { financeImport } from './finance/import'
import { qboCommand } from './finance/qbo'
import { quickBooksCommand } from './finance/quickbooks'
import { inboxCommand } from './inbox/commands'
import { listingCommand } from './listings/review'
import { lockReadinessAction } from './locks/backup'
import { type Actor, need, type Query } from './model'
import { importCommand } from './movein'
import { ownerAction } from './owners/actions'
import { commandScope } from './permissions/commands'
import { reservationApiCredentialCommand } from './permissions/reservation-api'
import { promotionCommand } from './promotions/commands'
import { answerQuestion } from './questions/read'
import { backupEntryCommand } from './readiness/backup'
import { recoveryWording } from './recovery/wording'
import { staffQuoteCommand } from './reservations/quotes'
import { restoreCommand } from './archive/review'
import { settle } from './settle'
import { taxCommand } from './taxes/commands'
import { workpaperCommand } from './taxes/workpapers'

const AGENT_COMMANDS = ['calendar.prepare', 'turnover.prepare', 'statement.prepare']

/** The one way a command runs, whether a person's screen or an agent's tool asked for it. */
export async function execute(env: Bindings, who: Actor, name: string, input: Record<string, unknown>) {
 if (name.startsWith('tax.workpaper.')) return workpaperCommand(env.DB, who, name, input)
 if (name === 'rentalOwner.perform') name = 'rentalOwner.' + String(input.action ?? '')
 await commandScope(env.DB, who, name, input)
 if (name.startsWith('rentalOwner.')) return ownerAction(env, who.email, name.slice('rentalOwner.'.length), input, who)
 const guards: Query[] = []
 if (who.isAgent) {
  need(AGENT_COMMANDS.includes(name), 'Agents may only prepare drafts. Human approval is required.', 403)
  if (who.keyId) guards.push(await keyOpen(env, who.keyId))
 }
 if (who.isAgent && name === 'calendar.prepare') {
  const closed = await importsClosed(env.DB, { setting: env.RER_IMPORT_DOOR, app: 'Cabin', origin: env.AUTH_ORIGIN })
  need(!closed, `${closed?.message} ${closed?.next}`, 403)
 }
 if (name.startsWith('listing.')) return listingCommand(env.DB, who, name, input)
 if (name === 'question.ask') return answerQuestion(env.DB, { actor: who }, input)
 if (name === 'reservationApi.issue' || name === 'reservationApi.revoke') return reservationApiCredentialCommand(env.DB, who, name, input)
 if (name.startsWith('import.')) return importHistory(env.DB, who, name, input, () => importCommand(env.DB, who, name, input))
 const result = await route(env, who, name, input, guards)
 if (name === 'privacy.review' || name === 'privacy.hold.read' || name.startsWith('direct.chargeback.') || isPayoutBatchPreview(name, input)) return result
 await settle(env)
 return result
}
function route(env: Bindings, who: Actor, name: string, input: Record<string, unknown>, guards: Query[]): Promise<unknown> {
 const area = name.slice(0, name.indexOf('.') + 1)
 if (name === 'provider.sharing') return sharingCommand(env, who, input)
 if (name === 'recovery.wording' || name === 'recovery.ai.test') return recoveryWording(env, who, name, input)
 if (name === 'books.export.prepare') return quickBooksCommand(env, who, input)
 if (name === 'statement.deliver') return resendStatement(env, who, input)
 switch (area) {
  case 'qbo.': return qboCommand(env, who, name, input)
  case 'quote.': return staffQuoteCommand(env, who, name, input)
  case 'channelAgent.': return channelAgentCommand(env, who, name, input)
  case 'promotion.': return promotionCommand(env, who, name, input)
  case 'restore.': return restoreCommand(env, who, name, input)
  case 'tax.': return taxCommand(env, who, name, input)
  case 'books.': return booksCommand(env, who, name, input)
  case 'payout.': return financeImport(env, who, name, input)
  case 'direct.': return directCommand(env, who, name, input)
  case 'channel.': return channelCommand(env, who, name, input)
  case 'message.': case 'inbox.': case 'thread.': return inboxCommand(env, who, name, input)
 }
 return lockReadinessAction(name) ? backupEntryCommand(env, who, name, input) : command(env.DB, who, name, input, guards)
}
