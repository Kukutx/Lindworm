import { DoorOpen, LogOut } from 'lucide-react'
import { CARRIERS, PRODUCTS } from '../data/catalog'
import { SITES, SITE_ORDER, area } from '../data/sites'
import { has } from '../../../app/config'
import { useTouchScreen } from '../../../app/layout'
import { Concerns } from '../../../components/ui/Concerns'
import { usePhone } from '../../../hooks/usePhone'
import { t } from '../../../i18n'
import { departNow, toggleBay, toggleHold, toggleRest } from '../sim/actions'
import { ALERT_RULES, computeAlerts } from '../sim/alerts'
import {
  bayName,
  chargerStatus,
  dockStatus,
  distanceText,
  dockSummary,
  dockTruck,
  energyText,
  fmtInt,
  fmtPct,
  fmtTime,
  forkliftActivity,
  forkliftStatus,
  latenessText,
  palletsMoved,
  productCategory,
  productName,
  reasonText,
  siteStats,
  siteStatus,
  speedText,
  truckCargo,
  truckDistanceLeft,
  truckEta,
  truckRouteLength,
  truckSpeedKmh,
  truckStatus,
  truckSummary,
  trucksLine,
  weightText,
} from '../sim/view'
import { findCharger, findForklift, isCharged, truckLateness, world } from '../sim/world'
import { useStore } from '../../../store/useStore'
import type { Charger, Container, Dock, Forklift, Pallet, SiteId, Truck } from '../types'
import { textOn } from '../../../components/ui/contrast'
import { cx } from '../../../components/ui/cx'
import { Action, Actions, Header, Link, Meter, StatusLine, Tile } from '../../../components/ui/card'
import { EYEBROW, HEAD, SUB, TITLE, TUCKED_OFF } from '../../../components/ui/cardHead'
import { Bar, Chip, Row, Thumb } from '../../../components/ui/primitives'

/* ---------------------------------------------------------------- */
/*  Site                                                              */
/* ---------------------------------------------------------------- */
/** The way into a building, and back out of it. */
function EnterButton({ id }: { id: SiteId }) {
  const inside = useStore((s) => s.inside)
  const enter = useStore((s) => s.enterSite)
  const exit = useStore((s) => s.exitSite)
  const phone = usePhone()
  const here = inside === id
  // On a phone the banner above the sheet is the way out, always in view; the card does not repeat it.
  if (here && phone) return null
  return (
    <div className="card-foot pt-[9px] phone:pt-[12px] group-data-[short]/card:pt-[6px]">
      <button
        onClick={() => (here ? exit() : enter(id))}
        className={cx(
          'flex h-[30px] w-full items-center justify-center gap-[7px] rounded-[9px] text-[11.5px] font-semibold transition-colors phone:h-[44px] phone:rounded-[11px] phone:text-[12.5px] touch:hit-area',
          here ? 'border border-line-2 bg-card text-ink hover:bg-tile' : 'bg-brand text-white hover:bg-brand-600',
        )}
      >
        {here ? <LogOut size={13} strokeWidth={2.3} /> : <DoorOpen size={14} strokeWidth={2.2} />}
        {here ? t('Back to the yard') : t('Step inside')}
      </button>
    </div>
  )
}

