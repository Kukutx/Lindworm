import { config, siteLabels } from '../../app/config'
import { ClockGlyph, CubeGlyph, TruckGlyph } from '../../components/ui/icons'
import type { Domain, Kpi, PlaceCard, Ref } from '../../domain'
import { t } from '../../i18n'
import { CARRIERS } from './data/catalog'
import { ALL_SITES, SITES, SITE_ORDER, enableSites, hasSite } from './data/sites'
import { applyCatalog, warehouseExtensionApi } from './extend'
import { KINDS } from './kinds'
import { ChargerDetail, ContainerDetail, DockDetail, ForkliftDetail, PalletDetail, PlaceDetail, TruckDetail } from './panels/details'
import { map } from './panels/map'
import { OpsKey, OpsList } from './panels/OpsList'
import { opsTabs } from './panels/opsTabs'
import { ShipmentTracker, TrackerSection } from './panels/ShipmentTracker'
import type { Command } from './protocol/contract'
import { OPERATION_TOOLS, toCommand } from './protocol/tools'
import { OVERVIEW, framing, hallOf } from './scene/framing'
import { InteriorScene } from './scene/interior/InteriorScene'
import { pickedSize, shownInHall } from './scene/interior/picked'
import { YardOverlays } from './scene/Overlays'
import { PIN_TOP } from './scene/Pallet'
import { portrait } from './scene/portraits'
import { Yard } from './scene/Yard'
import { computeAlerts, resetAlerts } from './sim/alerts'
import { httpFeed } from '../../twin/httpFeed'
import { recordHistory, resetHistory, seedHistory } from './sim/history'
import { capture, restore } from './sim/recording'
import { searchWorld } from './sim/search'
import { createLiveSource, setWorldSource, worldSource } from './sim/source'
import { changeOf, recordTrend, resetTrend, totalOf } from './sim/trend'
import { alertText, dockedCount, eventText, fmtChange, fmtInt, fmtPct, isMoving, labelOf, poseOf, siteLine, siteOf, siteStats, trucksLine } from './sim/view'
import { findCharger, findContainer, findDock, findForklift, findPallet, findTruck, resetWorld, world } from './sim/world'
import { summary } from './summary'
import type { EntityKind, EntityRef } from './types'

/**
 * The warehouse: a yard of trucks, bays, forklifts and stock across a few sites, drawn as a city block each. It is a
 * domain written in code, with a scene, an interior and cards of its own; the shell knows it only as this object.
 */
const isOurs = (ref: Ref): ref is EntityRef => Object.hasOwn(KINDS, ref.kind)

function card(id: string): PlaceCard {
  const stats = siteStats(id)
  return {
    pct: stats.pct,
    lines: [t('{pct}% full', { pct: stats.pct }), dockedCount(stats.docked)],
    extra: stats.onTheWay > 0 ? t('{n} inbound', { n: stats.onTheWay }) : null,
    extraRoom: t('{n} inbound', { n: 1 }),
    summary: siteLine(stats.pct, stats.docked),
    detail: trucksLine(stats.docked, stats.onTheWay),
    figure: fmtPct(stats.pct),
  }
}

/**
 * Headline numbers for a site, or the whole network. The change beside each is what this view has watched happen over
 * the last hour of the clock, not a figure from anywhere else. Stock and trucks go up and down in a normal day, so
 * theirs is left neutral.
 */
function kpis(ids: readonly string[]): Kpi[] {
  const scope = ids.length > 1 ? t('{n} sites', { n: ids.length }, ids.length) : ids[0]
  const now = totalOf(ids)!
  const change = changeOf(ids)
  const onTheWay = ids.reduce((a, id) => a + siteStats(id).onTheWay, 0)
  return [
    {
      key: 'stock',
      icon: <CubeGlyph />,
      label: t('Stock on hand'),
      short: t('Stock'),
      shortBeside: true,
      value: fmtInt(now.stock),
      change: change && { by: change.stock, text: fmtChange(change.stock), since: change.since },
      sub: t('pallets · {scope}', { scope }, now.stock),
    },
    {
      key: 'trucks',
      icon: <TruckGlyph />,
      label: t('Docked trucks'),
      short: t('Docked'),
      shortBeside: true,
      value: fmtInt(now.onSite),
      change: change && { by: change.onSite, text: fmtChange(change.onSite), since: change.since },
      sub: t('{n} inbound · {scope}', { n: onTheWay, scope }),
    },
    {
      key: 'onTime',
      icon: <ClockGlyph />,
      label: t('On-time delivery'),
      short: t('On time'),
      value: fmtPct(now.onTime, 1),
      change: change && { by: change.onTime, text: fmtChange(change.onTime, 1, true), since: change.since, judged: true },
      sub: t('last 30 days · {scope}', { scope }),
    },
  ]
}

