import { need, newId, property, query, type Context } from '../model'

const KIND = 'directStopSells'
export const DIRECT_PAUSED = 'New direct bookings are temporarily paused for this home.'

interface StopSell {
 id: string
 propertyId: string
 revision: string
 paused: boolean
 updatedAt: string
}

export async function directStopSells(db: D1Database): Promise<StopSell[]> {
 const { results } = await db.prepare('SELECT data FROM cb_records WHERE kind=?').bind(KIND).all<{data:string}>()
 return results.map(row => JSON.parse(row.data))
}

export async function directPaused(db: D1Database, propertyId: string) {
 const row = await db.prepare("SELECT json_extract(data,'$.paused') AS paused FROM cb_records WHERE kind=? AND id=?")
  .bind(KIND, 'direct-stop-sell:'+propertyId).first<{paused:number}>()
 return row?.paused === 1
}

/** Called inside the owner-authorized, version-guarded Channels command. */
export async function setDirectStopSell(c: Context, input: Record<string, unknown>) {
 const home = property(c, input.propertyId), id = 'direct-stop-sell:'+home.id
 need(input.paused === 'yes' || input.paused === 'no', 'Choose whether to pause new direct bookings')
 const current = await c.db.prepare('SELECT revision FROM cb_records WHERE kind=? AND id=?').bind(KIND,id).first<{revision:string}>()
 need(input.revision === (current?.revision ?? 'initial'), 'Booking availability changed. Reload Channels and review this home.',409)
 const row: StopSell = {id,propertyId:home.id,revision:newId(),paused:input.paused === 'yes',updatedAt:c.now}
 c.queries.push(query('INSERT INTO cb_records(kind,id,revision,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data',
  KIND,id,row.revision,JSON.stringify(row)))
 c.entityId=id
 c.audit=[{kind:KIND,id,propertyId:home.id,revision:row.revision,result:row.paused?'paused':'resumed'}]
 return row
}
