import settings from './customization.json'
import { need } from './model'

interface MaintenanceCustomization {
 title?: string
 description?: string
 location?: string
 locationPrompt?: string
 missingLocation?: string
 taskExample?: string
 blockingLabel?: string
 blockingStatus?: string
 category?: { label: string; options: Record<string, string> }
 inspectBlockingByDefault?: boolean
}

interface Customization {
 workspace?: { footer?: string; startPage?: 'maintenance' }
 maintenance?: MaintenanceCustomization
 propertyTimeZone?: { id: string; label: string }
}

const customization: Customization = settings
export const workspace = customization.workspace ?? {}
export const maintenanceSettings = customization.maintenance ?? {}
export const propertyTimeZone = customization.propertyTimeZone

export function readTaskCategory(value: unknown): string | undefined {
 if (value === undefined || value === '') return undefined
 const category = maintenanceSettings.category
 need(typeof value === 'string' && category && Object.hasOwn(category.options, value), `Choose a valid ${category?.label ?? 'category'}`)
 return value
}
