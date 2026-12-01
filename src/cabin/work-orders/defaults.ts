import configured from './defaults.json'

const settings: { serviceReferenceLabel?: string; newTaskChecklist?: string[] } = configured

export const serviceReferenceLabel = settings.serviceReferenceLabel?.trim() || ''
export const serviceReferenceLimit = 80
export const newTaskChecklist = settings.newTaskChecklist ?? ['Verify repair']

if (!Array.isArray(newTaskChecklist) || newTaskChecklist.length < 1 || newTaskChecklist.length > 50 ||
    newTaskChecklist.some(item => typeof item !== 'string' || !item || item !== item.trim() || item.length > 250 || /[\r\n]/.test(item)) ||
    new Set(newTaskChecklist).size !== newTaskChecklist.length) {
 throw new Error('work-orders/defaults.json: newTaskChecklist needs 1–50 unique, trimmed single lines of up to 250 characters')
}
