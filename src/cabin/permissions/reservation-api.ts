import { event } from '../audit/write'
import { type Actor, type MemberScope, guard, need, newId, owner, query, sha, text } from '../model'
import { assertLive, authority } from '../storage'
import { memberActor } from './authority'

const actions = ['reservations:read', 'reservation.create']
const tokenPattern = /^Bearer (cabin_reservation_[a-f0-9]{64})$/i
type Credential = {
 id:string; memberId:string; memberVersion:number; operatorId:string; operatorVersion:number;
 propertyId:string; label:string; expiresAt:number; revokedAt:number|null
}

export function reservationApiActions(scope:MemberScope|undefined, propertyId:string) {
 if (!scope || !['manager','reservation'].includes(scope.pmsRole) || !scope.propertyIds.includes(propertyId)) return []
 return actions.filter(action => scope.actions.includes(action))
}

export async function reservationApiActor(db:D1Database, request:Request):Promise<Actor> {
 const token = request.headers.get('authorization')?.match(tokenPattern)?.[1]
 need(token, 'Reservation API credential required', 401)
 const key = await db.prepare(`SELECT id, operator_id AS operatorId, operator_version AS operatorVersion,
   member_id AS memberId, member_version AS memberVersion, property_id AS propertyId
   FROM cb_reservation_api_credentials
   WHERE token_hash=? AND revoked_at IS NULL AND expires_at>unixepoch('subsec')*1000`)
  .bind(await sha(token)).first<Credential>()
 need(key, 'Reservation API credential expired or revoked', 401)
 const actor = await memberActor(db, key.operatorId)
 need(actor?.role==='manager' && actor.memberId===key.memberId && actor.memberVersion===key.memberVersion &&
  actor.operatorVersion===key.operatorVersion && actor.scope, 'Reservation API grant expired or revoked', 401)
 const scopedActions = reservationApiActions(actor.scope,key.propertyId)
 need(scopedActions.length, 'Reservation API grant expired or revoked', 401)
 const scoped = {...actor, scope:{...actor.scope, propertyIds:[key.propertyId], actions:scopedActions}, reservationApi:{id:key.id,propertyId:key.propertyId}}
 await assertLive(db, scoped)
 return scoped
}

export async function reservationApiCredentials(db:D1Database, actor:Actor) {
 if (actor.role!=='owner') return []
 const {results} = await db.prepare(`SELECT k.id, k.member_id AS memberId, k.property_id AS propertyId, k.label,
   k.expires_at AS expiresAt, CASE
    WHEN k.revoked_at IS NOT NULL THEN 'Revoked'
    WHEN k.expires_at<=unixepoch('subsec')*1000 THEN 'Expired'
    WHEN o.id IS NULL OR m.id IS NULL OR p.id IS NULL THEN 'Grant changed'
    ELSE 'Active' END AS status
   FROM cb_reservation_api_credentials k
   LEFT JOIN oa_operators o ON o.id=k.operator_id AND o.role='member' AND o.status='active' AND o.version=k.operator_version
   LEFT JOIN cb_members m ON m.id=k.member_id AND m.active=1 AND m.version=k.member_version AND m.email=o.email COLLATE NOCASE
   LEFT JOIN cb_properties p ON p.id=k.property_id
   ORDER BY k.created_at DESC,k.id`).all<Pick<Credential,'id'|'memberId'|'propertyId'|'label'|'expiresAt'> & {status:string}>()
 await assertLive(db,actor)
 return results
}

export async function reservationApiCredentialCommand(db:D1Database, actor:Actor, name:string, input:Record<string,unknown>) {
 owner(actor)
 await assertLive(db, actor)
 const now = Date.now(), current = authority(actor), at = new Date(now).toISOString()
 const ownerCheck = guard(current.sql,...current.params)
 if (name==='reservationApi.revoke') {
  const id = text(input.id,'credential ID')
  const key = await db.prepare('SELECT property_id AS propertyId FROM cb_reservation_api_credentials WHERE id=?').bind(id).first<{propertyId:string}>()
  need(key,'Reservation API credential not found',404)
  await db.batch([
   ownerCheck,
   query('UPDATE cb_reservation_api_credentials SET revoked_at=? WHERE id=? AND revoked_at IS NULL',now,id),
   event(actor,name,at,{kind:'reservation-api-credential',id,propertyId:key.propertyId,result:'revoked'}),
   query('DELETE FROM cb_guard'),
  ].map(q => db.prepare(q.sql).bind(...q.params)))
  return {id, revoked:true}
 }
 need(name==='reservationApi.issue','Unknown reservation API credential command',404)
 const memberId = text(input.memberId,'team member'), propertyId = text(input.propertyId,'home'), label = text(input.label,'credential label',80)
 const operator = await db.prepare(`SELECT o.id FROM oa_operators o
  JOIN cb_members m ON m.email=o.email COLLATE NOCASE
  WHERE m.id=? AND m.active=1 AND o.role='member' AND o.status='active'`).bind(memberId).first<{id:string}>()
 need(operator,'Invite the team member and have them sign in first',409)
 const member = await memberActor(db, operator.id)
 need(member?.role==='manager' && member.memberId===memberId && reservationApiActions(member.scope,propertyId).length,
  'Choose a home and reservation action explicitly granted to this manager or reservation team member',403)
 need(await db.prepare('SELECT 1 FROM cb_properties WHERE id=?').bind(propertyId).first(),'Home not found',404)
 const target = authority(member), id = newId(), expiresAt = now+30*86400_000
 const random = crypto.getRandomValues(new Uint8Array(32))
 const prefix = 'cabin_reservation_'
 const token = prefix+Array.from(random,n=>n.toString(16).padStart(2,'0')).join('')
 await db.batch([
  ownerCheck,
  guard(target.sql,...target.params),
  guard('EXISTS(SELECT 1 FROM cb_properties WHERE id=?)',propertyId),
  query(`INSERT INTO cb_reservation_api_credentials
   (id,operator_id,operator_version,member_id,member_version,property_id,label,token_hash,created_at,expires_at)
   VALUES(?,?,?,?,?,?,?,?,?,?)`,id,member.id,member.operatorVersion,memberId,member.memberVersion,propertyId,label,await sha(token),now,expiresAt),
  event(actor,name,at,{kind:'reservation-api-credential',id,propertyId,result:'issued'}),
  query('DELETE FROM cb_guard'),
 ].map(q => db.prepare(q.sql).bind(...q.params)))
 await assertLive(db,actor)
 return {id,token,expiresAt}
}
