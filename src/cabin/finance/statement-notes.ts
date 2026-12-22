/** What a statement says beside its totals. Every field is saved when the statement is prepared, so
 * a statement approved without them keeps reading exactly as it was sent. */
export interface StatementDetails {
 /** Card fees inside the channel fees above, paid by the owner under the saved agreements. */
 ownerCardFeeCents?:number
 /** Card fees the manager pays. Not deducted from the owner. */
 managerFeeCents?:number
 /** Net movement of refunds that no payout line in this statement carries: negative when deducted. */
 refundCents?:number
 /** Balance below zero brought in from earlier statements. */
 carriedCents?:number
 /** This statement ends below zero and the next one starts from that balance. */
 carriesForward?:true
 /** Money that may still move. Named here and in no total. */
 uncertain?:{description:string;amountCents:number;bookingId?:string}[]
}
export const dollars=(cents:number)=>`USD ${(cents/100).toFixed(2)}`
export const agreementFee='under the management agreement saved with each stay'
export function statementNotes(s:StatementDetails&{netCents:number}):string[]{
 return [
  ...(s.ownerCardFeeCents?[`Card processing fees of ${dollars(s.ownerCardFeeCents)} are included in the channel fees and paid by the owner, ${agreementFee}.`]:[]),
  ...(s.managerFeeCents?[`Card processing fees of ${dollars(s.managerFeeCents)} are paid by the manager, ${agreementFee}, and are not deducted here.`]:[]),
  ...(s.carriesForward?[`This statement ends ${dollars(-s.netCents)} below zero. The next statement starts from that balance.`]:[]),
  ...(s.uncertain??[]).map(u=>u.description),
 ]
}
/** Extra totals, only on statements that have them. */
export const statementExtras=(s:StatementDetails):[string,number][]=>[
 ...(s.refundCents===undefined?[]:[['Refunds outside these payouts',s.refundCents] as [string,number]]),
 ...(s.carriedCents===undefined?[]:[['Carried from earlier statements',s.carriedCents] as [string,number]]),
]
