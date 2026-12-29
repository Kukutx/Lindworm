import {
  API_VERSION,
  type ChargerState,
  type Command,
  type CommandResult,
  type DockState,
  type ForkliftState,
  type Message,
  type Sequenced,
  type SiteState,
  type Snapshot,
  type TruckState,
  type TruckStatus,
} from '../protocol/contract'
import { applyCommand } from '../sim/commands'
import { primeWorld, stepWorld } from '../sim/simulation'
import { SECONDS_PER_SIM_MINUTE, world } from '../sim/world'
import type { Charger, Dock, Forklift, Truck, Warehouse } from '../types'

/**
 * A stand-in logistics backend.
 *
 * It runs the demo simulation as its "operations" and publishes only what a
 * real system would know — the business state in `protocol/contract.ts`, with
 * no yard coordinates. The reference API in `server/mockApi.ts` serves it over
 * HTTP; nothing in here touches the network or the DOM, so it also runs in a
 * test or a worker.
 */

const STATUS: Record<Truck['phase'], TruckStatus | null> = {
  scheduled: null,
  enroute: 'enroute',
  gate: 'gate',
  docking: 'docking',
  working: 'docked',
  departing: 'departed',
}

function truckState(t: Truck): TruckState | null {
  const status = STATUS[t.phase]
  if (!status) return null
  const shipment = world.shipments[t.shipmentId]
  const state: TruckState = {
    id: t.id,
    siteId: t.siteId,
    dockId: t.dockId,
    carrier: t.carrier,
    driver: t.driver,
    plate: t.plate,
    flow: t.flow,
    status,
    held: t.held,
    palletsDone: t.done,
    palletsTotal: t.total,
    capacity: t.capacity,
    shipment: {
      id: t.shipmentId,
      customer: shipment?.customer ?? '',
      destination: shipment?.destination ?? '',
      confirmedAt: Math.round(shipment?.confirmedAt ?? 0),
      pickedAt: Math.round(shipment?.pickedAt ?? 0),
      loadedAt: Math.round(shipment?.loadedAt ?? 0),
      transitAt: Math.round(shipment?.transitAt ?? 0),
    },
  }
  if (t.planned !== null) state.plannedAt = t.planned
  if (t.arrived !== null) state.arrivedAt = Math.round(t.arrived)
  if (t.delayReason) state.delayReason = t.delayReason
  if (status === 'enroute') {
    const leg = t.legs[0]
    state.etaMinutes = leg ? Math.max(1, Math.ceil((leg.length - t.s) / leg.speed / SECONDS_PER_SIM_MINUTE)) : 1
  }
  return state
}

const dockState = (d: Dock): DockState => ({ id: d.id, closed: d.closed, trucksToday: d.trucksToday })

const forkliftState = (f: Forklift): ForkliftState => ({
  id: f.id,
  battery: Math.round(f.battery),
  movesToday: f.movesToday,
  status: f.resting ? 'resting' : f.truckId ? 'working' : 'charging',
  truckId: f.truckId,
  operator: f.operator,
  siteId: f.siteId,
})

const chargerState = (c: Charger): ChargerState => ({ id: c.id, sessionsToday: c.sessionsToday, energyToday: Math.round(c.energyToday * 10) / 10 })

const siteState = (s: Warehouse): SiteState => ({
  id: s.id,
  stock: s.stock,
  capacity: s.capacity,
  outboundToday: s.outboundToday,
  putAwaysToday: s.putAwaysToday,
  onTime: s.onTime,
  inventory: s.inventory,
})

export interface MockBackend {
  /** Advance operations by `dt` seconds. */
  step(dt: number): void
  snapshot(): Snapshot
  /** Everything that changed since the last call, as contract messages. */
  poll(): Sequenced[]
  command(c: Command): CommandResult
}

export function createMockBackend(): MockBackend {
  primeWorld()
  /** Last JSON published per entity, so only real changes go out. */
  const sent = new Map<string, string>()
  let lastEvent = world.events[0]?.id ?? 0
  let lastMinute = -1
  let seq = 0

  const collect = (out: Message[], key: string, message: Message) => {
    const json = JSON.stringify(message)
    if (sent.get(key) === json) return
    sent.set(key, json)
    out.push(message)
  }

  const everything = (out: Message[]) => {
    for (const s of Object.values(world.sites)) collect(out, `site:${s.id}`, { type: 'site', site: siteState(s) })
    for (const d of world.docks) collect(out, `dock:${d.id}`, { type: 'dock', dock: dockState(d) })
    for (const c of world.chargers) collect(out, `charger:${c.id}`, { type: 'charger', charger: chargerState(c) })
    for (const f of world.forklifts) collect(out, `forklift:${f.id}`, { type: 'forklift', forklift: forkliftState(f) })
    for (const t of world.trucks) {
      const truck = truckState(t)
      if (truck) collect(out, `truck:${t.id}`, { type: 'truck', truck })
    }
  }
  // establish the baseline, so the first poll only reports what happened after start-up
  everything([])

  return {
    step: stepWorld,

    snapshot: () => ({
      version: API_VERSION,
      seq,
      clock: world.clock,
      sites: Object.values(world.sites).map(siteState),
      docks: world.docks.map(dockState),
      chargers: world.chargers.map(chargerState),
      forklifts: world.forklifts.map(forkliftState),
      trucks: world.trucks.map(truckState).filter((t): t is TruckState => !!t && t.status !== 'departed'),
      events: world.events.slice(),
    }),

    poll() {
      const out: Message[] = []
      const minute = Math.floor(world.clock)
      if (minute !== lastMinute) {
        lastMinute = minute
        out.push({ type: 'clock', clock: world.clock })
      }
      everything(out)
      const fresh = world.events.filter((e) => e.id > lastEvent).reverse()
      for (const event of fresh) out.push({ type: 'event', event })
      if (fresh.length) lastEvent = fresh[fresh.length - 1].id
      return out.map((m) => ({ ...m, seq: ++seq }))
    },

    command: applyCommand,
  }
}
