/** The built-in sites are `WH-01` to `WH-05`; a deployment may lay out its own (`data/sites.ts`). */
export type SiteId = string
/** The built-in carriers, or one a deployment has added to the catalogue. */
export type CarrierId = 'waretrack' | 'nordline' | 'cargoviva' | 'bluepeak' | (string & {})
export type ProductKey =
  | 'cardboard'
  | 'container'
  | 'helmet'
  | 'tape'
  | 'led'
  | 'chair'
  | 'gloves'
  | 'peas'
  | 'water'
  /** …or one a deployment has added to the catalogue. */
  | (string & {})
export type PalletLook = 'cardboard' | 'blue' | 'white'
export type IconKey = 'cardboard' | 'blue' | 'white' | 'helmet' | 'tape'

/** Ground-plane coordinate: [x, z] in metres. */
export type Vec2 = [number, number]

export interface Product {
  key: ProductKey
  name: string
  sku: string
  category: string
  look: PalletLook
  icon: IconKey
  unitKg: number
}

export interface InventoryItem {
  product: ProductKey
  units: number
  status: 'In Stock' | 'Low Stock'
}

export interface Carrier {
  id: CarrierId
  name: string
  legal: string
  tagline: string
  color: string
  cab: string
}

export type BuildingStyle = 'depot' | 'dc' | 'cold' | 'sawtooth' | 'highbay'

export interface Warehouse {
  id: SiteId
  name: string
  kind: string
  address: string
  style: BuildingStyle
  accent: string
  /** World position of the site's local origin (block centre). */
  origin: Vec2
  /** Camera focus (local) and zoom (px per metre at 1440 wide). */
  focus: Vec2
  zoom: number
  /** Home view rotation relative to the default azimuth; some yards read best from the other side. */
  turn?: number
  capacity: number
  stock: number
  outboundToday: number
  putAwaysToday: number
  onTime: number
  inventory: InventoryItem[]
  /** Label anchor (local) for the world-space site pill. */
  labelAt: [number, number, number]
  /** Selection bounds of the building (local): centre + size. */
  bounds: { c: [number, number, number]; s: [number, number, number] }
}

export interface Dock {
  id: string
  siteId: SiteId
  label: string
  /** World position of a docked truck's centre. */
  x: number
  z: number
  /** Direction the parked truck's nose points: 0 = +z (front bays), π/2 = +x (side bays). */
  heading: number
  /** World position of the dock door a forklift serves. */
  doorX: number
  doorZ: number
  truckId: string | null
  trucksToday: number
  /** Closed to new arrivals by the operator. */
  closed: boolean
}

export interface Charger {
  id: string
  siteId: SiteId
  label: string
  x: number
  z: number
  forkliftId: string
  sessionsToday: number
  energyToday: number
}

export type TruckPhase = 'scheduled' | 'enroute' | 'gate' | 'docking' | 'working' | 'departing'

export interface PathLeg {
  pts: Float32Array
  cum: Float32Array
  length: number
  reverse: boolean
  speed: number
}

/** A reported place, in the world's metres; `heading` in radians as a vehicle's, or null where it is not reported. */
export interface Fix {
  x: number
  z: number
  heading: number | null
}

export interface Truck {
  id: string
  carrier: CarrierId
  driver: string
  plate: string
  siteId: SiteId
  dockId: string
  /** inbound trucks unload at the site, outbound trucks load. */
  flow: 'inbound' | 'outbound'
  phase: TruckPhase
  done: number
  total: number
  capacity: number
  shipmentId: string
  x: number
  z: number
  heading: number
  speed: number
  legs: PathLeg[]
  leg: number
  s: number
  /** Seconds (real) until the next phase change, where a phase is timed. */
  timer: number
  slot: number
  /** True when the next arrival should roll a new identity. */
  fresh: boolean
  /** Operator hold: wait at the gate until released. */
  held: boolean
  /** What the backend last reported, when the world is driven remotely; the animation catches up to it. */
  status: import('./protocol/contract').TruckStatus | null
  /** Pallets the forklift has visibly handled; trails `done` when `done` comes from a backend. */
  moved: number
  /** When a backend says it will be at the gate, or done on its bay, on the world's clock. */
  due: number | null
  /** When it is due at the gate by the plan, when it got there, and why it is late; null for what has not been said. */
  planned: number | null
  arrived: number | null
  delayReason: string | null
  /** Where a backend that knows says it is, in the world; it is then drawn there instead of along its route. */
  fix: Fix | null
}

export type ForkliftState = 'charging' | 'toWork' | 'toPick' | 'pick' | 'toDrop' | 'drop' | 'back' | 'toCharger'

export interface Forklift {
  id: string
  siteId: SiteId
  operator: string
  model: string
  chargerId: string
  battery: number
  movesToday: number
  state: ForkliftState
  truckId: string | null
  carrying: PalletLook | null
  x: number
  z: number
  heading: number
  speed: number
  lift: number
  timer: number
  homeX: number
  homeZ: number
  /** Stood down by the operator: stays on its charger until full or recalled. */
  resting: boolean
  /** Truck the backend has assigned it to, when the world is driven remotely. */
  task: string | null
  /** As a truck's. */
  fix: Fix | null
}

export interface Pallet {
  id: string
  siteId: SiteId
  product: ProductKey
  sku: string
  status: 'Staged' | 'Stored' | 'Ready'
  slot: string
  quantity: number
  weight: number
  lot: string
  received: string
  x: number
  z: number
  rot: number
  pin: boolean
}

export interface Shipment {
  id: string
  truckId: string
  customer: string
  destination: string
  /** Minutes since midnight. */
  confirmedAt: number
  pickedAt: number
  loadedAt: number
  transitAt: number
}

export interface Container {
  id: string
  siteId: SiteId
  line: string
  kind: string
  status: 'Stored' | 'Awaiting pickup' | 'Stripping'
  contents: string
  grossKg: number
  arrived: string
  slot: string
  color: string
  x: number
  y: number
  z: number
  rot: number
  lettering: boolean
}

/** One line in the live activity feed: a code and its parameters, worded by the UI. */
export type OpsEvent = import('./protocol/contract').EventState

export type EntityKind = 'site' | 'dock' | 'charger' | 'truck' | 'forklift' | 'pallet' | 'container'
export interface EntityRef {
  kind: EntityKind
  id: string
}
