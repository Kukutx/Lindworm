import type { BuildingStyle, InventoryItem, Vec2, Warehouse } from '../types'
import { COLS, LAYOUTS, ROWS, SITES, blockCentre, type SiteLayout, type SlotDef } from './sites'

/**
 * A site laid out from what a deployment says about it (`sites` in the config file): what kind of building it is, how
 * many bays and chargers it has, how large it is. The rest is worked out here — where each door, bay, charger and
 * pallet stands on the block, so that trucks can turn into every bay and nothing stands in their way.
 *
 * Checked by hand, field by field: the file is written by hand, so what is wrong is named and what is usable is used.
 */
export interface SiteInput {
  name?: string
  address?: string
  kind?: string
  enabled?: boolean
  /** Which building it is drawn as. A site with one is laid out here; without one it is a site this build comes with. */
  building?: string
  /** Its block in the city: column and row. The next free one, if left out. */
  block?: readonly number[]
  /** Its size in metres, on the map. */
  width?: number
  depth?: number
  /** Its bays on the front wall: how many, or their names. */
  bays?: number | readonly string[]
  /** Bays on the right-hand wall: a cross-dock's. */
  sideBays?: number | readonly string[]
  chargers?: number
  accent?: string
  capacity?: number
  stock?: number
  onTime?: number
  inventory?: readonly { product: string; units: number; low?: boolean }[]
}

export const BUILDINGS = ['dc', 'cold', 'sawtooth', 'highbay'] as const
type Building = (typeof BUILDINGS)[number] & BuildingStyle
/** Block columns a site can be on: the outer ones are left to the city, since trucks come from two blocks away. */
export const SITE_COLS = COLS.slice(1, -1)
/** How far apart two bays are, and the least a truck needs beside another. */
const PITCH = 6.6
const CLOSEST = 4.4
const LIMITS = { bays: 7, sideBays: 4, chargers: 6 }

/** The site of this build each kind of building is modelled on: its view, its plate and its size are where a new one starts. */
const LIKE: Record<Building, string> = { dc: 'WH-02', cold: 'WH-03', sawtooth: 'WH-04', highbay: 'WH-05' }
/** Room each building needs beside its own walls (an office, a plant room), left and right, and its sizes. */
const ROOM: Record<Building, { left: number; right: number; width: readonly [number, number]; depth: readonly [number, number] }> = {
  dc: { left: 9, right: 0, width: [24, 46], depth: [16, 32] },
  cold: { left: 0, right: 8.5, width: [22, 44], depth: [18, 32] },
  sawtooth: { left: 0, right: 0, width: [20, 46], depth: [14, 32] },
  highbay: { left: 9, right: 0, width: [22, 44], depth: [18, 32] },
}

const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value))
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const round = (value: number) => Math.round(value * 10) / 10

function names(value: unknown, most: number, otherwise: number, name: (n: number) => string): string[] {
  const given = Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : null
  const count = given ? given.length : finite(value) ? Math.floor(value) : otherwise
  const list = given ?? Array.from({ length: Math.max(0, count) }, (_, i) => name(i + 1))
  return [...new Set(list)].slice(0, most)
}

/** `count` points `pitch` apart about a middle. */
const row = (count: number, middle: number, pitch: number) => Array.from({ length: count }, (_, i) => round(middle + (i - (count - 1) / 2) * pitch))

