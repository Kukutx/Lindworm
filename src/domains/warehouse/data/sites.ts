import type { ProductKey, SiteId, Vec2, Warehouse } from '../types'

/* ------------------------------------------------------------------ */
/*  City grid                                                          */
/* ------------------------------------------------------------------ */
export const PITCH_X = 92
export const PITCH_Z = 84
export const ROAD_W = 12
export const BLOCK_HX = (PITCH_X - ROAD_W) / 2 // 40
export const BLOCK_HZ = (PITCH_Z - ROAD_W) / 2 // 36
/** Block columns / rows that make up the city (site blocks + filler). */
export const COLS = [-2, -1, 0, 1, 2]
export const ROWS = [-1, 0, 1, 2, 3]
export const blockCentre = (col: number, row: number): Vec2 => [col * PITCH_X, row * PITCH_Z]

/* ------------------------------------------------------------------ */
/*  Site layouts (all coordinates local to the block centre)           */
/* ------------------------------------------------------------------ */
export interface SlotDef {
  p: Vec2
  product: ProductKey
  pin?: boolean
  rot?: number
}

export interface SiteLayout {
  /** z of the building's front wall. The yard lies in +z. */
  zf: number
  /** x of every dock door on the front wall, numbered D1.. in order. */
  doors: number[]
  /** A bay faces the yard in front of its door; with `sideZ` it sits on the right-hand wall instead. */
  bays: { label: string; x: number; sideZ?: number }[]
  /** z of every dock door on the right-hand wall (cross-docks only). */
  sideDoors?: number[]
  /** Raised loading dock along the front wall: x extent, depth out from the wall, height. */
  platform?: { x0: number; x1: number; depth: number; h: number }
  /** z of a docked truck's centre and of the drive lane. */
  zBay: number
  zLane: number
  /** Trucks arrive from the front road, or (Riverside) the road on the right. */
  entry: 'front' | 'right'
  gateX: number
  exitX: number
  chargers: Vec2[]
  slots: SlotDef[]
  /** Building extents on x, and depth behind the front wall. */
  x0: number
  x1: number
  depth: number
}

