import type { ReactNode } from 'react'
import { BusyCard } from '../components/ui/BusyCard'
import { WithSections } from '../components/ui/Sections'
import { SunCard } from '../components/ui/SunCard'
import { WhatIfCard } from '../components/ui/WhatIfCard'
import { SITE, domain } from '../domain'
import { useStore, useTick } from '../store/useStore'

/**
 * What the detail card shows: whatever is selected, or else the active site
 * (or the whole network in the overview). `selected` is false for the latter,
 * also when the selection is no longer in the world. An open what-if, or a look at the sun or at where it has been busy, takes the card.
 */
export function useDetail(): { key: string; body: ReactNode; selected: boolean } {
  useTick()
  const selection = useStore((s) => s.selection)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const whatIf = useStore((s) => s.whatIf)
  const sunStudy = useStore((s) => s.sunStudy)
  const busy = useStore((s) => s.busy)
  const { detail, PlaceDetail } = domain()

  if (sunStudy) return { key: 'sun', body: <SunCard />, selected: true }
  if (busy) return { key: 'busy', body: <BusyCard />, selected: true }
  if (whatIf) return { key: 'what-if', body: <WhatIfCard />, selected: true }
  const body = selection && selection.kind !== SITE ? detail(selection) : null
  if (selection && body) return { key: `${selection.kind}:${selection.id}`, body: <WithSections of={selection}>{body}</WithSections>, selected: true }
  return { key: overview ? 'network' : `site:${active}`, body: overview ? <PlaceDetail id={null} /> : <WithSections of={{ kind: SITE, id: active }}><PlaceDetail id={active} /></WithSections>, selected: false }
}
