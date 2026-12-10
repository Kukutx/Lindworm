import { has } from '../app/config'
import { SITE_ORDER } from '../data/sites'
import { t } from '../i18n'
import { siteStats } from '../sim/view'
import { useStore, useTick, type OpsTab } from '../store/useStore'
import type { Truck } from '../types'

/** The order the trucks tab lists trucks in: at a bay first, not yet here last. */
const ORDER: Record<Truck['phase'], number> = { working: 0, docking: 1, gate: 2, enroute: 3, departing: 4, scheduled: 5 }

/**
 * The docks, forklifts and trucks of the active site, or of every site in the network overview, the
 * panel's tabs and the one shown: the store's, or the first where it is not offered (a link from before
 * the deployment switched the timeline off).
 */
export function useOps() {
  useTick()
  const asked = useStore((s) => s.tab)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const sites = (overview ? SITE_ORDER : [active]).map(siteStats)
  const s = {
    docks: sites.flatMap((x) => x.docks),
    forklifts: sites.flatMap((x) => x.forklifts),
    trucks: sites.flatMap((x) => x.trucks),
    // Bays in use, as the site card's "Truck bays" counts them: a truck docked at each.
    docked: sites.reduce((n, x) => n + x.docked, 0),
    working: sites.reduce((n, x) => n + x.working, 0),
    place: overview ? t('{n} sites', { n: sites.length }) : sites[0].site.name,
  }
  const tabs: { key: OpsTab; label: string; count: string }[] = [
    { key: 'docks', label: t('Docks'), count: `${s.docked}/${s.docks.length}` },
    { key: 'forklifts', label: t('Forklifts'), count: `${s.working}/${s.forklifts.length}` },
    { key: 'trucks', label: t('Trucks'), count: String(s.trucks.length) },
    ...(has('timeline') ? [{ key: 'timeline' as const, label: t('Timeline'), count: '' }] : []),
  ]
  const trucks = [...s.trucks].sort((a, b) => ORDER[a.phase] - ORDER[b.phase] || a.id.localeCompare(b.id))
  const tab = tabs.some((x) => x.key === asked) ? asked : tabs[0].key
  return { s, tabs, trucks, tab }
}

export type Ops = ReturnType<typeof useOps>
