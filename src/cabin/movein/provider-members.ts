import { guard, need, newId, query, sha, type Context, type Data, type Member } from '../model'
import { memberGrant, saveMemberGrant } from '../permissions/grants'
import { roleActions, type PmsRole } from '../permissions/policy'
import { listingId, type Normalized } from './providers'
import type { SourceMember } from './providers/types'

export interface ImportedMember {
  member: Member
  operatorId: string | null
}

export async function planMembers(db: D1Database, plan: Normalized, data: Data, ownerEmail: string) {
  const candidates = plan.members ?? [], homes = new Set(plan.homes.map(h => h.externalId))
  const emails = JSON.stringify(candidates.map(m => m.email))
  const [operators, offboarded, erased] = await db.batch<{ email?: string; id_hash?: string }>([
    db.prepare('SELECT email FROM oa_operators WHERE email COLLATE NOCASE IN (SELECT value FROM json_each(?))').bind(emails),
    db.prepare('SELECT email FROM cb_member_offboarding WHERE email COLLATE NOCASE IN (SELECT value FROM json_each(?))').bind(emails),
    db.prepare("SELECT id_hash FROM cb_erasure_fences WHERE entity='member'"),
  ])
  const existing = new Set([...data.members, ...operators.results, ...offboarded.results].map(m => m.email?.toLowerCase()))
  const hashes = new Set(erased.results.map(r => r.id_hash)), accepted: SourceMember[] = []
  const seen = new Set<string>()
  for (const m of candidates) {
    const actions = Object.hasOwn(roleActions, m.pmsRole) && m.pmsRole !== 'rental_owner' ? roleActions[m.pmsRole as PmsRole] : []
    let reason: string | undefined
    if (seen.has(m.email)) reason = 'Duplicate Guesty user email.'
    else if (m.email === ownerEmail.toLowerCase() || existing.has(m.email)) reason = 'An installation identity or grant already exists. Its current access was preserved.'
    else if (hashes.has(await sha(m.email))) reason = 'This identity was erased and cannot be reimported.'
    else if (!m.actions.length || m.actions.some(a => !actions.includes(a))) reason = 'Reviewed Cabin actions must be within the selected Cabin team role.'
    else if (!m.propertyIds.length || m.propertyIds.some(id => listingId(plan.provider,id).length > 100 || !homes.has(id))) reason = 'Supply the exact accepted listing IDs for this user. Missing listings and wildcard grants are refused.'
    if (reason) plan.refusals.push({ ...m.location, kind: 'member', externalId: m.externalId, reason })
    else accepted.push(m)
    seen.add(m.email)
  }
  return accepted
}

export async function installMember(c: Context, provider: string, source: SourceMember): Promise<ImportedMember> {
  const emailHash = await sha(source.email)
  c.queries.push(guard(`NOT EXISTS(SELECT 1 FROM cb_erasure_fences WHERE entity='member' AND id_hash=?)
    AND NOT EXISTS(SELECT 1 FROM oa_operators WHERE email=? COLLATE NOCASE)
    AND NOT EXISTS(SELECT 1 FROM cb_member_offboarding WHERE email=? COLLATE NOCASE)`, emailHash, source.email, source.email))
  const grant = memberGrant(c, { ...source, propertyIds: source.propertyIds.map(id => listingId(provider, id)) }, undefined)
  const member = { id: newId(), name: source.name, email: source.email, ...grant, active: source.active, revision: 1 }
  const operatorId = member.active ? newId() : null
  c.queries.push(query('INSERT INTO cb_members(id,name,email,role,active,version) VALUES(?,?,?,?,?,?)',
    member.id, member.name, member.email, member.role, +member.active, member.revision))
  // No invitations, credentials, sessions or contact verification are created.
  // The existing sign-in system authenticates this active member on request.
  if (operatorId) c.queries.push(query("INSERT INTO oa_operators(id,email,display_name,role,status,created_at) VALUES(?,?,?,'member','active',?)", operatorId, member.email, member.name, Date.parse(c.now)))
  saveMemberGrant(c, member)
  return { member, operatorId }
}

export function removeMember(c: Context, { member, operatorId }: ImportedMember) {
  const current = c.data.members.find(m => m.id === member.id)
  need(current && member.revision === current.revision && member.scope?.revision === current.scope?.revision,
    'An imported team grant changed. Undo is blocked to preserve current access.', 409)
  c.queries.push(guard("NOT EXISTS(SELECT 1 FROM cb_records WHERE kind='cleanerProfiles' AND id=?)",member.id))
  if (operatorId) {
    c.queries.push(guard(`EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND email=? AND role='member' AND status='active' AND version=1)
      AND NOT EXISTS(SELECT 1 FROM oa_sessions WHERE operator_id=?)
      AND NOT EXISTS(SELECT 1 FROM oa_tokens WHERE operator_id=?)
      AND NOT EXISTS(SELECT 1 FROM oa_external_identities WHERE operator_id=?)
      AND NOT EXISTS(SELECT 1 FROM cb_agent_people WHERE operator_id=?)`, operatorId, member.email, operatorId, operatorId, operatorId, operatorId),
      query('DELETE FROM oa_operators WHERE id=?', operatorId))
  }
  c.data.members = c.data.members.filter(m => m.id !== member.id)
  c.queries.push(query('DELETE FROM cb_member_scopes WHERE member_id=?', member.id), query('DELETE FROM cb_members WHERE id=?', member.id))
  if (!member.active) c.queries.push(query('DELETE FROM cb_member_offboarding WHERE email=? COLLATE NOCASE', member.email))
}
