import { siteLabels, type AppConfig } from '../../app/config'
import { PRODUCTS } from './data/catalog'
import { defineSites, type SiteInput } from './data/layout'
import { ALL_SITES, BUILT_IN_SITES, REGION, SITES, SITE_ORDER, area, enableSites } from './data/sites'
import { applyCatalog } from './extend'
import { resetAlerts } from './sim/alerts'
import { resetHistory } from './sim/history'
import { forgetRoutes } from './sim/recording'
import { resetTrend } from './sim/trend'
import { resetWorld, world } from './sim/world'

/** What of a deployment's settings makes its yard: plain data, so that the what-if's worker can be given the same. */
export type SiteSettings = Pick<AppConfig, 'sites' | 'region' | 'catalog' | 'alerts'>

export const siteSettings = ({ sites, region, catalog, alerts }: AppConfig): SiteSettings => ({ sites, region, catalog, alerts })

/**
 * Sets the yard up as a deployment has it: its carriers, products and thresholds, its sites and what they are called.
 * Before anything uses them. Gives what the settings say that could not be used.
 */
export function setUpSites(settings: SiteSettings): string[] {
  applyCatalog(settings)
  const sites = settings.sites as Record<string, SiteInput>
  // `"*"` speaks for the sites this build comes with that the file does not name.
  const everyOther = Object.hasOwn(sites, '*') ? sites['*'] : undefined
  const kept = BUILT_IN_SITES.filter((id) => (Object.hasOwn(sites, id) ? sites[id] : everyOther)?.enabled !== false)
  const { '*': _, ...named } = sites
  const { ids, problems } = defineSites(named, kept, (key) => Object.hasOwn(PRODUCTS, key))
  ALL_SITES.splice(0, ALL_SITES.length, ...new Set([...BUILT_IN_SITES, ...ids]))
  // The world was seeded for the sites of the build, so it is built again for these.
  const wanted = ALL_SITES.filter((id) => kept.includes(id) || ids.includes(id))
  if (ids.length || (wanted.length && wanted.length < ALL_SITES.length)) {
    enableSites(wanted)
    forgetRoutes()
    resetWorld()
    resetHistory()
    resetTrend()
    resetAlerts()
  }
  // Site names are the customer's, not ours.
  for (const [id, labels] of siteLabels(settings.sites, SITE_ORDER)) for (const target of [SITES[id], world.sites[id]]) if (target) Object.assign(target, labels)
  area.name = settings.region ?? (ids.length ? '' : REGION)
  return problems
}
