import { Building2, Factory, HeartPulse, House, Landmark, Warehouse, Zap, type LucideIcon } from 'lucide-react'
import type { AppConfig } from '../app/config'
import type { Example } from '../app/examples'
import { t } from '../i18n'
import { DEFAULT_DOMAIN } from '.'

/** What the build has to look at: the warehouse, and the models of `model/load.ts`. */
const ALL: Record<string, { icon: LucideIcon; label: () => string }> = {
  warehouse: { icon: Warehouse, label: () => t('Warehouses') },
  factory: { icon: Factory, label: () => t('A factory') },
  microgrid: { icon: Zap, label: () => t('A campus microgrid') },
  hospital: { icon: HeartPulse, label: () => t('A hospital') },
  city: { icon: Building2, label: () => t('A city district') },
  bologna: { icon: Landmark, label: () => t('Bologna, from open maps') },
  home: { icon: House, label: () => t('A home') },
}

/** What the reader has set for how it is shown, which goes along to the next example. */
const KEPT = ['lang', 'theme', 'quality', 'stats']

/** The examples beside the one on screen; none where a deployment's settings, a backend or a host page decide what is shown. */
export function otherExamples({ domain = DEFAULT_DOMAIN, model, live }: Pick<AppConfig, 'domain' | 'model' | 'live'>, configured: boolean, framed: boolean): Example[] {
  const shown = domain === 'model' ? model : domain
  if (configured || framed || live || typeof shown !== 'string' || !Object.hasOwn(ALL, shown)) return []
  return Object.entries(ALL)
    .filter(([id]) => id !== shown)
    .map(([id, example]) => ({
      id,
      ...example,
      link(search) {
        const from = new URLSearchParams(search)
        const to = new URLSearchParams(id === DEFAULT_DOMAIN ? {} : { domain: id })
        for (const key of KEPT) if (from.has(key)) to.set(key, from.get(key)!)
        return `?${to}`
      },
    }))
}
