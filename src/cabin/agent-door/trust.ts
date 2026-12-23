import type { Trust } from '../../modules/agent-door/index.ts'
import type { Bindings } from '../../auth.server'

/** The Business this installation is linked to, as deployed. The agent door and the signed Open read the same value. */
export function trust(env: Bindings): Trust | null {
  const issuer = env.RER_OWNER_CLAIM_ISSUER, installationId = env.RER_OWNER_CLAIM_INSTALLATION_ID
  const publicKeys = env.RER_OWNER_CLAIM_PUBLIC_KEYS
  if (![issuer, installationId, publicKeys, env.RER_OWNER_CLAIM_APP_ORIGIN].some(Boolean)) return null
  if (!issuer || !installationId || !publicKeys) throw new Error('Incomplete agent door trust configuration')
  if (env.RER_OWNER_CLAIM_APP_ORIGIN && env.RER_OWNER_CLAIM_APP_ORIGIN !== env.AUTH_ORIGIN) throw new Error('Agent door origin differs from owner claim origin')
  return { issuer, installationId, appOrigin: env.AUTH_ORIGIN, publicKeys: JSON.parse(publicKeys) }
}
