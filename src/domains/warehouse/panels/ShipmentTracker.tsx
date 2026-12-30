import { Archive as Package, Box, Check, ChevronRight, FileText, Truck as TruckIcon, type LucideIcon } from 'lucide-react'
import { useRef } from 'react'
import { CARRIERS } from '../data/catalog'
import { SITE_ORDER } from '../data/sites'
import { t } from '../../../i18n'
import { dockTruck, fmtTime, primaryTruck, truckMinutesToBay, truckProgress, truckStatus } from '../sim/view'
import { findDock, findForklift, findTruck, world } from '../sim/world'
import { useRoomAbove } from '../../../hooks/useRoomAbove'
import { useStore, useTick } from '../../../store/useStore'
import type { EntityRef, SiteId, Truck } from '../types'
import { TruckGlyph } from '../../../components/ui/icons'
import { cx } from '../../../components/ui/cx'
import { Chip, Thumb } from '../../../components/ui/primitives'
import { motion } from '../../../components/ui/motion'

type StepState = 'done' | 'current' | 'pending'
interface Step {
  icon: LucideIcon
  label: string
  time: string
  state: StepState
}

/** Works out the five milestones for the shipment riding on a truck. */
function stepsFor(tr: Truck): Step[] {
  const s = world.shipments[tr.shipmentId]
  const now = world.clock
  const left = truckMinutesToBay(tr)
  const at = (m: number) => fmtTime(m)
  const eta = (m: number) => t('ETA {time}', { time: fmtTime(m) })
  const count = { a: tr.done, b: tr.total }
  const base: Step[] = [
    { icon: FileText, label: t('Order Confirmed'), time: at(s?.confirmedAt ?? now - 170), state: 'done' },
    { icon: Box, label: t('Picked'), time: at(s?.pickedAt ?? now - 80), state: 'done' },
  ]
  if (tr.flow === 'outbound') {
    // Leaves from our dock: loading happens here.
    if (tr.phase === 'working' && tr.done < tr.total) {
      return [
        ...base,
        { icon: Package, label: t('Loading {a}/{b} pallets', count, count.b), time: eta(now + left), state: 'current' },
        { icon: TruckIcon, label: t('In Transit'), time: eta(now + left + 8), state: 'pending' },
        { icon: Check, label: t('Delivered'), time: eta(now + left + 40), state: 'pending' },
      ]
    }
    const loaded = tr.phase === 'working' || tr.phase === 'departing'
    return [
      ...base,
      { icon: Package, label: loaded ? t('Loaded') : t('Loading'), time: loaded ? at(now) : eta(now + left + 14), state: loaded ? 'done' : 'pending' },
      { icon: TruckIcon, label: t('In Transit'), time: loaded ? at(now) : eta(now + left + 22), state: loaded ? 'current' : 'pending' },
      { icon: Check, label: t('Delivered'), time: eta(now + (loaded ? 34 : left + 54)), state: 'pending' },
    ]
  }
  // Inbound: it was loaded elsewhere and is delivered when we finish unloading.
  const emptied = tr.phase === 'departing'
  const arrived = tr.phase === 'working' || emptied
  const finished = emptied || (arrived && tr.done >= tr.total)
  return [
    ...base,
    { icon: Package, label: t('Loaded'), time: at(s?.loadedAt ?? now - 30), state: 'done' },
    { icon: TruckIcon, label: t('In Transit'), time: at(s?.transitAt ?? now - 8), state: arrived ? 'done' : 'current' },
    finished
      ? { icon: Check, label: t('Delivered'), time: at(now), state: 'done' }
      : arrived
        ? { icon: Check, label: t('Unloading {a}/{b} pallets', count, count.b), time: eta(now + left), state: 'current' }
        : { icon: Check, label: t('Delivered'), time: eta(now + left + tr.total * 2.4), state: 'pending' },
  ]
}

function truckFor(selection: EntityRef | null, sites: readonly SiteId[]): Truck | undefined {
  if (selection?.kind === 'truck') return findTruck(selection.id)
  if (selection?.kind === 'forklift') {
    const f = findForklift(selection.id)
    const tr = f?.truckId ? findTruck(f.truckId) : undefined
    if (tr) return tr
  }
  if (selection?.kind === 'dock') {
    const d = findDock(selection.id)
    const tr = d ? dockTruck(d) : undefined
    if (tr) return tr
  }
  return primaryTruck(sites)
}

