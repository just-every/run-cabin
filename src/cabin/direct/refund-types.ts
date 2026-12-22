/** The commit that records a confirmed refund. It returns money already paid and amends no term of the stay. */
export const REFUND_RESULT='direct.refund.provider-result'
export interface RefundAmounts {
 rentCents:number; feesCents:number; depositCents:number;
 taxes:{jurisdiction:string;label:string;amountCents:number}[]; totalCents:number;
}
export interface Refund {
 id:string; revision:string; kind:'rent'|'full'|'settlement'|'deposit';
 status:'draft'|'requested'|'pending'|'uncertain'|'succeeded'|'failed'|'cancelled';
 paymentId:string; amounts:RefundAmounts; reason:string; evidence:string;
 /** What else changes on approval, as shown to the person who decides. */
 effects?:string[]
 basis:string; terms:string; bookingRevision:string; createdAt:string;
 approvedBy?:string; approvedAt?:string; requestedAt?:string;
 providerId?:string; providerStatus?:string; completedAt?:string; messageId?:string; error?:string;
}