export const LAYOUTS: Record<SiteId, SiteLayout> = {
  'WH-01': {
    zf: -4,
    doors: [24.6, 20.2],
    bays: [
      { label: 'Bay 1', x: 24.6 },
      { label: 'Bay 2', x: 20.2 },
    ],
    zBay: 8,
    zLane: 19.5,
    entry: 'right',
    gateX: 43,
    exitX: -33,
    chargers: [
      [2.6, -4.2],
      [4.5, -4.2],
    ],
    x0: 6.5,
    x1: 28.5,
    depth: 11,
    slots: [
      { p: [12.6, 3.2], product: 'helmet', rot: 0.06 },
      { p: [10.1, 4.6], product: 'cardboard', rot: -0.05 },
      { p: [14.6, 6.1], product: 'tape', rot: 0.03 },
      { p: [12.0, 6.3], product: 'cardboard', rot: -0.08 },
      { p: [9.3, 6.4], product: 'led', rot: 0.04 },
      { p: [6.8, 6.0], product: 'cardboard' },
      { p: [11.1, 9.4], product: 'tape', rot: 0.1 },
      { p: [8.4, 9.5], product: 'cardboard', rot: -0.04 },
      { p: [5.6, 9.3], product: 'chair', rot: 0.07 },
      { p: [30.6, 0.2], product: 'cardboard', pin: true, rot: 0.05 },
      { p: [31.0, -7.4], product: 'tape', pin: true, rot: -0.03 },
      { p: [32.5, -8.6], product: 'cardboard', rot: 0.12 },
      { p: [30.6, -16.4], product: 'helmet', pin: true },
      { p: [26.2, -17.0], product: 'water', rot: 0.05 },
      { p: [14.4, -19.2], product: 'container', rot: 0.02 },
      { p: [16.2, -19.0], product: 'container', rot: -0.04 },
      { p: [12.2, -18.6], product: 'gloves', rot: 0.06 },
      { p: [24.6, -22.2], product: 'container', rot: 0.03 },
      { p: [26.5, -22.0], product: 'container', rot: -0.02 },
      { p: [28.3, -21.6], product: 'gloves', rot: 0.05 },
    ],
  },
  'WH-02': {
    zf: 6,
    doors: [-17, -10.6, -4.2, 2.2, 8.6, 15],
    bays: [
      { label: 'Bay 1', x: -10.6 },
      { label: 'Bay 2', x: -4.2 },
      { label: 'Bay 3', x: 2.2 },
      { label: 'Bay 4', x: 8.6 },
    ],
    // trucks stand well clear of the doors here, as on a real cross-yard
    zBay: 21,
    zLane: 29,
    entry: 'front',
    gateX: 28,
    exitX: -36,
    chargers: [
      [24.6, 4.6],
      [26.4, 4.6],
      [28.2, 4.6],
      [30.0, 4.6],
    ],
    x0: -22,
    x1: 20,
    depth: 22,
    slots: [
      { p: [14.2, 11.2], product: 'cardboard', rot: 0.05 },
      { p: [16.6, 11.0], product: 'led', rot: -0.04 },
      { p: [14.4, 14.0], product: 'gloves' },
      { p: [16.8, 14.1], product: 'gloves', rot: 0.07 },
      { p: [15.4, 17.0], product: 'chair', pin: true },
      { p: [-17.6, 11.3], product: 'led', rot: 0.03 },
      { p: [-15.2, 11.1], product: 'cardboard', rot: -0.06 },
      { p: [-17.4, 14.2], product: 'chair', pin: true },
      { p: [-15.0, 14.0], product: 'cardboard', rot: 0.08 },
      { p: [-16.2, 17.0], product: 'gloves' },
      { p: [20.6, 14.2], product: 'gloves', rot: 0.04 },
      { p: [20.8, 17.2], product: 'led', rot: -0.05 },
    ],
  },
  'WH-03': {
    zf: 6,
    doors: [-10, -2, 6],
    bays: [
      { label: 'Bay 1', x: -10 },
      { label: 'Bay 2', x: -2 },
      { label: 'Bay 3', x: 6 },
    ],
    zBay: 18,
    zLane: 29,
    entry: 'front',
    gateX: 28,
    exitX: -34,
    chargers: [
      [-18.6, 6.5],
      [-16.8, 6.5],
      [-15.0, 6.5],
    ],
    platform: { x0: -20.4, x1: 10.8, depth: 7.6, h: 0.6 },
    x0: -20,
    x1: 16,
    depth: 26,
    slots: [
      { p: [12.6, 11.4], product: 'water', rot: 0.04 },
      { p: [15.0, 11.2], product: 'peas', pin: true },
      { p: [12.8, 14.3], product: 'gloves', rot: -0.05 },
      { p: [15.2, 14.4], product: 'water' },
      { p: [20.4, 9.2], product: 'container', pin: true, rot: 0.06 },
      { p: [22.8, 9.4], product: 'peas', rot: -0.03 },
      { p: [20.6, 12.2], product: 'water', rot: 0.02 },
      { p: [-17.4, 16.6], product: 'peas', rot: 0.05 },
      { p: [-15.0, 16.4], product: 'water', rot: -0.04 },
      { p: [-16.2, 19.4], product: 'container' },
    ],
  },
  'WH-04': {
    zf: 6,
    doors: [-23.8, -18.2, -12.6, -7, -1.4, 4.2],
    sideDoors: [1, -4.6, -10.2],
    bays: [
      { label: 'In 1', x: -23.8 },
      { label: 'In 2', x: -18.2 },
      { label: 'In 3', x: -12.6 },
      { label: 'Out 1', x: 20, sideZ: 1 },
      { label: 'Out 2', x: 20, sideZ: -4.6 },
      { label: 'Out 3', x: 20, sideZ: -10.2 },
    ],
    zBay: 18,
    zLane: 29,
    entry: 'front',
    gateX: 31.5,
    exitX: -34,
    chargers: [
      [-37.4, 4.6],
      [-35.8, 4.6],
      [-34.2, 4.6],
      [-32.6, 4.6],
      [-31.0, 4.6],
    ],
    x0: -28,
    x1: 8,
    depth: 20,
    slots: [
      { p: [-4.2, 11.0], product: 'water', rot: 0.04 },
      { p: [-1.6, 11.2], product: 'cardboard', rot: -0.05 },
      { p: [1.0, 11.0], product: 'cardboard', pin: true },
      { p: [-4.0, 14.0], product: 'container', pin: true, rot: 0.06 },
      { p: [-1.4, 14.1], product: 'water', rot: 0.03 },
      { p: [1.2, 14.0], product: 'tape', rot: -0.07 },
      { p: [-2.6, 17.1], product: 'led', rot: 0.05 },
      { p: [0.0, 17.0], product: 'helmet', rot: -0.02 },
      { p: [5.2, 12.0], product: 'tape', rot: 0.08 },
      { p: [7.7, 12.2], product: 'helmet', rot: 0.03 },
      { p: [5.4, 15.1], product: 'water', rot: -0.05 },
      { p: [7.8, 15.0], product: 'tape' },
    ],
  },
  'WH-05': {
    zf: 6,
    doors: [-10.5, -3.5, 3.5, 10.5],
    bays: [
      { label: 'Bay 1', x: -10.5 },
      { label: 'Bay 2', x: -3.5 },
      { label: 'Bay 3', x: 3.5 },
      { label: 'Bay 4', x: 10.5 },
    ],
    zBay: 18,
    zLane: 29,
    entry: 'front',
    gateX: 28,
    exitX: -34,
    chargers: [
      [22.4, 4.6],
      [24.2, 4.6],
      [26.0, 4.6],
    ],
    x0: -18,
    x1: 18,
    depth: 26,
    slots: [
      { p: [16.6, 11.2], product: 'led', rot: 0.04 },
      { p: [19.0, 11.0], product: 'cardboard', pin: true },
      { p: [16.8, 14.1], product: 'gloves', rot: -0.05 },
      { p: [19.2, 14.2], product: 'helmet', rot: 0.07 },
      { p: [17.8, 17.1], product: 'cardboard' },
      { p: [-21.6, 11.2], product: 'gloves', pin: true, rot: 0.02 },
      { p: [-24.0, 11.0], product: 'led', rot: -0.04 },
      { p: [-21.8, 14.1], product: 'cardboard', rot: 0.05 },
    ],
  },
}

