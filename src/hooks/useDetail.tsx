import type { ReactNode } from 'react'
import { ChargerDetail, ContainerDetail, DockDetail, ForkliftDetail, NetworkDetail, PalletDetail, SiteDetail, TruckDetail } from '../components/warehouse/details'
import { findCharger, findContainer, findDock, findForklift, findPallet, findTruck } from '../sim/world'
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

  let body: ReactNode = null
  let key = `site:${active}`
  if (selection) {
    key = `${selection.kind}:${selection.id}`
    switch (selection.kind) {
      case 'truck': {
        const t = findTruck(selection.id)
        body = t ? <TruckDetail truck={t} /> : null
        break
      }
      case 'forklift': {
        const f = findForklift(selection.id)
        body = f ? <ForkliftDetail forklift={f} /> : null
        break
      }
      case 'pallet': {
        const p = findPallet(selection.id)
        body = p ? <PalletDetail pallet={p} /> : null
        break
      }
      case 'dock': {
        const d = findDock(selection.id)
        body = d ? <DockDetail dock={d} /> : null
        break
      }
      case 'charger': {
        const c = findCharger(selection.id)
        body = c ? <ChargerDetail charger={c} /> : null
        break
      }
      case 'container': {
        const c = findContainer(selection.id)
        body = c ? <ContainerDetail container={c} /> : null
        break
      }
    }
  }
  if (body) return { key, body, selected: true }
  return { key: overview ? 'network' : `site:${active}`, body: overview ? <NetworkDetail /> : <SiteDetail id={active} />, selected: false }
}
