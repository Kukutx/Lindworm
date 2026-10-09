import { motion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { CARRIERS } from '../../data/catalog'
import { has } from '../../app/config'
import { t } from '../../i18n'
import { dockLabel, dockStatus, dockTruck, forkliftActivity, forkliftStatus, siteStats, truckMinutesLeft, truckStatus, type Status } from '../../sim/view'
import { useStore, useTick, type OpsTab } from '../../store/useStore'
import type { EntityRef, Truck } from '../../types'
import { DockTimeline } from './DockTimeline'
import { DockGlyph } from './icons'
import { cx } from './cx'
import { Bar, Chip } from './primitives'

const ORDER: Record<Truck['phase'], number> = { working: 0, docking: 1, gate: 2, enroute: 3, departing: 4, scheduled: 5 }

function Line({ to, head, sub, children, status, tail }: { to: EntityRef; head: string; sub: string; children: ReactNode; status: Status; tail: ReactNode }) {
  const select = useStore((s) => s.select)
  const setHover = useStore((s) => s.setHover)
  const selection = useStore((s) => s.selection)
  const on = selection?.kind === to.kind && selection.id === to.id
  return (
    <button
      className={cx('flex h-[32px] w-full shrink-0 items-center gap-[8px] border-b border-line pr-[2px] pl-[6px] text-left transition-colors last:border-b-0', on ? 'bg-brand-50' : 'hover:bg-hover')}
      onClick={() => select(to)}
      onPointerEnter={() => setHover(to)}
      onPointerLeave={() => setHover(null)}
    >
      <span className="w-[58px] shrink-0 leading-none">
        <span className="tnum block truncate text-[11.5px] font-bold text-ink">{head}</span>
        <span className="mt-[2px] block truncate text-[9.5px] text-mute">{sub}</span>
      </span>
      <span className="tnum flex min-w-0 flex-1 items-center gap-[7px] truncate text-[11.5px] text-ink-2">{children}</span>
      <Chip tone={status.tone} className="w-[70px] shrink-0 !px-0">
        {status.label}
      </Chip>
      <span className="tnum w-[56px] shrink-0 pl-[8px] text-[10.5px] text-ink-2">{tail}</span>
      <ChevronRight size={14} strokeWidth={2.3} className="shrink-0 text-ink" />
    </button>
  )
}

const Dot = ({ color }: { color: string }) => <span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: color }} />

function Progress({ value, text }: { value: number; text: string }) {
  return (
    <span className="block">
      <Bar value={value} tone="green" className="w-[46px]" />
      <span className="mt-[3px] block leading-none">{text}</span>
    </span>
  )
}

const minutes = (tr: Truck) => t('{n} min', { n: truckMinutesLeft(tr) })

/** Bottom-right: docks, forklifts and trucks of the active site. */
export function OpsPanel() {
  useTick()
  const active = useStore((s) => s.activeSite)
  const tab = useStore((s) => s.tab)
  const setTab = useStore((s) => s.setTab)
  const s = siteStats(active)
  const tabs: { key: OpsTab; label: string; count: string }[] = [
    { key: 'docks', label: t('Docks'), count: `${s.busy}/${s.docks.length}` },
    { key: 'forklifts', label: t('Forklifts'), count: `${s.working}/${s.forklifts.length}` },
    { key: 'trucks', label: t('Trucks'), count: String(s.trucks.length) },
    ...(has('timeline') ? [{ key: 'timeline' as const, label: t('Timeline'), count: '' }] : []),
  ]
  const trucks = [...s.trucks].sort((a, b) => ORDER[a.phase] - ORDER[b.phase] || a.id.localeCompare(b.id))
  const inbound = trucks.filter((tr) => tr.phase === 'enroute' || tr.phase === 'gate')

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute right-[26px] bottom-[26px] z-10 w-[430px] px-[12px] pt-[10px] pb-[8px] @max-[1339px]:bottom-[157px]"
    >
      <div className="flex items-center gap-[9px] pb-[7px]">
        <DockGlyph />
        <div className="flex rounded-[9px] bg-seg p-[2px]">
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={cx('flex h-[24px] items-center gap-[5px] rounded-[7px] px-[8px] text-[11.5px] font-semibold transition-all', tab === item.key ? 'bg-raised text-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
            >
              {item.label}
              {item.count && <span className={cx('tnum text-[10.5px] font-semibold', tab === item.key ? 'text-brand' : 'text-mute')}>{item.count}</span>}
            </button>
          ))}
        </div>
        <span className="ml-auto truncate pr-[6px] text-[11px] text-ink-2">{s.site.name}</span>
      </div>

      <div className="thin-scroll flex max-h-[128px] flex-col overflow-y-auto">
        {tab === 'docks' && (
          <>
            {s.docks.map((d) => {
              const tr = dockTruck(d)
              const here = tr && (tr.phase === 'working' || tr.phase === 'docking') ? tr : undefined
              const status: Status = here ? dockStatus(d) : d.closed ? { label: t('Closed'), tone: 'red' } : { label: t('Available'), tone: 'grey' }
              return (
                <Line
                  key={d.id}
                  to={{ kind: 'dock', id: d.id }}
                  head={d.label}
                  sub={d.siteId}
                  status={status}
                  tail={here?.phase === 'working' ? <Progress value={here.done / here.total} text={`${here.done}/${here.total}`} /> : here ? t('docking') : null}
                >
                  {here ? (
                    <>
                      <Dot color={CARRIERS[here.carrier].color} />
                      <span className="truncate text-ink">
                        {here.id} · {CARRIERS[here.carrier].name}
                      </span>
                    </>
                  ) : (
                    <span className="text-mute">{d.closed ? t('Closed to new trucks') : t('No truck assigned')}</span>
                  )}
                </Line>
              )
            })}
            {inbound.map((tr) => (
              <Line key={tr.id} to={{ kind: 'truck', id: tr.id }} head={t('Inbound')} sub={tr.siteId} status={truckStatus(tr)} tail={minutes(tr)}>
                <Dot color={CARRIERS[tr.carrier].color} />
                <span className="truncate text-ink">
                  {tr.id} · {CARRIERS[tr.carrier].name}
                </span>
              </Line>
            ))}
          </>
        )}

        {tab === 'timeline' && <DockTimeline docks={s.docks} />}

        {tab === 'forklifts' &&
          s.forklifts.map((f) => (
            <Line key={f.id} to={{ kind: 'forklift', id: f.id }} head={f.id} sub={f.siteId} status={forkliftStatus(f)} tail={<Progress value={f.battery / 100} text={`${Math.round(f.battery)}%`} />}>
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
                  tr.phase === 'working' ? <Progress value={tr.done / tr.total} text={`${tr.done}/${tr.total}`} /> : tr.phase === 'docking' ? t('docking') : tr.phase === 'departing' ? t('leaving') : minutes(tr)
                }
              >
                <Dot color={CARRIERS[tr.carrier].color} />
                <span className="truncate text-ink">
                  {tr.phase === 'working' || tr.phase === 'docking' ? `${tr.siteId} · ${dockLabel(tr)}` : tr.phase === 'departing' ? t('From {site}', { site: tr.siteId }) : t('To {site}', { site: tr.siteId })}
                </span>
              </Line>
            ))
          ) : (
            <div className="grid h-[64px] place-items-center text-[11.5px] text-mute">{t('No trucks on site right now')}</div>
          ))}
      </div>
    </motion.div>
  )
}