/* ------------------------------------------------------------------ */
/*  Site master data                                                    */
/* ------------------------------------------------------------------ */
/** The sites this build comes with. */
export const BUILT_IN_SITES: readonly SiteId[] = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05']
/** Every site this build can draw: its own, then the ones a deployment has laid out (`layout.ts`). */
export const ALL_SITES: SiteId[] = [...BUILT_IN_SITES]

/** Where the sites this build comes with are, as the network's card names it. */
export const REGION = 'Northern New Jersey'
/** The same for this deployment (`region` in the config file). */
export const area = { name: REGION }

/**
 * The sites of this deployment, in order: all of them unless `enableSites`
 * says otherwise. Everything that lists, counts or draws sites goes through
 * this array, so a deployment with two warehouses shows two.
 */
export const SITE_ORDER: SiteId[] = [...ALL_SITES]

export const SITES: Record<SiteId, Warehouse> = {
  'WH-01': {
    id: 'WH-01',
    name: 'Riverside Hub',
    kind: 'Depot',
    address: '12 Riverside Dr, Newark NJ',
    style: 'depot',
    accent: '#2f5bea',
    origin: blockCentre(0, 0),
    focus: [25.5, -11.5],
    zoom: 27.6,
    capacity: 1800,
    stock: 1412,
    outboundToday: 23,
    putAwaysToday: 15,
    onTime: 96.6,
    inventory: [
      { product: 'cardboard', units: 1906, status: 'In Stock' },
      { product: 'container', units: 297, status: 'In Stock' },
      { product: 'helmet', units: 212, status: 'Low Stock' },
      { product: 'tape', units: 4448, status: 'In Stock' },
    ],
    labelAt: [19.5, 8.4, -10],
    bounds: { c: [17.5, 3.2, -9], s: [23.5, 6.6, 13] },
  },
  'WH-02': {
    id: 'WH-02',
    name: 'Northgate DC',
    kind: 'Distribution Center',
    address: '480 Northgate Blvd, Newark NJ',
    style: 'dc',
    accent: '#2f5bea',
    origin: blockCentre(-1, 0),
    focus: [5, 19],
    zoom: 15,
    turn: -Math.PI / 2,
    capacity: 4200,
    stock: 3310,
    outboundToday: 21,
    putAwaysToday: 35,
    onTime: 98.2,
    inventory: [
      { product: 'led', units: 1787, status: 'In Stock' },
      { product: 'chair', units: 174, status: 'In Stock' },
      { product: 'cardboard', units: 993, status: 'Low Stock' },
      { product: 'gloves', units: 5793, status: 'In Stock' },
    ],
    labelAt: [-1, 10.5, -5],
    bounds: { c: [-4, 3.6, -5], s: [53, 7.6, 23] },
  },
  'WH-03': {
    id: 'WH-03',
    name: 'Eastport Cold Chain',
    kind: 'Cold Store',
    address: '7 Harbor Way, Elizabeth NJ',
    style: 'cold',
    accent: '#1b9aaa',
    origin: blockCentre(-1, 1),
    focus: [4, 2],
    zoom: 16.5,
    capacity: 1400,
    stock: 990,
    outboundToday: 31,
    putAwaysToday: 20,
    onTime: 96.0,
    inventory: [
      { product: 'peas', units: 334, status: 'In Stock' },
      { product: 'water', units: 364, status: 'In Stock' },
      { product: 'gloves', units: 495, status: 'Low Stock' },
      { product: 'container', units: 208, status: 'In Stock' },
    ],
    labelAt: [-15, 11, -13],
    bounds: { c: [-2, 3.8, -7], s: [37, 8, 27] },
  },
  'WH-04': {
    id: 'WH-04',
    name: 'Southfield Cross-Dock',
    kind: 'Cross-Dock',
    address: '2200 Southfield Ave, Linden NJ',
    style: 'sawtooth',
    accent: '#2f5bea',
    origin: blockCentre(0, 1),
    focus: [0, 3],
    zoom: 17.5,
    capacity: 1600,
    stock: 610,
    outboundToday: 29,
    putAwaysToday: 20,
    onTime: 96.2,
    inventory: [
      { product: 'water', units: 288, status: 'In Stock' },
      { product: 'tape', units: 1922, status: 'In Stock' },
      { product: 'led', units: 73, status: 'Low Stock' },
      { product: 'helmet', units: 320, status: 'In Stock' },
    ],
    labelAt: [-2, 11, -2],
    bounds: { c: [-10, 4, -4], s: [37, 8.6, 21] },
  },
  'WH-05': {
    id: 'WH-05',
    name: 'Westgate Robotics Hub',
    kind: 'Automated DC',
    address: '300 Westgate Rd, Kearny NJ',
    style: 'highbay',
    accent: '#2f5bea',
    origin: blockCentre(1, 2),
    focus: [6, 20],
    zoom: 15.5,
    turn: -Math.PI / 2,
    capacity: 2400,
    stock: 1730,
    outboundToday: 33,
    putAwaysToday: 25,
    onTime: 95.9,
    inventory: [
      { product: 'led', units: 934, status: 'In Stock' },
      { product: 'cardboard', units: 1817, status: 'In Stock' },
      { product: 'gloves', units: 865, status: 'Low Stock' },
      { product: 'helmet', units: 908, status: 'In Stock' },
    ],
    labelAt: [0, 13.5, -7],
    bounds: { c: [0, 5.4, -7], s: [37, 11, 27] },
  },
}

