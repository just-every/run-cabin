export type FixedReportProvider = 'guesty' | 'hostaway' | 'ownerrez'
export type Provider = FixedReportProvider | 'lodgify' | 'hospitable' | 'uplisting'
export interface Upload { name: string; text: string }
export interface Location { file: string; row: number }
export interface SourceHome { externalId: string; name: string; ownerName: string; ownerEmail: string; commissionBps: number; links: { channel: 'airbnb' | 'vrbo' | 'booking.com'; url: string }[]; location?: Location }
export interface SourceGuest { externalId: string; name: string; email: string; phone: string; location?: Location }
export interface SourceStay { externalId: string; listingId: string; guestId: string; guestContact?: Pick<SourceGuest, 'name' | 'email' | 'phone'>; start: string; end: string; arrivalTime?: string; departureTime?: string; channel: 'airbnb' | 'vrbo' | 'booking.com' | 'direct'; status: 'confirmed' | 'cancelled'; channelRef?: string; icalUid?: string; location?: Location }
export interface SourceBalance { externalId: string; listingId: string; ownerEmail: string; amountCents: number; asOf: string; location?: Location }
export interface Refusal { file: string; row: number; reason: string; kind: string; externalId?: string }
export type FieldMapping = { column: string; destination: string } | { column: string; field: string }
export interface UnmappedColumn { column: string; populatedRows: number }
export interface SourceMapping { file: string; kind: string; columns: string[]; unmapped?: UnmappedColumn[]; unmappedColumns?: string[]; fields?: FieldMapping[]; dateOrder?: 'dmy' | 'mdy' }
export interface Normalized { provider: Provider; lodgifyMapped?: true; homes: SourceHome[]; guests: SourceGuest[]; stays: SourceStay[]; balances: SourceBalance[]; refusals: Refusal[]; warnings: string[]; mappings: SourceMapping[]; sourceTotals: { reservations: number; futureNights: number; ownerBalanceCents: number }; asOf: string }
export interface Row { values: Record<string, string>; location: Location; error?: string }
export interface Table { name: string; columns: string[]; rows: Row[] }
export interface NativeStay { id: string; listingId: string; listingName: string; guestId: string; guestName: string; email: string; phone: string; start: string; end: string; arrivalTime?: string; departureTime?: string; channel: string; status: string; channelRef: string; location: Location; error?: string }
export interface NativeHome { id: string; name: string; location: Location; error?: string }