function Node({ step }: { step: Step }) {
  const Icon = step.icon
  const current = step.state === 'current'
  return (
    <span
      className={cx(
        'relative z-[1] grid place-items-center rounded-full transition-all duration-500',
        current ? 'step-current h-[30px] w-[30px] bg-brand text-white' : 'h-[24px] w-[24px]',
        step.state === 'done' && 'bg-brand text-white shadow-[0_2px_6px_-1px_rgb(47_92_234/0.55)]',
        step.state === 'pending' && 'bg-seg text-faint',
      )}
    >
      <Icon size={current ? 15 : 12.5} strokeWidth={2.2} />
    </span>
  )
}

/** The truck whose shipment is followed: the selection's, or the busiest one in view. */
function useTracked() {
  useTick()
  const selection = useStore((s) => s.selection)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  return { truck: truckFor(selection as EntityRef | null, overview ? SITE_ORDER : [active]), overview, selection }
}

// The right-hand column, the camera controls (37 px wide, 373 px from the edge) and the detail card, starts this far from the right.
const RIGHT_COLUMN = 410
/** Whether the tracker, on a narrow window, reaches under the right-hand column. */
const reachesUnder = (tracker: HTMLElement, layout: HTMLElement) => tracker.offsetLeft + tracker.offsetWidth + 12 > layout.clientWidth - RIGHT_COLUMN

/** Bottom-left: the live milestone rail and the shipment it belongs to. */
export function ShipmentTracker() {
  const { truck, overview } = useTracked()
  const select = useStore((s) => s.select)
  const progress = truck && truckProgress(truck)
  const panel = useRef<HTMLDivElement>(null)
  useRoomAbove(panel, '--tracker-room', reachesUnder)

  return (
    <motion.div
      ref={panel}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute bottom-[26px] left-[31px] z-10 flex h-[121px] w-[860px] gap-[14px] p-[10px] pl-[16px] @max-[930px]:w-[calc(100%-62px)]"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[30px] items-center gap-[9px]">
          <TruckGlyph />
          <span className="text-[14px] font-bold tracking-[-0.01em] text-ink">{t('Shipment Tracking')}</span>
          {truck && (
            <span className="tnum ml-auto text-[11px] text-ink-2">
              {truck.id} · {CARRIERS[truck.carrier].name}
            </span>
          )}
        </div>
        {truck ? <Rail steps={stepsFor(truck)} /> : <div className="grid flex-1 place-items-center text-[11.5px] text-mute">{overview ? t('No active shipments') : t('No active shipments at this site')}</div>}
      </div>

      {truck && progress && (
        <button
          className="flex w-[256px] shrink-0 items-center gap-[10px] rounded-[12px] bg-brand-50 px-[12px] text-left transition-colors hover:bg-brand-100 @max-[930px]:hidden"
          onClick={() => select({ kind: 'truck', id: truck.id })}
        >
          <Thumb k={`truck:${truck.carrier}`} size={54} pad={0} className="!bg-transparent" />
          <span className="min-w-0 flex-1 leading-none">
            <span className="block text-[12.5px] font-bold text-ink">#{truck.shipmentId}</span>
            <span className="mt-[5px] block truncate text-[11px] text-ink-2">{t('To: {dest}', { dest: world.shipments[truck.shipmentId]?.destination ?? '' })}</span>
            <span className="mt-[6px] flex items-center gap-[6px]">
              <Chip tone={truckStatus(truck).tone} className="h-[18px] shrink-0 !px-[7px] text-[10.5px]">
                {truckStatus(truck).label}
              </Chip>
              {progress.when && <span className="tnum truncate text-[11px] text-ink-2">{progress.when}</span>}
            </span>
            <span className="tnum mt-[6px] block truncate text-[11px] text-ink-2">{progress.where}</span>
          </span>
          <ChevronRight size={15} strokeWidth={2.3} className="shrink-0 text-ink-2" />
        </button>
      )}
    </motion.div>
  )
}

