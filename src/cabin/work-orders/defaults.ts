import configured from './defaults.json'

const settings: { serviceReferenceLabel?: string; newTaskChecklist?: string[] } = configured

export const serviceReferenceLabel = settings.serviceReferenceLabel?.trim() || ''
export const serviceReferenceLimit = 80
export const newTaskChecklist = settings.newTaskChecklist ?? ['Verify repair']
