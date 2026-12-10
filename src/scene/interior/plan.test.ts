import { describe, expect, it } from 'vitest'
import { SITE_ORDER, SITES } from '../../data/sites'
import { world } from '../../sim/world'
import { DOOR, HALLS, RACK, planInterior, rackBlock, stockZones, zoneAt, zoneFill } from './plan'

const planFor = (id: (typeof SITE_ORDER)[number]) =>
  planInterior(
    id,
    world.docks.filter((d) => d.siteId === id),
    world.chargers.filter((c) => c.siteId === id),
  )

describe('interior floor plan', () => {
  it.each(SITE_ORDER)('%s: every dock is a door and every charger has a place', (id) => {
    const plan = planFor(id)
    const docks = world.docks.filter((d) => d.siteId === id)
    expect(plan.doors.map((d) => d.dockId).sort()).toEqual(docks.map((d) => d.id).sort())
    expect(plan.lanes).toHaveLength(docks.length)
    expect(plan.chargers.map((c) => c.id).sort()).toEqual(
      world.chargers
        .filter((c) => c.siteId === id)
        .map((c) => c.id)
        .sort(),
    )
  })

  it.each(SITE_ORDER)("%s: the racking's block is where its rows stand (what the view on stepping in keeps clear of the panels)", (id) => {
    const plan = planFor(id)
    const block = rackBlock(plan.spec, plan.doors.some((d) => d.wall === 'side'))
    expect(Math.min(...plan.rows.map((r) => r.x - RACK.depth / 2))).toBeCloseTo(block.x0, 9)
    expect(Math.max(...plan.rows.map((r) => r.x + RACK.depth / 2))).toBeCloseTo(block.x1, 9)
    for (const row of plan.rows) expect([row.z0, row.z1]).toEqual([block.z0, block.z1])
  })

  it.each(SITE_ORDER)('%s: everything stands inside the hall', (id) => {
    const plan = planFor(id)
    const { width: W, depth: D, height, levels } = plan.spec
    for (const row of plan.rows) {
      expect(Math.abs(row.x) + RACK.depth / 2).toBeLessThan(W / 2)
      expect(row.z0).toBeGreaterThan(-D / 2)
      expect(row.z1).toBeLessThan(D / 2)
    }
    // The top beam and its load clear the roof.
    expect(RACK.first + levels * RACK.level).toBeLessThan(height)
    for (const slot of plan.slots) {
      expect(Math.abs(slot.x)).toBeLessThan(W / 2)
      expect(Math.abs(slot.z)).toBeLessThan(D / 2)
      expect(slot.rank).toBeGreaterThanOrEqual(0)
      expect(slot.rank).toBeLessThan(1)
    }
    for (const c of plan.chargers) {
      expect(Math.abs(c.x)).toBeLessThan(W / 2)
      expect(Math.abs(c.z)).toBeLessThan(D / 2)
    }
  })

  it.each(SITE_ORDER)('%s: doors do not overlap and aisles are wide enough to drive', (id) => {
    const plan = planFor(id)
    for (const wall of ['front', 'side'] as const) {
      const at = plan.doors
        .filter((d) => d.wall === wall)
        .map((d) => (wall === 'front' ? d.x : d.z))
        .sort((a, b) => a - b)
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(DOOR.width + 1)
    }
    // Between neighbouring aisles there is exactly one double row; the aisle itself is clear.
    const xs = plan.aisles.map((a) => a.x)
    for (const aisle of plan.aisles) {
      const nearest = Math.min(...plan.rows.map((r) => Math.abs(r.x - aisle.x) - RACK.depth / 2))
      expect(nearest).toBeGreaterThan(RACK.aisle / 2 - 0.01)
    }
    expect(new Set(xs).size).toBe(xs.length)
    // The cross aisle that every trip uses lies in front of the racking, behind the staging lanes.
    expect(plan.crossZ).toBeGreaterThan(Math.max(...plan.rows.map((r) => r.z1)))
  })

  it('is a real building: far larger than the vehicles in it', () => {
    for (const id of SITE_ORDER) {
      const { width, depth } = HALLS[SITES[id].style]
      // An articulated truck is about 9 m here; a hall is several of them wide.
      expect(width).toBeGreaterThan(45)
      expect(depth).toBeGreaterThan(30)
    }
    // Hundreds to thousands of pallet positions, the same order as the stock figures.
    for (const id of SITE_ORDER) {
      const slots = planFor(id).slots.length
      expect(slots).toBeGreaterThan(400)
      expect(slots).toBeLessThan(9000)
    }
  })

  it('lays the same hall out the same way every time', () => {
    const a = planFor('WH-02')
    const b = planFor('WH-02')
    expect(b.slots.map((s) => s.rank)).toEqual(a.slots.map((s) => s.rank))
    expect(b.doors).toEqual(a.doors)
  })

  it('shows a low product as thin racks and never packs a hall solid', () => {
    expect(zoneFill(0.8, true)).toBeLessThan(zoneFill(0.8, false) / 2)
    expect(zoneFill(1, false)).toBeLessThan(1)
    expect(zoneFill(0, false)).toBe(0)
  })
})

describe('stock on the racks', () => {
  it('shares the hall out by units held', () => {
    const zones = stockZones([
      { product: 'cardboard', units: 300 },
      { product: 'tape', units: 100 },
    ])
    expect(zones.map((z) => z.upTo)).toEqual([0.75, 1])
    expect(zoneAt(zones, 0.5)?.item.product).toBe('cardboard')
    expect(zoneAt(zones, 0.9)?.item.product).toBe('tape')
  })

  it('has no zone at all when no product is known, rather than an undefined one', () => {
    // A backend may report only products this build has no artwork for; they are left out, and the list can be empty.
    expect(stockZones([])).toEqual([])
    expect(zoneAt(stockZones([]), 0.4)).toBeUndefined()
  })
})

describe('where the view may be held over a hall', () => {
  it('reaches over the apron before the front wall, and before side doors where a hall has them, as far as a truck stands there', async () => {
    const { APRON, HALLS, REVERSE, hallBounds } = await import('./plan')
    const { BOX } = await import('../models')
    // A truck stands docked 0.3 m from its door plus its body behind its origin (InteriorScene), and REVERSE more as it starts reversing.
    expect(APRON).toBeGreaterThanOrEqual(0.3 - (BOX.z - BOX.d / 2) + REVERSE)
    const spec = HALLS.sawtooth
    expect(hallBounds(spec, true)).toEqual({ x0: -spec.width / 2, x1: spec.width / 2 + APRON, z0: -spec.depth / 2, z1: spec.depth / 2 + APRON })
    expect(hallBounds(spec, false).x1).toBe(spec.width / 2)
  })
})
