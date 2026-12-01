import { availableRoom, poolRooms } from '../capacity'
import { type Booking, type Context, guard, need } from '../model'
import { permitsProperty, requireProperty } from '../permissions/policy'

export function automaticAssignment(value: unknown) {
 need(value === undefined || value === 'fixed' || value === 'automatic', 'Choose how to assign the room')
 return value === 'automatic'
}

export function assignRoom(c: Context, propertyId: string, stay: Pick<Booking, 'start' | 'end'>) {
 requireProperty(c.actor, propertyId)
 const rooms = poolRooms(c.data, propertyId)
 need(rooms.length > 0, 'Choose a home with a configured room pool')
 const live = new Set(c.data.properties.map(property => property.id))
 const liveRooms = rooms.filter(id => live.has(id))
 if (!liveRooms.length) return undefined
 const eligible = liveRooms.filter(id => permitsProperty(c.actor, id))
 need(eligible.length > 0, 'No rooms in this pool are within your property grant', 403)
 const room = availableRoom(c.data, eligible, stay)
 // A CSV import reversal can remove a property without changing Cabin's version.
 if (room) c.queries.push(guard('EXISTS(SELECT 1 FROM cb_properties WHERE id=?)', room))
 return room
}

export const noAvailableRoom = 'No room in this pool is available for the entire stay'