/** Lays a site's block out. Local coordinates: the building in the back half, its doors facing +z, the yard before them. */
export function layOut(building: Building, input: Pick<SiteInput, 'width' | 'depth' | 'bays' | 'sideBays' | 'chargers'>, products: readonly string[]): SiteLayout {
  const like = LAYOUTS[LIKE[building]]
  const room = ROOM[building]
  const bays = names(input.bays, LIMITS.bays, 4, (n) => `Bay ${n}`)
  if (!bays.length) bays.push('Bay 1')
  const side = building === 'sawtooth' ? names(input.sideBays, LIMITS.sideBays, 0, (n) => `Out ${n}`).filter((name) => !bays.includes(name)) : []
  const chargers = clamp(finite(input.chargers) ? Math.floor(input.chargers) : 3, [1, LIMITS.chargers])

  // Trucks come in at the gate on the right and back in from the lane, so the bays keep to the left of it.
  // A cross-dock's trucks stand to its right, so its chargers stand to its left and take from its width.
  const most = side.length ? 43 - chargers * 1.6 : room.width[1]
  const width = clamp(finite(input.width) ? input.width : Math.max(like.x1 - like.x0, bays.length * PITCH + 6), [room.width[0], Math.min(room.width[1], most)])
  const depth = clamp(finite(input.depth) ? input.depth : Math.max(like.depth, side.length * 5.6 + 5), room.depth)
  const x1 = side.length ? 8 : round(width / 2 - (room.right - room.left) / 2 - 4)
  const x0 = round(x1 - width)
  // Doors within the front wall, clear of a cold store's chargers, and with a truck's run-up at either end.
  const from = Math.max(-24, building === 'cold' ? x0 + 3 + chargers * 1.8 : x0 + 3)
  const to = Math.min(16, x1 - 3)
  bays.length = Math.min(bays.length, Math.floor((to - from) / CLOSEST) + 1)
  const doors = row(bays.length, (from + to) / 2, bays.length > 1 ? Math.min(PITCH, (to - from) / (bays.length - 1)) : 0)
  const zf = 6
  const sideDoors = side.map((_, i) => round(1 - i * 5.6))

  const platform = building === 'cold' ? { x0: round(x0 - 0.4), x1: round(Math.max(...doors) + 4.8), depth: 7.6, h: 0.6 } : undefined
  // Beside the building, on whichever side is free; a cold store's stand on its platform, clear of the doors.
  const beside = x1 + room.right + 2.5
  const at: Vec2[] = Array.from({ length: chargers }, (_, i) => [round(platform ? x0 + 1.4 + i * 1.8 : side.length ? x0 - 3 - i * 1.6 : beside + i * 1.8), platform ? 6.5 : 4.6])

  // Pallets waiting in the yard, in the ground either side of the bays.
  const slots: SlotDef[] = []
  const free = [Math.max(...doors) + 5.6, Math.max(...doors) + 8.1, Math.min(...doors) - 7, Math.min(...doors) - 4.6]
  for (const [c, x] of free.entries())
    for (const [r, z] of [11.2, 14.1, 17].entries()) {
      if (x > 23 || x < -38 || (platform && x < platform.x1 + 1 && x > platform.x0 - 1 && z < 15.5)) continue
      const n = slots.length
      slots.push({ p: [round(x), z], product: products[n % products.length], pin: n % 5 === 4, rot: round(((c * 7 + r * 3) % 5) - 2) / 25 })
    }

  return {
    zf,
    doors,
    bays: [...bays.map((label, i) => ({ label, x: doors[i] })), ...side.map((label, i) => ({ label, x: x1 + 12, sideZ: sideDoors[i] }))],
    ...(side.length ? { sideDoors } : {}),
    ...(platform ? { platform } : {}),
    zBay: 18,
    zLane: 29,
    entry: 'front',
    gateX: side.length ? 31.5 : 28,
    exitX: -34,
    chargers: at,
    slots,
    x0,
    x1,
    depth,
  }
}

const ID = /^[A-Za-z0-9][\w-]{0,23}$/

/**
 * Puts the sites a deployment lays out itself in `SITES` and `LAYOUTS`. Gives their ids, in the file's order, and what
 * could not be used. `taken` are the sites of this build that stay: theirs are the blocks that are not free.
 */
