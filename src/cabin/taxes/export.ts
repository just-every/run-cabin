import { manager, need, type Actor } from '../model'
import { requireAction, requireProperty } from '../permissions/policy'
import { assertLive } from '../storage'
import { taxData } from './store'
import { packet, packetJson } from './delivery'
import { filingProgress } from './reports'
export async function taxExport(db:D1Database,actor:Actor,id:string,jurisdictionId?:string){
 manager(actor);need(!actor.isAgent,'Human manager access required',403);await assertLive(db,actor)
 requireAction(actor,'finance:read')
 const data=await taxData(db),report=data.reports.find(r=>r.id===id);need(report,'Tax review not found',404)
 requireProperty(actor,report.propertyId)
 if(jurisdictionId){
  need(report.status==='approved','Approve this exact tax review first',409)
  const obligation=report.obligations.find(o=>o.jurisdiction.id===jurisdictionId);need(obligation,'This review has no obligation for that jurisdiction',404)
  await assertLive(db,actor);return packetJson(report,obligation)
 }
 const balances=report.obligations.map(o=>{
  const {filingStatus,paidCents}=filingProgress(data,id,o.jurisdiction.id)
  return {jurisdictionId:o.jurisdiction.id,hostCents:o.hostCents,paidCents,remainingCents:o.hostCents-paidCents,filingStatus}
 })
 const exported={...report,packets:report.obligations.map(o=>packet(report,o)),deliveries:data.deliveries.filter(d=>d.reportId===id),evidence:data.evidence.filter(e=>e.reportId===id),balances}
 await assertLive(db,actor);return JSON.stringify(exported,null,2)+'\n'
}
