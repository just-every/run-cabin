import { type Context,need } from '../../model'
import { isAllocatedRefund } from './refund-source'
import { contextJournals } from '../../ledger/store'
/** Original provider rows remain immutable. Older amount-based writers must not
 * silently reuse them after an approved ledger correction. */
export async function requireOriginalSettlementSources(c:Context,payoutIds:readonly string[]){
 const rows=await contextJournals(c),ids=new Set(payoutIds)
 need(!c.data.payouts.some(p=>ids.has(p.id)&&isAllocatedRefund(c.data.financialAllocations,p)),'Review late allocated refunds through Financial exception cases and prepare a reconciled ledger close.',409)
 const originals=new Set(rows.filter(j=>j.sourceType==='payout'&&ids.has(j.sourceId)).map(j=>j.id))
 need(!rows.some(j=>j.sourceType==='settlement-correction'&&!!j.correctionOf&&originals.has(j.correctionOf)), 'These settlement records have correcting journals. Prepare a reconciled ledger close; allocation and imported-statement corrections need separate review.',409)
}