export function SiteDetail({ id }: { id: SiteId }) {
  const s = siteStats(id)
  const { site, lead } = s
  return (
    <>
      <Header
        thumb={`site:${id}`}
        eyebrow={`${t(site.kind)} · ${id}`}
        title={site.name}
        sub={site.address}
        closable={false}
      />
      <StatusLine status={siteStatus(computeAlerts(), id)}>
        {`${trucksLine(s.docked, s.onTheWay)} · ${t('{n} pallets staged', { n: s.staged }, s.staged)}`}
      </StatusLine>
      <div className="grid grid-cols-2 gap-[7px]">
        {/* Stock is counted in pallets; the inventory below, in units. */}
        <Tile label={t('Stock on hand')} bar={site.stock / site.capacity}>
          {fmtInt(site.stock)}
          <span className="text-[11px] font-medium whitespace-nowrap text-mute">{t('/ {n} pallets', { n: fmtInt(site.capacity) }, site.capacity)}</span>
        </Tile>
        {/* In use while a truck is docked at it: the trucks the other lines call docked, one to a bay. */}
        <Tile label={t('Truck bays')} bar={s.docked / s.docks.length} tone="green">
          {fmtInt(s.docked)}
          <span className="text-[11px] font-medium whitespace-nowrap text-mute">{t('/ {n} in use', { n: s.docks.length })}</span>
        </Tile>
        <Tile label={t('Outbound today')}>
          {fmtInt(site.outboundToday)}
          <span className="text-[11px] font-medium text-ink-2">{t('trucks', undefined, site.outboundToday)}</span>
        </Tile>
        <Tile label={t('Put-aways today')}>
          {fmtInt(site.putAwaysToday)}
          <span className="text-[11px] font-medium text-ink-2">{t('pallets', undefined, site.putAwaysToday)}</span>
        </Tile>
      </div>

      <div className="mt-[11px] flex items-baseline justify-between pb-[3px] group-data-[short]/card:mt-[8px] group-data-[short]/card:leading-[15px]">
        <span className="text-[11.5px] font-bold text-ink">{t('Inventory')}</span>
        <span className="text-[10px] text-mute phone:text-[11px]">{t('units')}</span>
      </div>
      {site.inventory.map((item) => (
        <div key={item.product} data-part={`${id}:${item.product}`} className="flex h-[30px] items-center gap-[9px] border-b border-line last:border-b-0 phone:h-[38px]">
          <Thumb k={`icon:${PRODUCTS[item.product].icon}`} size={22} pad={0} className="!rounded-[6px] !bg-transparent" />
          <span className="flex-1 truncate text-[11.5px] text-ink-2 phone:text-[12.5px]">{productName(item.product)}</span>
          <span className="tnum text-[11.5px] font-bold text-ink phone:text-[12.5px]">{fmtInt(item.units)}</span>
          <Chip tone={item.status === 'In Stock' ? 'green' : 'amber'} className="min-w-[58px] !px-[5px] text-[10.5px]">
            {t(item.status)}
          </Chip>
        </div>
      ))}

      <div className="mt-[9px] flex items-baseline justify-between pb-[2px] group-data-[short]/card:mt-[7px] group-data-[short]/card:leading-[15px]">
        <span className="text-[11.5px] font-bold text-ink">{t('Forklift fleet')}</span>
        <span className="tnum text-[10px] text-mute phone:text-[11px]">{t('{a}/{b} working', { a: s.working, b: s.forklifts.length })}</span>
      </div>
      {lead && (
        <div className="flex h-[24px] items-center gap-[8px] phone:h-[34px]">
          <span className="w-[38px] text-[11.5px] font-bold text-ink phone:w-[42px] phone:text-[12.5px]">{lead.id}</span>
          <span className="flex-1 truncate text-[10.5px] text-ink-2 phone:text-[11.5px]">{forkliftActivity(lead)}</span>
          <Bar value={lead.battery / 100} tone="green" className="w-[40px]" />
          <span className="tnum min-w-[26px] shrink-0 text-right text-[10.5px] whitespace-nowrap text-ink-2 phone:min-w-[32px] phone:text-[11.5px]">{fmtPct(lead.battery)}</span>
        </div>
      )}
      {has('interior') && <EnterButton id={id} />}
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Whole network                                                     */
/* ---------------------------------------------------------------- */
export function NetworkDetail() {
  const goToSite = useStore((s) => s.goToSite)
  const setHover = useStore((s) => s.setHover)
  const touch = useTouchScreen()
  const all = SITE_ORDER.map(siteStats)
  const sum = (f: (s: (typeof all)[number]) => number) => all.reduce((a, s) => a + f(s), 0)
  const stock = sum((s) => s.site.stock)
  const capacity = sum((s) => s.site.capacity)
  const bays = sum((s) => s.docks.length)
  const working = sum((s) => s.working)
  return (
    <>
      <div data-card-head className={HEAD}>
        <span className={`grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[11px] bg-[#303a55] text-[11px] font-bold tracking-[0.04em] text-white ${TUCKED_OFF}`}>ALL</span>
        <div className="min-w-0 flex-1 pt-[1px] leading-none">
          <div className={EYEBROW}>{t('Network · {n} sites', { n: all.length }, all.length)}</div>
          <div className={TITLE}>{t('Network overview')}</div>
          <div className={SUB}>
            {area.name ? t(touch ? '{region} · tap a site to open it' : '{region} · click a site to open it', { region: t(area.name) }) : t(touch ? 'Tap a site to open it' : 'Click a site to open it')}
          </div>
        </div>
      </div>
      <StatusLine status={siteStatus(computeAlerts())}>
        {`${trucksLine(sum((s) => s.docked), sum((s) => s.onTheWay))} · ${t('{n} forklifts working', { n: working }, working)}`}
      </StatusLine>
      <div className="grid grid-cols-2 gap-[7px]">
        <Tile label={t('Stock on hand')} bar={stock / capacity}>
          {fmtInt(stock)}
          <span className="text-[11px] font-medium whitespace-nowrap text-mute">{t('/ {n} pallets', { n: fmtInt(capacity) }, capacity)}</span>
        </Tile>
        <Tile label={t('Truck bays')} bar={sum((s) => s.docked) / bays} tone="green">
          {fmtInt(sum((s) => s.docked))}
          <span className="text-[11px] font-medium whitespace-nowrap text-mute">{t('/ {n} in use', { n: bays })}</span>
        </Tile>
      </div>
      <div className="mt-[11px] flex items-baseline justify-between pb-[3px] group-data-[short]/card:mt-[8px] group-data-[short]/card:leading-[15px]">
        <span className="text-[11.5px] font-bold text-ink">{t('Sites')}</span>
        <span className="text-[10px] text-mute phone:text-[11px]">{t('fill')}</span>
      </div>
      {all.map((s) => (
        <button
          key={s.site.id}
          // Rows one above the other cannot share a tap box: on a touch screen given the desktop layout each is 44 px.
          className="flex h-[38px] w-full items-center gap-[9px] rounded-[9px] border-b border-line px-[4px] text-left last:border-b-0 hover:bg-hover phone:h-[50px] touch:h-[44px]"
          onClick={() => goToSite(s.site.id)}
          onPointerEnter={() => setHover({ kind: 'site', id: s.site.id })}
          onPointerLeave={() => setHover(null)}
        >
          {/* The site's own colour, so its code is white or dark, whichever reads on it. */}
          <span className="grid h-[22px] min-w-[36px] shrink-0 place-items-center rounded-[7px] px-[3px] text-[9.5px] font-bold whitespace-nowrap phone:h-[24px] phone:min-w-[42px] phone:text-[10.5px]" style={{ background: s.site.accent, color: textOn(s.site.accent) }}>
            {s.site.id}
          </span>
          <span className="min-w-0 flex-1 leading-none">
            <span className="block truncate text-[11.5px] font-semibold text-ink phone:text-[12.5px]">{s.site.name}</span>
            <span className="tnum mt-[3px] block truncate text-[10px] text-mute phone:mt-[4px] phone:text-[11px]">{trucksLine(s.docked, s.onTheWay)}</span>
          </span>
          <Bar value={s.pct / 100} className="w-[54px]" />
          <span className="tnum min-w-[30px] shrink-0 text-right text-[11px] font-semibold whitespace-nowrap text-ink">{fmtPct(s.pct)}</span>
        </button>
      ))}
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Truck                                                             */
/* ---------------------------------------------------------------- */
export function TruckDetail({ truck: tr }: { truck: Truck }) {
  const carrier = CARRIERS[tr.carrier]
  const shipment = world.shipments[tr.shipmentId]
  const moving = tr.phase !== 'working'
  const total = truckRouteLength(tr)
  const left = truckDistanceLeft(tr)
  const lateness = latenessText(tr)
  const late = (truckLateness(tr) ?? 0) >= ALERT_RULES.lateMinutes
  return (
    <>
      <Header thumb={`truck:${tr.carrier}`} eyebrow={carrier.legal} title={tr.id} sub={`${tr.driver} · ${tr.plate}`} follow />
      <StatusLine status={truckStatus(tr)}>{truckSummary(tr)}</StatusLine>
      <Concerns of={{ kind: 'truck', id: tr.id }} />
      {moving ? (
        <Meter value={total ? 1 - left / total : 0} tone="blue">
          {tr.phase === 'departing' ? t('leaving') : distanceText(left)}
        </Meter>
      ) : (
        <Meter value={tr.total ? tr.done / tr.total : 1} tone="green">
          {palletsMoved(tr.flow, tr.done, tr.total)}
        </Meter>
      )}
      <Row label={t('Shipment')} link>
        #{tr.shipmentId}
      </Row>
      <Row label={t('Customer')}>{shipment?.customer ?? '—'}</Row>
      <Row label={t('Destination')}>{shipment?.destination ?? '—'}</Row>
      <Row label={t('ETA')}>{truckEta(tr)}</Row>
      {tr.planned != null && (
        <Row label={t('Planned arrival')}>
          {fmtTime(tr.planned)}
          {lateness && <span className={late ? 'text-warn-ink' : undefined}> · {lateness}</span>}
        </Row>
      )}
      {tr.delayReason && (
        <Row label={t('Delay reason')}>
          <span className="block max-w-[200px] truncate" title={reasonText(tr.delayReason)}>
            {reasonText(tr.delayReason)}
          </span>
        </Row>
      )}
      <Row label={t('Speed')}>{speedText(truckSpeedKmh(tr))}</Row>
      <Row label={t('Bay')}>
        <Link to={{ kind: 'dock', id: tr.dockId }}>{bayName(tr.dockId.split(':')[1])}</Link> · {tr.siteId}
      </Row>
      <Row label={t('Cargo')}>{truckCargo(tr)}</Row>
      {(tr.phase === 'enroute' || tr.phase === 'gate') && (
        <Actions>
          <Action primary={tr.held} onClick={() => toggleHold(tr.id)}>
            {tr.held ? t('Release from gate') : t('Hold at gate')}
          </Action>
        </Actions>
      )}
      {tr.phase === 'working' && tr.done > 0 && tr.done < tr.total && (
        <Actions hint={t('{n} pallets would stay behind', { n: tr.total - tr.done }, tr.total - tr.done)}>
          <Action onClick={() => departNow(tr.id)}>{t('Depart now')}</Action>
        </Actions>
      )}
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Forklift                                                          */
/* ---------------------------------------------------------------- */
export function ForkliftDetail({ forklift: f }: { forklift: Forklift }) {
  const charger = findCharger(f.chargerId)
  // On its charger, or on its way back to it.
  const homeward = f.state === 'charging' || f.state === 'toCharger'
  return (
    <>
      <Header thumb="forklift" eyebrow={t('Forklift · {site}', { site: f.siteId })} title={f.id} sub={`${f.operator} · ${f.model}`} follow />
      <StatusLine status={forkliftStatus(f, true)}>{forkliftActivity(f)}</StatusLine>
      <Concerns of={{ kind: 'forklift', id: f.id }} />
      <Meter value={f.battery / 100} tone="green">
        {t('Battery {n}%', { n: Math.round(f.battery) })}
      </Meter>
      <Row label={t('Carrying')}>{f.carrying ? t('1 pallet') : t('Empty')}</Row>
      <Row label={t('Moves today')}>{fmtInt(f.movesToday)}</Row>
      <Row label={t('Speed')}>{speedText(f.speed * 3.5)}</Row>
      <Row label={t('Charger')}>{charger ? <Link to={{ kind: 'charger', id: charger.id }}>{charger.label}</Link> : '—'}</Row>
      <Row label={t('Site')}>{SITES[f.siteId].name}</Row>
      {/* Full, on its charger or on its way back to it, a rest would end at once: nothing to offer. */}
      {(f.resting || !homeward || !isCharged(f)) && (
        <Actions hint={f.resting ? t('Returns to duty by itself at 100%') : t('No new jobs until fully charged')}>
          <Action primary={f.resting} onClick={() => toggleRest(f.id)}>
            {f.resting ? t('Put back on call') : homeward ? t('Charge to full') : t('Send to charger')}
          </Action>
        </Actions>
      )}
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Pallet                                                            */
/* ---------------------------------------------------------------- */
export function PalletDetail({ pallet: p }: { pallet: Pallet }) {
  const product = PRODUCTS[p.product]
  return (
    <>
      <Header thumb={`icon:${product.icon}`} eyebrow={t('Pallet · {category}', { category: productCategory(p.product) })} title={productName(p.product)} sub={`${p.id} · ${p.sku}`} />
      <StatusLine status={{ label: t(p.status), tone: 'green' }}>{`${p.siteId} · ${p.slot}`}</StatusLine>
      <Row label={t('Quantity')}>{t('{n} units', { n: p.quantity }, p.quantity)}</Row>
      <Row label={t('Gross weight')}>{weightText(p.weight)}</Row>
      <Row label={t('Location')}>
        {p.siteId} · {p.slot}
      </Row>
      <Row label={t('Lot')}>{p.lot}</Row>
      <Row label={t('Received')}>{p.received}</Row>
      <Row label={t('Site')}>{SITES[p.siteId].name}</Row>
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Dock bay                                                          */
/* ---------------------------------------------------------------- */
export function DockDetail({ dock: d }: { dock: Dock }) {
  const truck = dockTruck(d)
  return (
    <>
      <Header thumb="dock" eyebrow={t('Dock bay · {site}', { site: d.siteId })} title={bayName(d.label)} sub={t('Dock door with leveller')} />
      <StatusLine status={dockStatus(d)}>{dockSummary(d)}</StatusLine>
      <Concerns of={{ kind: 'dock', id: d.id }} />
      <Row label={t('Truck')}>
        {truck ? (
          <>
            <Link to={{ kind: 'truck', id: truck.id }}>{truck.id}</Link> · {CARRIERS[truck.carrier].name}
          </>
        ) : (
          '—'
        )}
      </Row>
      <Row label={t('Rear doors')}>{truck?.phase === 'working' ? t('Open') : '—'}</Row>
      <Row label={t('Trucks today')}>{fmtInt(d.trucksToday)}</Row>
      <Row label={t('Site')}>{SITES[d.siteId].name}</Row>
      <Actions hint={d.closed ? t('No new trucks will be booked here') : truck ? t('Takes effect once this truck leaves') : undefined}>
        <Action primary={d.closed} onClick={() => toggleBay(d.id)}>
          {d.closed ? t('Reopen bay') : t('Close bay')}
        </Action>
      </Actions>
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Charger                                                           */
/* ---------------------------------------------------------------- */
export function ChargerDetail({ charger: c }: { charger: Charger }) {
  const f = findForklift(c.forkliftId)
  const home = f?.state === 'charging'
  return (
    <>
      <Header thumb="charger" eyebrow={t('Charger · {site}', { site: c.siteId })} title={c.label} sub={t('48 V lithium-ion forklift charger')} />
      <StatusLine status={chargerStatus(c)}>
        {f ? (home ? `${f.id} · ${forkliftActivity(f)}` : t('{forklift} is out · {activity}', { forklift: f.id, activity: forkliftActivity(f) })) : t('Unassigned')}
      </StatusLine>
      <Row label={t('Forklift')}>
        {f ? (
          <>
            <Link to={{ kind: 'forklift', id: f.id }}>{f.id}</Link> · {t('battery {n}%', { n: Math.round(f.battery) })}
          </>
        ) : (
          '—'
        )}
      </Row>
      <Row label={t('Sessions today')}>{fmtInt(c.sessionsToday)}</Row>
      <Row label={t('Energy today')}>{energyText(c.energyToday)}</Row>
      <Row label={t('Charge rate')}>{home && f && !isCharged(f) ? t('5% a minute') : '—'}</Row>
      <Row label={t('Site')}>{SITES[c.siteId].name}</Row>
    </>
  )
}

/* ---------------------------------------------------------------- */
/*  Sea container                                                     */
/* ---------------------------------------------------------------- */
export function ContainerDetail({ container: c }: { container: Container }) {
  return (
    <>
      <Header thumb={`container:${c.color}`} eyebrow={t('Container · {site}', { site: c.siteId })} title={c.id} sub={`${c.line} · ${c.kind}`} />
      <StatusLine status={{ label: t(c.status), tone: c.status === 'Stored' ? 'grey' : c.status === 'Stripping' ? 'green' : 'amber' }}>
        {`${c.siteId} · ${c.slot}`}
      </StatusLine>
      <Row label={t('Contents')}>{c.contents}</Row>
      <Row label={t('Gross weight')}>{weightText(c.grossKg)}</Row>
      <Row label={t('Location')}>
        {c.siteId} · {c.slot}
      </Row>
      <Row label={t('Arrived')}>{c.arrived}</Row>
      <Row label={t('Site')}>{SITES[c.siteId].name}</Row>
    </>
  )
}

/** The card shown while nothing is picked: of a site, or of them all. */
export const PlaceDetail = ({ id }: { id: string | null }) => (id === null ? <NetworkDetail /> : <SiteDetail id={id} />)
