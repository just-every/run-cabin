/** Rent for days after the booked end, taken from the guest's saved card as its own payment. */
export interface LateCharge {
 id:string; start:string; end:string; nights:number; rentCents:number; totalCents:number;
 taxes:{jurisdiction:string;label:string;bps:number;amountCents:number}[];
 reason:string; status:'requested'|'uncertain'|'succeeded'|'failed';
 requestedAt:string; requestedBy:string; completedAt?:string; paymentId?:string; error?:string;
}
/** The commit that records a confirmed late charge. It adds to the price of the stay and asks nothing new to be signed. */
export const LATE_RESULT='direct.late.provider-result'
export const paidLate=(s:{lateCharges?:LateCharge[]})=>(s.lateCharges??[]).filter(l=>l.status==='succeeded')
export const lateCents=(s:{lateCharges?:LateCharge[]})=>paidLate(s).reduce((n,l)=>n+l.totalCents,0)