/** Blocks that hold a managed site; every other block is city filler. */
export const SITE_BLOCKS = new Set(SITE_ORDER.map((id) => `${SITES[id].origin[0]},${SITES[id].origin[1]}`))

/**
 * Narrows the deployment to some of the sites. The blocks of the others go
 * back to being ordinary city. Call it before the world is (re)built and
 * before anything is drawn. An empty or unknown selection keeps every site.
 */
export function enableSites(ids: readonly string[]): SiteId[] {
  const keep = ALL_SITES.filter((id) => ids.includes(id))
  SITE_ORDER.length = 0
  SITE_ORDER.push(...(keep.length ? keep : ALL_SITES))
  SITE_BLOCKS.clear()
  for (const id of SITE_ORDER) SITE_BLOCKS.add(`${SITES[id].origin[0]},${SITES[id].origin[1]}`)
  return SITE_ORDER
}

export const hasSite = (id: unknown): id is SiteId => SITE_ORDER.includes(id as SiteId)

/** Height of the surface something stands on at a world position: 0 in the yard, more on a raised dock. */
export function groundY(siteId: SiteId, x: number, z: number) {
  const P = LAYOUTS[siteId].platform
  if (!P) return 0
  const [ox, oz] = SITES[siteId].origin
  const zf = LAYOUTS[siteId].zf
  return x >= ox + P.x0 && x <= ox + P.x1 && z >= oz + zf - 0.5 && z <= oz + zf + P.depth ? P.h : 0
}

/** Truck body dimensions used by layout, simulation and models alike. */
export const TRUCK = { length: 8.8, width: 2.5, height: 3.75, rear: 4.4 }
