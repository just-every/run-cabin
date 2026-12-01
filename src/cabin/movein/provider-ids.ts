const lodgifyPrefix = 'migrate:lodgify:'

export const listingId = (provider: string, id: string) => `${provider === 'lodgify' ? lodgifyPrefix : `migrate:${provider}:`}${id}`
export const isLodgifyListing = (id: string) => id.startsWith(lodgifyPrefix)
export const importRecordId = (provider: string, job: string, kind: 'stay' | 'balance', id: string) =>
  `${provider === 'lodgify' ? lodgifyPrefix : `${job}:`}${kind}:${id}`
