import { domain } from '../domain'
import { t } from '../i18n'
import { useStore, useTick } from '../store/useStore'

/**
 * The operations panel's lists for the active site, or for every site in the network overview: which places they
 * cover, the tabs and the one shown, which is the store's, or the first where it is not offered (a link from before
 * the deployment switched it off).
 */
export function useOps() {
  useTick()
  const asked = useStore((s) => s.tab)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const { places, place, tabs: tabsOf } = domain()
  const sites = overview ? places : [active]
  const tabs = tabsOf(sites)
  const tab = tabs.some((x) => x.key === asked) ? asked : (tabs[0]?.key ?? '')
  return { sites, place: overview ? t('{n} sites', { n: sites.length }, sites.length) : place(active).name, tabs, tab }
}

export type Ops = ReturnType<typeof useOps>
