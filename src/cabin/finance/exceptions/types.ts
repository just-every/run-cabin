import type { SourceLine } from '../sources'
import type { AllocationPart,FinancialAllocation } from '../allocation-types'
export type Posting=Parameters<typeof import('../../ledger/store').post>[1]
export interface RefundPlan { allocationId:string; agreementId:string; parts:AllocationPart[]; postings:Posting[] }
type ProposalSource =
 | {refund?:never; journalGroup?:{originalJournalId:string;replacement:Posting}[]; allocation?:FinancialAllocation; originalJournalId:string; csv:string}
 | {refund:RefundPlan; journalGroup?:never; allocation?:never; originalJournalId?:never; csv?:never}
export interface FinancialCase {
 agreement?:import('../../properties/terms').ManagementTerms;
 id:string; revision:string; propertyId:string; bookingId:string; createdAt:string; createdBy:string;
 reason:string; status:'investigating'|'awaiting_records'|'proposed'|'corrected'; restorePaused?:boolean;
 requests:{id:string; kind:'settlement'|'fee'|'refund'|'bank'; detail:string; requestedBy:string; at:string; resolvedBy?:string; evidenceId?:string}[];
 proposals:(ProposalSource&{id:string; status:'proposed'|'rejected'|'approved'; payoutId:string; source:SourceLine; evidence:string; sourceDigest:string; baseline:string; effectiveDate:string; why:string; proposedBy:string; at:string; decisionBy?:string; decisionAt?:string; decisionReason?:string; journalIds?:string[]})[];
 history:{at:string; by:string; action:string; reference?:string}[];
}
