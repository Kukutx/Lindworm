import { motion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { CARRIERS } from '../../data/catalog'
import { t } from '../../i18n'
import { dockLabel, dockStatus, dockTruck, fmtInt, fmtPct, forkliftActivity, forkliftStatus, palletCount, palletFraction, truckMinutesLeft, truckStatus, type Status } from '../../sim/view'
import { useStore, type OpsTab } from '../../store/useStore'
import type { EntityRef, Truck } from '../../types'
import { useOps, type Ops } from '../../hooks/useOps'
import { markRunsOn } from '../../hooks/markRunsOn'
import { useRoomAbove } from '../../hooks/useRoomAbove'
import { DockTimeline, TimelineKey } from './DockTimeline'
import { dotStyle } from './contrast'
import { DockGlyph } from './icons'
import { cx } from './cx'
import { Bar, Chip } from './primitives'
import { pickKey } from './returnFocus'
import { tabKeys } from './roving'
import { tabCount } from './opsTabs'

function Line({ to, head, sub, children, status, tail }: { to: EntityRef; head: string; sub?: string; children: ReactNode; status: Status; tail: ReactNode }) {
  const select = useStore((s) => s.select)
  const setHover = useStore((s) => s.setHover)
  const selection = useStore((s) => s.selection)
  const on = selection?.kind === to.kind && selection.id === to.id
  return (
    <button
      data-pick={pickKey(to)}
      className={cx('flex h-[32px] w-full shrink-0 items-center gap-[8px] border-b border-line pr-[2px] pl-[6px] text-left transition-colors last:border-b-0 phone:h-[50px] phone:pl-[4px] touch:h-[44px]', on ? 'bg-brand-50' : 'hover:bg-hover')}
      onClick={() => select(to)}
      onPointerEnter={() => setHover(to)}
      onPointerLeave={() => setHover(null)}
    >
      <span className="w-[70px] shrink-0 leading-none phone:w-[66px]">
        <span className="tnum block truncate text-[11.5px] font-bold text-ink phone:text-[12.5px]">{head}</span>
        {sub && <span className="mt-[2px] block truncate text-[9.5px] text-mute phone:mt-[4px] phone:text-[10.5px]">{sub}</span>}
      </span>
      <span className="tnum flex min-w-0 flex-1 items-center gap-[7px] truncate text-[11.5px] text-ink-2 phone:text-[12px]">{children}</span>
      <Chip tone={status.tone} className="w-[70px] shrink-0 !px-0">
        {status.label}
      </Chip>
      <span className="tnum w-[64px] shrink-0 pl-[8px] text-[10.5px] text-ink-2 phone:w-[50px] phone:pl-[6px] phone:text-[11px]">{tail}</span>
      {/* A phone's rows are plainly tappable; the room goes to the text. */}
      <ChevronRight size={14} strokeWidth={2.3} className="shrink-0 text-ink phone:hidden" />
    </button>
  )
}

// The narrowest phones keep the room for the truck's id.
const Dot = ({ color }: { color: string }) => <span className="carrier-dot h-[6px] w-[6px] shrink-0 rounded-full @max-[360px]:hidden" style={dotStyle(color)} />

/** A bar and what it measures: "2/6 pallets", over two lines where the column is too narrow for one. */
/** A bar with its figure under it; `short`, where given, stands in for the figure on a phone, whose cell is too
 * narrow for the unit, and screen readers still hear the whole figure. */
function Progress({ value, text, short }: { value: number; text: string; short?: string }) {
  return (
    <span className="block">
      <Bar value={value} tone="green" className="w-[46px]" />
      {short === undefined ? (
        <span className="mt-[3px] block leading-[1.1]">{text}</span>
      ) : (
        <span className="mt-[3px] block leading-[1.1]">
          <span className="phone:hidden">{text}</span>
          <span className="hidden phone:inline">
            <span aria-hidden="true">{short}</span>
            <span className="sr-only">{text}</span>
          </span>
        </span>
      )}
    </span>
  )
}

const minutes = (tr: Truck) => t('{n} min', { n: truckMinutesLeft(tr) })

/** The rows of one tab. */
export function OpsList({ tab, ops: { s, trucks }, legend = true }: { tab: OpsTab; ops: Ops; legend?: boolean }) {
  // A bay's or a forklift's site is named under it only where the list holds several sites.
  const several = new Set(s.docks.map((d) => d.siteId)).size > 1
  return (
    <>
      {tab === 'docks' && (
        <>
          {s.docks.map((d) => {
            // The same state the bay's own card and label give: a truck on its way has booked it.
            const tr = dockTruck(d)
            return (
              <Line
                key={d.id}
                to={{ kind: 'dock', id: d.id }}
                head={d.label}
                sub={several ? d.siteId : undefined}
                status={dockStatus(d)}
                tail={!tr || tr.phase === 'docking' ? null : tr.phase === 'working' ? <Progress value={tr.done / tr.total} text={palletCount(tr.done, tr.total)} short={palletFraction(tr.done, tr.total)} /> : minutes(tr)}
              >
                {tr ? (
                  <>
                    <Dot color={CARRIERS[tr.carrier].color} />
                    <span className="truncate text-ink">
                      {tr.id}
                      <span className="@max-[360px]:hidden"> · {CARRIERS[tr.carrier].name}</span>
                    </span>
                  </>
                ) : (
                  // The chip beside it says whether the bay is free or closed; a narrow phone has room for two words.
                  <span className="truncate text-mute">{t('No truck')}</span>
                )}
              </Line>
            )
          })}
        </>
      )}

      {tab === 'timeline' && <DockTimeline docks={s.docks} legend={legend} />}

      {tab === 'forklifts' &&
        s.forklifts.map((f) => (
          <Line key={f.id} to={{ kind: 'forklift', id: f.id }} head={f.id} sub={several ? f.siteId : undefined} status={forkliftStatus(f)} tail={<Progress value={f.battery / 100} text={fmtPct(f.battery)} />}>
            <span className="truncate text-ink">{forkliftActivity(f)}</span>
          </Line>
        ))}

      {tab === 'trucks' &&
        (trucks.length ? (
          trucks.map((tr) => (
            <Line
              key={tr.id}
              to={{ kind: 'truck', id: tr.id }}
              head={tr.id}
              sub={CARRIERS[tr.carrier].name}
              status={truckStatus(tr)}
              tail={
                // The chip names the state; this column holds a measure, and docking or leaving has none.
                tr.phase === 'working' ? <Progress value={tr.done / tr.total} text={palletCount(tr.done, tr.total)} short={palletFraction(tr.done, tr.total)} /> : tr.phase === 'docking' || tr.phase === 'departing' ? null : minutes(tr)
              }
            >
              <Dot color={CARRIERS[tr.carrier].color} />
              <span className="truncate text-ink">
                {tr.phase === 'working' || tr.phase === 'docking'
                  ? several
                    ? `${tr.siteId} · ${dockLabel(tr)}`
                    : dockLabel(tr)
                  : tr.phase === 'departing'
                    ? t('From {site}', { site: tr.siteId })
                    : t('To {site}', { site: tr.siteId })}
              </span>
            </Line>
          ))
        ) : (
          <div className="grid h-[64px] place-items-center text-[11.5px] text-mute phone:text-[12.5px]">{t('No trucks right now')}</div>
        ))}
    </>
  )
}

/** Bottom-right: docks, forklifts and trucks of the active site, or of every site in the network overview. */
export function OpsPanel() {
  const ops = useOps()
  const { tab } = ops
  const setTab = useStore((s) => s.setTab)
  const panel = useRef<HTMLDivElement>(null)
  useRoomAbove(panel, '--ops-room')

  return (
    <motion.div
      ref={panel}
      data-panel="ops"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute right-[26px] bottom-[26px] z-10 w-[430px] px-[12px] pt-[10px] pb-[8px] @max-[1360px]:bottom-[157px]"
    >
      <div className="flex items-center gap-[9px] pb-[7px]">
        <DockGlyph />
        <div className="flex rounded-[9px] bg-seg p-[2px]" role="tablist" onKeyDown={tabKeys}>
          {ops.tabs.map((item) => {
            const count = tabCount(ops, item.key)
            return (
              <button
                key={item.key}
                id={`ops-tab-${item.key}`}
                role="tab"
                aria-selected={tab === item.key}
                aria-controls="ops-panel"
                tabIndex={tab === item.key ? 0 : -1}
                onClick={() => setTab(item.key)}
                // On a touch screen 40 px, and tapped in 44 over the strip's edge.
                className={cx('flex h-[24px] items-center gap-[5px] rounded-[7px] px-[8px] text-[11.5px] font-semibold transition-all touch:h-[40px] touch:px-[11px] touch:hit-area', tab === item.key ? 'bg-raised text-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
              >
                {item.label}
                {count !== null && <span className={cx('tnum text-[10.5px] font-semibold', tab === item.key ? 'text-brand-ink' : 'text-mute')}>{fmtInt(count)}</span>}
              </button>
            )
          })}
        </div>
        <span className="ml-auto truncate pr-[6px] text-[11px] text-ink-2">{ops.s.place}</span>
      </div>

      {/* A site with more bays than show has a shadow at the list's foot, so the list reads as one that scrolls. */}
      <div id="ops-panel" role="tabpanel" aria-labelledby={`ops-tab-${tab}`} className="thin-scroll fade-more inset-focus relative flex max-h-[128px] flex-col overflow-y-auto touch:max-h-[176px]">
        <div ref={markRunsOn} className="flex flex-col">
          <OpsList tab={tab} ops={ops} legend={false} />
        </div>
        <div className="card-end" aria-hidden />
      </div>
      {/* Under the rows, not after them: the list scrolls, the key stays in view. */}
      {tab === 'timeline' && <TimelineKey className="mt-[5px] pl-[2px] text-[10.5px]" />}
    </motion.div>
  )
}