function detail(ref: Ref) {
  switch (ref.kind as EntityKind) {
    case 'truck': {
      const truck = findTruck(ref.id)
      return truck ? <TruckDetail truck={truck} /> : null
    }
    case 'forklift': {
      const forklift = findForklift(ref.id)
      return forklift ? <ForkliftDetail forklift={forklift} /> : null
    }
    case 'pallet': {
      const pallet = findPallet(ref.id)
      return pallet ? <PalletDetail pallet={pallet} /> : null
    }
    case 'dock': {
      const dock = findDock(ref.id)
      return dock ? <DockDetail dock={dock} /> : null
    }
    case 'charger': {
      const charger = findCharger(ref.id)
      return charger ? <ChargerDetail charger={charger} /> : null
    }
    case 'container': {
      const container = findContainer(ref.id)
      return container ? <ContainerDetail container={container} /> : null
    }
    default:
      return null
  }
}

function exists(ref: Ref) {
  switch (ref.kind as EntityKind) {
    case 'site':
      return hasSite(ref.id)
    case 'truck':
      return !!findTruck(ref.id)
    case 'forklift':
      return !!findForklift(ref.id)
    case 'pallet':
      return !!findPallet(ref.id)
    case 'dock':
      return !!findDock(ref.id)
    case 'charger':
      return !!findCharger(ref.id)
    case 'container':
      return !!findContainer(ref.id)
    default:
      return false
  }
}

export const warehouse: Domain = {
  id: 'warehouse',
  title: () => 'Warehouse Operations',

  setUp(settings) {
    // What the deployment adds — carriers, products, thresholds — before anything uses them.
    applyCatalog(settings)
    // Which sites this deployment has. The world was seeded for all of them, so it is built again for these.
    const enabled = ALL_SITES.filter((id) => settings.sites[id]?.enabled !== false)
    if (enabled.length && enabled.length < ALL_SITES.length) {
      enableSites(enabled)
      resetWorld()
      resetHistory()
      resetTrend()
      resetAlerts()
    }
    // Site names are the customer's, not ours.
    for (const [id, labels] of siteLabels(settings.sites, ALL_SITES)) for (const target of [SITES[id], world.sites[id]]) if (target) Object.assign(target, labels)
  },
  extensionApi: { ...warehouseExtensionApi },

  runtime: {
    live: () => worldSource().live,
    link: () => world.link,
    clock: () => world.clock,
    start() {
      if (config.live) setWorldSource(createLiveSource(httpFeed(config.apiBase)))
      worldSource().start()
      // The demo opens mid-morning, so give its bays a morning to look back on.
      if (!worldSource().live) seedHistory()
    },
    step: (dt) => worldSource().step(dt),
    observe() {
      recordHistory()
      recordTrend()
    },
    resync: () => worldSource().resync?.(),
    command: (command) => worldSource().command(command as Command),
  },
  recording: { capture, restore },

  places: SITE_ORDER,
  place: (id) => SITES[id],
  card,
  networkLine: () => t('{n} sites · {d} docked', { n: SITE_ORDER.length, d: totalOf(SITE_ORDER)!.onSite }, SITE_ORDER.length),
  network: OVERVIEW,
  framing,

  kinds: KINDS,
  exists,
  poseOf: (ref, out) => isOurs(ref) && poseOf(ref, out),
  siteOf: (ref) => (isOurs(ref) ? siteOf(ref) : undefined),
  labelOf: (ref) => (isOurs(ref) ? labelOf(ref) : null),
  // A flagged pallet's pin stands over it: its name goes above the pin, not over it (the pill sits 0.45 m above the pallet).
  liftOf: (ref) => (ref.kind === 'pallet' && findPallet(ref.id)?.pin ? PIN_TOP - 0.4 : 0),
  // A forklift is picked where it works; only a truck on its way is followed from the pick on.
  isMoving: (ref) => ref.kind === 'truck' && isMoving(ref as EntityRef),
  search: (query, limit, kind) => searchWorld(query, limit, kind as EntityKind | undefined),
  searchHint: () => ({ short: t('Search sites, trucks…'), long: t('Search sites, trucks, forklifts, pallets and shipments') }),
  onGone: (listener) => (world.onTruckGone = (id) => listener({ kind: 'truck', id })),

  kpis,
  tabs: opsTabs,
  List: OpsList,
  ListKey: OpsKey,
  detail,
  PlaceDetail,
  Tracker: ShipmentTracker,
  TrackerSection,
  alerts: () => computeAlerts().map((a) => ({ ...a, text: alertText(a) })),
  events: () => world.events.map((e) => ({ id: e.id, at: e.at, tone: e.tone, ref: e.ref, text: eventText(e) })),
  map,

  Scene: Yard,
  Overlays: YardOverlays,
  interior: { has: hasSite, hall: hallOf, shows: (ref) => isOurs(ref) && shownInHall(ref), size: (kind) => pickedSize(kind as EntityKind), Scene: InteriorScene },
  portrait,
  palette: () => Object.values(CARRIERS).map((c) => c.color),

  summary,
  tools: OPERATION_TOOLS,
  toCommand,
  describe: () => ({
    state:
      'Read the current state of the logistics yard: the clock, each site (fill, bays in use, trucks docked and inbound, alerts), every truck (site, dock, status, pallets done, minutes left), dock, forklift and open alert, and what the 3D view is showing. Call this before answering questions about the yard or acting on it.',
    find: 'Find things in the yard by any text that identifies them: an id, a site name, a carrier, a driver, a shipment number, a product. Returns references that `select` accepts.',
    interior: 'Step inside a site building in the 3D view, to see its racking, dock doors and forklifts at true scale.',
  }),
}
