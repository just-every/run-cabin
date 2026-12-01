import { sumCents } from '../finance/csv'
import type { Actor } from '../model'
import { hasAction } from '../permissions/policy'
import { badge, empty, field, form, h, heading, hidden, money, panel, select } from '../ui/shared'
import { classifications, reportableCents, type readWorkpapers, type WorkpaperRow } from './workpapers'

type Workpapers = Awaited<ReturnType<typeof readWorkpapers>>
export type WorkpaperForm = {name:string; input:Record<string,unknown>}
const value=(input:WorkpaperForm['input'],key:string,fallback='')=>typeof input[key]==='string'?input[key]:fallback

function paymentForm(page:string,input:WorkpaperForm['input']) {
 return form('tax.workpaper.payment',page,
  field('legalEntity','Paying legal entity','text',value(input,'legalEntity'),'maxlength="200"')+
  field('payeeName','Contractor payee name','text',value(input,'payeeName'),'maxlength="200"')+
  field('payeeReference','Accounting vendor reference','text',value(input,'payeeReference'),'maxlength="200"')+
  field('paidOn','Payment date','date',value(input,'paidOn'))+
  field('amount','Paid USD amount','text',value(input,'amount'),'inputmode="decimal"')+
  field('reference','Bank or processor payment reference','text',value(input,'reference'),'maxlength="200"')+
  '<label class="check"><input type="checkbox" name="confirm" value="yes" required>I verified the completed payment against bank or processor evidence.</label>',
  'Record verified payment')
}

function paymentRow(row:WorkpaperRow,year:string,page:string,actor:Actor,ownerName:string|undefined,conflict:boolean,submitted?:WorkpaperForm) {
 const {source,review}=row
 const options:[string,string][]=Object.entries(classifications)
  .filter(([key])=>key!==(source.kind==='owner'?'compensation':'rents'))
 const name=review?.payeeName??(source.kind==='owner'?ownerName:source.payeeName)
 const input=submitted?.name==='tax.workpaper.review'&&submitted.input.sourceId===source.id?submitted.input:undefined
 const action=hasAction(actor,'tax.workpaper.review')?form('tax.workpaper.review',page,
  hidden('year',year)+hidden('sourceId',source.id)+hidden('revision',review?.revision)+
  (source.kind==='owner'?field('payeeName','Verified owner payee name','text',value(input??{},'payeeName',name),'maxlength="200"'):'')+
  select('classification','Classification',options,value(input??{},'classification',review?.classification))+
  '<label>Reason for exclusion <input name="reason" maxlength="500" value="'+h(value(input??{},'reason',review?.reason))+'"></label>',
  review?'Update review':'Save review'):''
 const ledger=hasAction(actor,'finance:read')?'<a href="/app/ledger">Trust ledger</a>':'Trust ledger'
 const journal=source.kind==='owner'?'<p>'+ledger+' journal '+h(source.id)+
  (source.reversalOf?' · reverses '+h(source.reversalOf):'')+'</p>':''
 return `<details${input?' open':''}><summary>${h(source.date)} · ${h(name??'Owner distribution')} · ${money(source.amountCents)} ${badge(conflict?'Reversal review differs':review?classifications[review.classification]:'Needs review')}</summary>
  <p>${h(source.legalEntity)} · ${source.kind==='owner'?'Owner distribution':'Verified contractor payment'}<br>
  Evidence ${h(source.reference)}<br>Payee reference ${h(source.payeeReference)}</p>
  ${journal}${review?.reason?`<p>Exclusion reason ${h(review.reason)}</p>`:''}${action}</details>`
}

function payeeTotals(rows:WorkpaperRow[]) {
 const groups=new Map<string,{label:string; amounts:number[]}>()
 for(const row of rows){
  const {source:s,review:r}=row
  if(!r||r.classification==='excluded')continue
  const key=JSON.stringify([s.legalEntity,s.kind,s.payeeReference,r.classification])
  const group=groups.get(key)??{label:`${s.legalEntity} · ${r.payeeName} · ${classifications[r.classification]}`,amounts:[]}
  group.amounts.push(reportableCents(row))
  groups.set(key,group)
 }
 return groups.size?`<ul>${[...groups.values()].map(g=>`<li>${h(g.label)} · ${money(sumCents(g.amounts))}</li>`).join('')}</ul>`:
  empty('No payments have been classified as reportable.')
}

export function workpapers(actor:Actor,data:Workpapers,submitted?:WorkpaperForm) {
 const {year,thisYear,rows,exports,digest,ownerNames,reversalConflicts}=data,page='workpapers?year='+year
 const pending=rows.filter(row=>!row.review),excluded=rows.filter(row=>row.review?.classification==='excluded')
 const reportable=sumCents(rows.map(reportableCents))
 const total=sumCents(rows.map(row=>row.source.amountCents))
 const excludedTotal=sumCents(excluded.map(row=>row.source.amountCents))
 const freeze=hasAction(actor,'tax.workpaper.freeze')&&year<thisYear&&rows.length&&!pending.length&&!reversalConflicts.size&&
  !exports.some(file=>file.digest===digest)?form('tax.workpaper.freeze',page,
   hidden('year',year)+hidden('digest',digest)+
   '<label class="check"><input type="checkbox" name="confirm" value="yes" required>I reviewed these payment records, classifications and exclusions.</label>',
   'Freeze accountant CSV'):''
 const files=exports.map(file=>`<li><a href="/api/cabin/workpapers/${h(file.id)}.csv">Download accountant CSV</a> · ${h(file.frozenAt.slice(0,10))}${file.digest===digest?' · current review':''}</li>`)
 return heading('Finance','Year-end 1099 workpapers','Review recorded owner distributions and verified contractor payments for your accountant.')+
  `<form method="get" action="/app/workpapers">${field('year','Calendar year','number',year,`min="1000" max="${h(thisYear)}" step="1"`)}<button type="submit">Open year</button></form>`+
  (hasAction(actor,'tax.workpaper.payment')?panel('Record a contractor payment',
   '<p>Enter a completed payment, supported by bank or processor evidence. Leave invoices, tax IDs and W-9 documents out of this workpaper.</p>'+paymentForm(page,submitted?.name==='tax.workpaper.payment'?submitted.input:{})):'')+
  panel(`${year} payment review`,
   `<p>Recorded evidence ${money(total)} · Reportable ${money(reportable)} · Excluded ${money(excludedTotal)} · ${pending.length} to review</p>`+
   (reversalConflicts.size?'<p>Use the same payee name and classification for each payment and its same-year reversal before freezing.</p>':'')+
   (rows.length?rows.map(row=>paymentRow(row,year,page,actor,ownerNames.get(row.source.id),reversalConflicts.has(row.source.id),submitted)).join(''):empty('No recorded payments for this year.'))+
   '<h3>Reportable totals by payee and classification</h3>'+payeeTotals(rows))+
  panel('Accountant CSV',
   (year===thisYear?'<p>Freeze the accountant CSV after the calendar year ends.</p>':'<p>Review every payment and reversal before freezing. Each CSV keeps the evidence and review decisions as of that freeze.</p>')+
   '<p>Keep these CSVs in your restricted tax records. Ordinary backups omit contractor payments, reviews and frozen CSVs.</p>'+
   freeze+(files.length?`<ul>${files.join('')}</ul>`:empty('No frozen CSVs for this year.')))
}
