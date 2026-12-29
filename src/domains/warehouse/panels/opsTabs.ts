import { has } from '../../../app/config'
import type { ListTab } from '../../../domain'
import { t } from '../../../i18n'
import { siteStats } from '../sim/view'
import type { Truck } from '../types'

/** The order the trucks tab lists trucks in: at a bay first, not yet here last. */
const ORDER: Record<Truck['phase'], number> = { working: 0, docking: 1, gate: 2, enroute: 3, departing: 4, scheduled: 5 }

/** The docks, forklifts and trucks of these sites. */
export function yardOf(ids: readonly string[]) {
  const sites = ids.map(siteStats)
  return {
    docks: sites.flatMap((x) => x.docks),
    forklifts: sites.flatMap((x) => x.forklifts),
    trucks: sites.flatMap((x) => x.trucks).sort((a, b) => ORDER[a.phase] - ORDER[b.phase] || a.id.localeCompare(b.id)),
  }
}

/**
 * The operations panel's lists. The number beside a tab is the rows of its list, as a tab's number counts anywhere,
 * so it needs no word to say what it counts. How many bays are in use and forklifts at work, the site's card says in
 * full. The timeline has none.
 */
export function opsTabs(ids: readonly string[]): ListTab[] {
  const { docks, forklifts, trucks } = yardOf(ids)
  return [
    { key: 'docks', label: t('Docks'), count: docks.length },
    { key: 'forklifts', label: t('Forklifts'), count: forklifts.length },
    { key: 'trucks', label: t('Trucks'), count: trucks.length },
    ...(has('timeline') ? [{ key: 'timeline', label: t('Timeline'), count: null }] : []),
  ]
}