export function defineSites(sites: Readonly<Record<string, SiteInput>>, taken: readonly string[], knownProduct: (key: string) => boolean): { ids: string[]; problems: string[] } {
  const ids: string[] = []
  const problems: string[] = []
  const used = new Set(taken.filter((id) => !sites[id]?.building).map((id) => SITES[id].origin.join()))
  const free = () => {
    for (const r of ROWS) for (const c of SITE_COLS) if (!used.has(blockCentre(c, r).join())) return [c, r] as const
    return null
  }
  for (const [id, input] of Object.entries(sites)) {
    if (!input || typeof input !== 'object' || input.building === undefined || input.enabled === false) continue
    const building = BUILDINGS.find((b) => b === input.building)
    if (!ID.test(id)) problems.push(`site "${id}": an id is letters, digits, "-" and "_", 24 at most`)
    else if (!building) problems.push(`site "${id}": building is one of ${BUILDINGS.join(', ')}`)
    if (!ID.test(id) || !building) continue

    let block: readonly [number, number] | null = null
    if (input.block !== undefined) {
      const [c, r] = Array.isArray(input.block) ? (input.block as number[]) : []
      if (!SITE_COLS.includes(c) || !ROWS.includes(r)) problems.push(`site "${id}": block is [column, row], column ${SITE_COLS[0]} to ${SITE_COLS.at(-1)}, row ${ROWS[0]} to ${ROWS.at(-1)}`)
      else if (used.has(blockCentre(c, r).join())) problems.push(`site "${id}": its block is another site's`)
      else block = [c, r]
    }
    block ??= free()
    if (!block) {
      problems.push(`site "${id}": no block is left for it`)
      continue
    }
    const origin = blockCentre(...block)
    used.add(origin.join())

    const like = SITES[LIKE[building]] ?? Object.values(SITES)[0]
    const given = (Array.isArray(input.inventory) ? input.inventory : []).filter((i) => i && finite(i.units) && i.units >= 0 && knownProduct(i.product))
    if (Array.isArray(input.inventory) && given.length < input.inventory.length) problems.push(`site "${id}": an inventory line needs a known product and its units`)
    const inventory: InventoryItem[] = given.length ? given.map((i) => ({ product: i.product, units: i.units, status: i.low ? 'Low Stock' : 'In Stock' })) : like.inventory.map((i) => ({ ...i }))
    const layout = layOut(building, input, inventory.map((i) => i.product))
    const asked = Array.isArray(input.bays) ? input.bays.length : input.bays
    const fitted = layout.bays.filter((b) => b.sideZ === undefined).length
    if (finite(asked) && asked > fitted) problems.push(`site "${id}": ${fitted} of its ${asked} bays fit on the front wall`)
    const capacity = finite(input.capacity) && input.capacity > 0 ? input.capacity : like.capacity
    const stock = finite(input.stock) && input.stock >= 0 ? Math.min(input.stock, capacity) : Math.round(capacity * 0.7)
    const [middle, tall] = [(layout.x0 + layout.x1) / 2, like.bounds.s[1]]
    const { left, right } = ROOM[building]
    LAYOUTS[id] = layout
    SITES[id] = {
      id,
      name: typeof input.name === 'string' ? input.name : id,
      kind: typeof input.kind === 'string' ? input.kind : like.kind,
      address: typeof input.address === 'string' ? input.address : '',
      style: building,
      accent: typeof input.accent === 'string' && /^#[0-9a-f]{6}$/i.test(input.accent) ? input.accent : like.accent,
      origin,
      focus: [round(middle + 4), like.focus[1]],
      zoom: like.zoom,
      ...(like.turn === undefined ? {} : { turn: like.turn }),
      capacity,
      stock,
      outboundToday: Math.round(capacity / 100),
      putAwaysToday: Math.round(capacity / 110),
      onTime: finite(input.onTime) ? clamp(input.onTime, [0, 100]) : 96,
      inventory,
      labelAt: [middle, like.labelAt[1], round(layout.zf - layout.depth / 2)],
      bounds: { c: [round(middle + (right - left) / 2), like.bounds.c[1], round(layout.zf - layout.depth / 2 + 0.5)], s: [layout.x1 - layout.x0 + left + right + 1, tall, layout.depth + 1] },
    } satisfies Warehouse
    ids.push(id)
  }
  return { ids, problems }
}
