import { availableRoom, poolRooms } from '../capacity'
import { type Booking, type Context, need } from '../model'
import { permitsProperty, requireProperty } from '../permissions/policy'

export function automaticAssignment(value: unknown) {
 need(value === undefined || value === 'fixed' || value === 'automatic', 'Choose how to assign the room')
 return value === 'automatic'
}

export function assignRoom(c: Context, propertyId: string, stay: Pick<Booking, 'start' | 'end'>) {
 requireProperty(c.actor, propertyId)
 const rooms = poolRooms(c.data, propertyId)
 need(rooms.length > 0, 'Choose a home with a configured room pool')
 const eligible = rooms.filter(id => permitsProperty(c.actor, id))
 need(eligible.length > 0, 'No rooms in this pool are within your property grant', 403)
 return availableRoom(c.data, eligible, stay)
}

export const noAvailableRoom = 'No room in this pool is available for the entire stay'
