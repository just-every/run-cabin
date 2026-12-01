import profile from './profile.json'

/** Optional public settings for this checkout. The seed uses Cabin defaults. */
export const cabinProfile: {
  propertyRegisterIntro?: string
  workspaceFooter?: string
  propertyReferenceLabel?: string
  turnoverPhotosRequired?: number
} = profile
