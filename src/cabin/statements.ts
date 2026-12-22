import { requireOriginalSettlementSources } from './finance/exceptions/source-guards'
import { prepareClose, approveClose } from './finance/month-close'
import { closeScheduleCommand } from './finance/close-schedule'
import { closeRows } from './finance/close-presentation'
import { allocatedStatement, approveAllocatedStatement } from './finance/allocation-statements'
import { importedStatement, approveImportedStatement } from './finance/imported-statement'
import { statementExtras, statementNotes } from './finance/statement-notes'
import { type Context, type Statement, type StatementLine, type Actor, need, text, integer, newId, preparer, manager, property, approve } from './model'
import { assertLive, load } from './storage'
import { statementMonth, usd } from './finance/presentation'
export async function statementCommand(c:Context,name:string,p:Record<string,unknown>){
 if(name==='statement.close.prepare')return prepareClose(c,p)
 if(name==='statement.schedule')return closeScheduleCommand(c,p)
 if(name==='statement.prepare'){
  preparer(c.actor);const prop=property(c,p.propertyId),month=text(p.month,'statement month',7);need(/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Use a YYYY-MM month')
  if(p.lines===undefined){
   await requireOriginalSettlementSources(c,c.data.payouts.filter(r=>r.propertyId===prop.id&&r.date.startsWith(month)&&!r.statementId).map(r=>r.id))
   const allocated=await allocatedStatement(c,p,prop,month),row=allocated??await importedStatement(c,p,prop,month)
   c.data.statements.push(row);c.entityId=row.id;return row
  }
  need(Array.isArray(p.lines)&&p.lines.length>0&&p.lines.length<=100,'Provide 1 to 100 statement lines')
  const lines:StatementLine[]=p.lines.map((v:any)=>({description:text(v?.description,'line description',300),amountCents:integer(v?.amountCents,'amountCents',-100_000_000,100_000_000)}))
  const grossCents=lines.reduce((sum,line)=>sum+line.amountCents,0);need(Number.isSafeInteger(grossCents)&&grossCents>=0,'Statement total must be a non-negative whole number of cents')
  const calculated=Number((BigInt(grossCents)*BigInt(prop.commissionBps)+5000n)/10000n)
  const managementFeeCents=p.managementFeeCents===undefined?calculated:integer(p.managementFeeCents,'managementFeeCents',0,grossCents)
  const row:Statement={id:newId(),revision:newId(),propertyId:prop.id,propertyRevision:prop.revision,propertyName:prop.name,ownerName:prop.ownerName,ownerEmail:prop.ownerEmail,month,lines,commissionBps:prop.commissionBps,grossCents,managementFeeCents,netCents:grossCents-managementFeeCents,status:'draft',preparedBy:c.actor.id,preparedAt:c.now}
  c.data.statements.push(row);c.entityId=row.id;return row
 }
 if(name==='statement.approve'){
  manager(c.actor);const row=c.data.statements.find(s=>s.id===text(p.id,'statement ID'));need(row,'Statement not found',404)
  if(row.source==='imported'||row.source==='allocated')await requireOriginalSettlementSources(c,row.payoutIds??[])
  need(property(c,row.propertyId).revision===row.propertyRevision,'Property or fee terms changed. Prepare the statement again.',409)
  need(row.source==='ledger'||!c.data.statements.some(s=>s.id!==row.id&&s.source!=='recovery'&&s.propertyId===row.propertyId&&s.month===row.month&&s.ownerEmail===row.ownerEmail&&s.status==='approved'),'This property month already has an approved statement',409)
  if(row.source==='ledger')await approveClose(c,row)
  if(row.source==='allocated')await approveAllocatedStatement(c,row)
  if(row.source==='imported')await approveImportedStatement(c,row)
  const member=c.data.members.find(m=>m.id===c.actor.memberId&&m.email.toLowerCase()===c.actor.email.toLowerCase())
  const operator=member?null:await c.db.prepare('SELECT display_name FROM oa_operators WHERE id=?').bind(c.actor.id).first<{display_name:string}>()
  const actorName=member?.name||operator?.display_name
  need(actorName,'Approving operator name not found',409)
  const approval=approve(c,'statement',row,p.revision)
  approval.actorName=actorName
  c.data.deliveries.push({id:newId(),revision:newId(),propertyId:row.propertyId,statementId:row.id,email:row.ownerEmail,status:'pending',at:c.now,detail:null})
  c.entityId=row.id;return row
 }
 return undefined
}
/** Prevent spreadsheet formulas even when prefixed by whitespace or controls. */
export function csvCell(value:unknown){const s=String(value??'');return '"'+(typeof value==='number'?s:/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'}
export function approvedStatementCsv(s:Statement){
 if(s.source==='recovery'){
  const rows:unknown[][]=[['Cabin recovery adjustment'],['Property',s.propertyName],['Owner',s.ownerName,s.ownerEmail],['Month',statementMonth(s.month)],['Recovery case',s.recoveryId],['Revision',s.revision],...(s.reversalOf?[['Reversal of statement',s.reversalOf]]:[]),['Description','Owner balance adjustment (USD)'],...s.lines.map(l=>[l.description,usd(l.amountCents)]),['Owner balance adjustment total (USD)',usd(s.netCents)],['Approved by',s.approval!.actorName??'Name not recorded on this earlier approval',s.approval!.at],['No payment or refund is sent by this statement. The configured trust ledger records the owner and guest payables.']]
  return rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n'
 }
 const rows:unknown[][]=[['Cabin owner statement'],['Property',s.propertyName],['Owner',s.ownerName,s.ownerEmail],['Month',statementMonth(s.month)],['Revision',s.revision],...closeRows(s),['Description','Owner payable movement (USD)'],...s.lines.map(l=>[l.description,usd(l.amountCents)]),['Gross (USD)',usd(s.grossCents)],['Imported channel fees (USD)',usd(s.channelFeeCents??0)],['Paid owner expenses (USD)',usd(s.expenseCents??0)],['Management commission','Per reservation agreement (see source lines)'],...s.lines.filter(l=>l.managementAgreementId).map(l=>['Agreement',l.bookingId,l.managementAgreementId,`${(l.commissionBps!/100).toFixed(2)}%`]),['Management fee (USD)',usd(s.managementFeeCents)],['Collected tax payable (USD)',usd(s.taxCents??0)],['Owner reserve payable (USD)',usd(s.reserveCents??0)],...(s.ownerAllocations??[]).map(o=>['Owner allocation',o.name,o.email,'Payable',usd(o.payableCents),'Reserve',usd(o.reserveCents)]),...statementExtras(s).map(([label,cents])=>[label+' (USD)',usd(cents)]),['Owner payout (USD)',usd(s.netCents)],...statementNotes(s).map(note=>['Note',note]),['Approved by',s.approval!.actorName??'Name not recorded on this earlier approval',s.approval!.at],['No payment or owner distribution is sent by this statement.']]
 return rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n'
}
export async function approvedStatement(db:D1Database,actor:Actor,id:string){
 manager(actor);await assertLive(db,actor);const s=(await load(db)).statements.find(s=>s.id===id);need(s&&s.status==='approved','Approved statement not found',404)
 await assertLive(db,actor);return s
}

export async function statementCsv(db:D1Database,actor:Actor,id:string){return approvedStatementCsv(await approvedStatement(db,actor,id))}