function Rail({ steps }: { steps: Step[] }) {
  return (
    <div className="relative mt-[3px] flex flex-1 justify-between pr-[6px]">
      {steps.map((step, i) => (
        <div key={i} className="relative flex w-[90px] flex-col items-center">
          {i > 0 && (
            <span className="absolute top-[14px] right-1/2 h-[2.5px] w-[calc(100%+31px)] -translate-y-1/2 rounded-full bg-track">
              <span className={cx('block h-full rounded-full bg-brand transition-[width] duration-700', step.state === 'pending' ? 'w-0' : 'w-full')} />
            </span>
          )}
          <span className="grid h-[30px] place-items-center">
            <Node step={step} />
          </span>
          <span className={cx('tnum mt-[7px] text-[11.5px] leading-none font-medium whitespace-nowrap', step.state === 'pending' ? 'text-ink-2' : 'text-ink')}>{step.label}</span>
          <span className="tnum mt-[4px] text-[10.5px] leading-none whitespace-nowrap text-mute">{step.time}</span>
        </div>
      ))}
    </div>
  )
}

/**
 * The tracker in the phone's sheet: the same milestones, one under another,
 * and the shipment's truck one tap away unless it is the one already open.
 */
export function TrackerSection() {
  const { truck, overview, selection } = useTracked()
  const select = useStore((s) => s.select)
  const progress = truck && truckProgress(truck)
  const open = selection?.kind === 'truck' && selection.id === truck?.id
  return (
    <section className="mt-[14px] border-t border-line pt-[12px]" aria-label={t('Shipment Tracking')}>
      <div className="flex h-[24px] items-center gap-[9px]">
        <TruckGlyph />
        <span className="text-[14px] font-bold tracking-[-0.01em] text-ink">{t('Shipment Tracking')}</span>
        {truck && <span className="tnum ml-auto truncate text-[11.5px] text-ink-2">#{truck.shipmentId}</span>}
      </div>
      {!truck || !progress ? (
        <div className="grid h-[56px] place-items-center text-[12.5px] text-mute">{overview ? t('No active shipments') : t('No active shipments at this site')}</div>
      ) : (
        <>
          {!open && (
            <button className="mt-[10px] flex min-h-[56px] w-full items-center gap-[10px] rounded-[12px] bg-brand-50 px-[10px] py-[6px] text-left active:bg-brand-100" onClick={() => select({ kind: 'truck', id: truck.id })}>
              <Thumb k={`truck:${truck.carrier}`} size={44} pad={0} className="!bg-transparent" />
              <span className="min-w-0 flex-1 leading-none">
                <span className="tnum block truncate text-[12.5px] font-bold text-ink">
                  {truck.id} · {CARRIERS[truck.carrier].name}
                </span>
                <span className="mt-[5px] block truncate text-[11.5px] text-ink-2">{t('To: {dest}', { dest: world.shipments[truck.shipmentId]?.destination ?? '' })}</span>
                <span className="mt-[5px] flex items-center gap-[6px]">
                  <Chip tone={truckStatus(truck).tone} className="h-[20px] shrink-0 !px-[7px] text-[11px]">
                    {truckStatus(truck).label}
                  </Chip>
                  {progress.when && <span className="tnum truncate text-[11.5px] text-ink-2">{progress.when}</span>}
                </span>
              </span>
              <ChevronRight size={16} strokeWidth={2.3} className="shrink-0 text-ink-2" />
            </button>
          )}
          <ol className="mt-[8px]">
            {stepsFor(truck).map((step, i) => (
              <li key={i} className="relative flex h-[38px] items-center gap-[12px]">
                {i > 0 && (
                  // From the step above to this one; filled once this step is reached.
                  <span className={cx('absolute top-[-19px] left-[14px] h-[38px] w-[2.5px] -translate-x-1/2 rounded-full', step.state === 'pending' ? 'bg-track' : 'bg-brand')} />
                )}
                <span className="grid w-[30px] shrink-0 place-items-center">
                  <Node step={step} />
                </span>
                <span className={cx('tnum min-w-0 flex-1 truncate text-[12.5px] font-medium', step.state === 'pending' ? 'text-ink-2' : 'text-ink')}>{step.label}</span>
                <span className="tnum shrink-0 text-[11.5px] text-mute">{step.time}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
