import type { AppConfig } from '../app/config'
import type { Domain } from '../domain'

/**
 * The domains this build has, each loaded only when it is the one shown. A domain written in code adds its line here;
 * one described by a model file needs none (`domains/model`).
 */
export const DOMAINS: Record<string, () => Promise<Domain>> = {
  warehouse: () => import('./warehouse').then((m) => m.warehouse),
}

export const DEFAULT_DOMAIN = 'warehouse'
export const isDomain = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(DOMAINS, id)

/** The domain a deployment's settings name; the warehouse where they name none, or none this build has. */
export function loadDomain(settings: AppConfig): Promise<Domain> {
  const id = settings.domain ?? DEFAULT_DOMAIN
  if (!isDomain(id)) console.error(`[waretrack] this build has no domain "${id}"; showing the ${DEFAULT_DOMAIN}`)
  return DOMAINS[isDomain(id) ? id : DEFAULT_DOMAIN]()
}
