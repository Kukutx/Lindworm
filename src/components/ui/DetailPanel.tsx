import { AnimatePresence, motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { findCharger, findContainer, findDock, findForklift, findPallet, findTruck } from '../../sim/world'
import { useStore, useTick } from '../../store/useStore'
import { ChargerDetail, ContainerDetail, DockDetail, ForkliftDetail, NetworkDetail, PalletDetail, SiteDetail, TruckDetail } from '../warehouse/details'

/** Right-hand card: the active site by default, or whatever is selected. */
export function DetailPanel() {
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
  if (!body) {
    key = overview ? 'network' : `site:${active}`
    body = overview ? <NetworkDetail /> : <SiteDetail id={active} />
  }

  return (
    <div className="absolute top-[79px] right-[26px] z-10">
      <AnimatePresence mode="popLayout" initial>
        <motion.div
          key={key}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.12 } }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="card pointer-events-auto w-[337px] px-[14px] pt-[13px] pb-[10px]"
        >
          {body}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
