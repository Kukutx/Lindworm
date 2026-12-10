import type { Ops } from '../../hooks/useOps'
import type { OpsTab } from '../../store/useStore'

/**
 * The number beside an operations tab: the rows of its list, as a tab's number counts anywhere, so it needs no
 * word to say what it counts. How many bays are in use and forklifts at work, the site's card says in full.
 * The timeline has none.
 */
export function tabCount({ s }: Ops, key: OpsTab): number | null {
  if (key === 'docks') return s.docks.length
  if (key === 'forklifts') return s.forklifts.length
  if (key === 'trucks') return s.trucks.length
  return null
}
