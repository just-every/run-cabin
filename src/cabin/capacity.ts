import type { Booking } from './model'
import type { PropertyProfile } from './properties/profile'
/** Unit IDs name physical rooms, never a transitive listing group. */
export type Capacity = { propertyProfiles?: Pick<PropertyProfile, 'propertyId' | 'inventoryUnits' | 'roomPool' | 'revision'>[] }
export const units = (data: Capacity, propertyId: string): string[] => data.propertyProfiles?.find(p => p.propertyId === propertyId)?.inventoryUnits ?? [propertyId]
export function poolRooms(data: Capacity, propertyId: string): string[] {
 const profile = data.propertyProfiles?.find(p => p.propertyId === propertyId)
 return profile?.roomPool ? profile.inventoryUnits ?? [] : []
}

type StayDates = Pick<Booking, 'start' | 'end'>
/** A timed checkout still frees that day's night. */
export const nights = (stay: StayDates) => ({ first: stay.start.slice(0, 10), checkout: stay.end.slice(0, 10) })
export function overlaps(a: StayDates, b: StayDates) {
 const x = nights(a), y = nights(b)
 return x.first < y.checkout && y.first < x.checkout
}

export function sharesCapacity(data: Capacity, a: string, b: string) {
 return a === b || units(data, a).some(id => units(data, b).includes(id))
}
export function capacityBookings(data: Capacity & { bookings: Booking[] }, propertyId: string) {
 return data.bookings.filter(b => b.status === 'confirmed' && sharesCapacity(data, b.propertyId, propertyId))
}

export function availableRoom(data: Capacity & { bookings: Booking[] }, rooms: string[], stay: StayDates) {
 return rooms.find(id => !capacityBookings(data, id).some(hold => overlaps(hold, stay)))
}
