import type { AppConfig } from '../app/config'
import type { Domain } from '../domain'

/**
 * The domains this build has, each loaded only when it is the one shown. A domain written in code adds its line here;
 * one described by a model file needs none: `model` draws whichever file the settings name.
 */
export const DOMAINS: Record<string, (settings: AppConfig) => Promise<Domain>> = {
  warehouse: () => import('./warehouse').then((m) => m.warehouse),
  async model(settings) {
    const [{ findModel }, { modelDomain }] = await Promise.all([import('./model/load'), import('./model')])
    return modelDomain(await findModel(settings))
  },
}

export const DEFAULT_DOMAIN = 'warehouse'
export const isDomain = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(DOMAINS, id)

/**
 * The domain a deployment's settings name; the warehouse where they name none, or none this build has. A model named
 * on its own is shown by the domain `model`, and so is one of the build's models named as the domain.
 */
export async function loadDomain(settings: AppConfig): Promise<Domain> {
  const id = settings.domain ?? (settings.model ? 'model' : DEFAULT_DOMAIN)
  if (isDomain(id)) return DOMAINS[id](settings)
  const { isModel } = await import('./model/load')
  if (isModel(id)) return DOMAINS.model({ ...settings, model: id })
  console.error(`[waretrack] this build has no domain "${id}"; showing the ${DEFAULT_DOMAIN}`)
  return DOMAINS[DEFAULT_DOMAIN](settings)
}
