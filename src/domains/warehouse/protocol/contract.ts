import type { Feed as TwinFeed } from '../../../twin/follow'
import type { CarrierId, EntityRef, ProductKey, SiteId } from '../types'

/**
 * The contract between the 3D view and a logistics backend.
 *
 * The backend owns *business state*: which truck is at which dock, how many
 * pallets are done, whether a bay is closed, what a forklift is assigned to.
 * It does not need to know where anything is in the yard — the client animates
 * vehicles along its own routes so that the picture matches the reported state.
 * One that does know (telematics, RTLS) may say so: a vehicle reported with a
 * `position` is drawn there, and moves as its reports do.
 *
 * Transport (reference implementation in `server/mockApi.ts`):
 *
 *   GET  /api/v1/snapshot   → Snapshot           full state, sent on connect and after a reconnect
 *   GET  /api/v1/stream     → SSE of Message      one JSON message per `data:` line
 *   POST /api/v1/commands   ← Command            operator actions → CommandResult (200 accepted,
 *                                                400/403/404/409/413/415 rejected); the change arrives on the stream
 *
 * Every message is a whole entity ("here is truck X as it stands now"), never
 * a field-level diff, so messages are idempotent and may be replayed or
 * coalesced. Ids are stable strings chosen by the backend; dock, forklift,
 * charger and site ids must match the site layout the client is configured with.
 *
 * Times are minutes since local midnight at the site (09:40 → 580).
 */
export const API_VERSION = 'v1'

/** Lifecycle of one truck visit to a dock. `departed` is terminal. */
export type TruckStatus = 'enroute' | 'gate' | 'docking' | 'docked' | 'departed'

export interface ShipmentState {
  id: string
  customer: string
  destination: string
  confirmedAt: number
  pickedAt: number
  loadedAt: number
  transitAt: number
}

/**
 * Where a vehicle is, in metres in its site's own frame: the origin in the
 * middle of the site's block, x to the right along the dock wall, z out of the
 * doors into the yard. As every message is the whole entity, one without a
 * position says that it is not known, and the client goes back to its routes.
 */
export interface Position {
  x: number
  z: number
  /** Where its front points, in degrees: 0 out of the doors (+z), 90 to the right (+x). Taken from its movement if left out. */
  heading?: number
}

export type DelayReason = 'traffic' | 'weather' | 'breakdown' | 'customs' | 'loading' | 'earlier_stop'

export interface TruckState {
  id: string
  siteId: SiteId
  /** The bay this visit is booked on. One live visit per dock at a time. */
  dockId: string
  carrier: CarrierId
  driver: string
  plate: string
  /** inbound trucks are unloaded at the site, outbound trucks are loaded. */
  flow: 'inbound' | 'outbound'
  status: TruckStatus
  /** Held at the gate by an operator: do not proceed to the bay. */
  held: boolean
  palletsDone: number
  palletsTotal: number
  /** Pallet positions in the trailer. */
  capacity: number
  /** Minutes until arrival at the gate, while `enroute`; until the work on it is done, while `docked`. */
  etaMinutes?: number
  /** When it is due at the gate by the plan: the slot it was booked for. With it, the view says how late or early the truck is. */
  plannedAt?: number
  /** When it got to the gate. Without it nobody can say how late it was once it is there. */
  arrivedAt?: number
  /** Why it is not on time: one of the codes the view has words for, or words of the backend's own, shown as they are. */
  delayReason?: DelayReason | (string & {})
  position?: Position
  shipment: ShipmentState
}

export interface DockState {
  id: string
  /** Closed to new bookings by an operator. */
  closed: boolean
  trucksToday: number
}

export interface ForkliftState {
  id: string
  /** 0–100. */
  battery: number
  movesToday: number
  status: 'charging' | 'working' | 'resting'
  /** The truck it is serving while `working`. */
  truckId: string | null
  operator?: string
  /** Optional: the site it works at. With it, a summary of one site can list that site's idle forklifts too. */
  siteId?: string
  position?: Position
}

export interface ChargerState {
  id: string
  sessionsToday: number
  energyToday: number
}

export interface SiteState {
  id: SiteId
  stock: number
  capacity: number
  outboundToday: number
  putAwaysToday: number
  /** On-time delivery over the last 30 days, percent. */
  onTime: number
  inventory: { product: ProductKey; units: number; status: 'In Stock' | 'Low Stock' }[]
}

/**
 * Activity-feed entry. The backend sends a code and its parameters, not
 * prose, so the client can word it in the operator's language.
 */
export type EventCode =
  | 'truck.inbound'
  | 'truck.gate'
  | 'truck.docked'
  | 'truck.left'
  | 'truck.held'
  | 'truck.released'
  | 'truck.early'
  | 'stock.low'
  | 'dock.closed'
  | 'dock.reopened'
  | 'forklift.rest'
  | 'forklift.recall'

export interface EventState {
  /** Monotonically increasing; the client de-duplicates on it. */
  id: number
  at: number
  code: EventCode
  params: Record<string, string | number>
  tone: 'green' | 'blue' | 'amber'
  /** What the entry is about; clicking it selects this. */
  ref: EntityRef
}

export interface Snapshot {
  version: typeof API_VERSION
  /** Sequence number of the last stream message already reflected in this snapshot. */
  seq: number
  clock: number
  sites: SiteState[]
  docks: DockState[]
  chargers: ChargerState[]
  forklifts: ForkliftState[]
  /** Every visit that has not departed. */
  trucks: TruckState[]
  /** Most recent first. */
  events: EventState[]
}

export type Message =
  | { type: 'clock'; clock: number }
  | { type: 'truck'; truck: TruckState }
  | { type: 'dock'; dock: DockState }
  | { type: 'forklift'; forklift: ForkliftState }
  | { type: 'charger'; charger: ChargerState }
  | { type: 'site'; site: SiteState }
  | { type: 'event'; event: EventState }

/**
 * A message as it travels on the stream. `seq` increases by one per message;
 * after loading a snapshot the client ignores anything with `seq <= snapshot.seq`.
 */
export type Sequenced = Message & { seq: number }

/** Operator actions. Each is a statement of intent; the backend decides and publishes the outcome. */
export type Command =
  | { type: 'dock.setClosed'; dockId: string; closed: boolean }
  | { type: 'truck.setHeld'; truckId: string; held: boolean }
  | { type: 'truck.departNow'; truckId: string }
  | { type: 'forklift.setResting'; forkliftId: string; resting: boolean }

/**
 * Why a command was not carried out.
 *
 *   not_found      the dock, truck or forklift does not exist (any more)
 *   invalid_state  it exists, but the action does not apply right now
 *                  (holding a truck that is already on its bay, say)
 *   invalid        the request itself is malformed
 *   forbidden      whoever asked is not allowed to do this (a backend's own
 *                  access rules, or a view that was set up read-only)
 *   network        never reached the backend — produced by the client, not sent by a server
 */
export type RejectReason = 'not_found' | 'invalid_state' | 'invalid' | 'forbidden' | 'network'

/**
 * The answer to a command. `ok` means "accepted", not "done": the change
 * itself still arrives on the stream. Asking for a state that already holds
 * (closing a closed bay) is accepted, so a retried command is harmless.
 */
export type CommandResult = { ok: true } | { ok: false; reason: RejectReason }

/** A connection to a backend, whatever the transport. */
export type Feed = TwinFeed<Snapshot, Message, Command>
