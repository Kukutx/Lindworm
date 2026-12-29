import type { ReactNode } from 'react'
import { SITE, domain } from '../domain'
import { useStore, useTick } from '../store/useStore'

/**
 * What the detail card shows: whatever is selected, or else the active site
 * (or the whole network in the overview). `selected` is false for the latter,
 * also when the selection is no longer in the world.
 */
export function useDetail(): { key: string; body: ReactNode; selected: boolean } {
  useTick()
  const selection = useStore((s) => s.selection)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const { detail, PlaceDetail } = domain()

  const body = selection && selection.kind !== SITE ? detail(selection) : null
  if (selection && body) return { key: `${selection.kind}:${selection.id}`, body, selected: true }
  return { key: overview ? 'network' : `site:${active}`, body: <PlaceDetail id={overview ? null : active} />, selected: false }
}
