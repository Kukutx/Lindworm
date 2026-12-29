import { describe, expect, it, vi } from 'vitest'

async function fresh() {
  vi.resetModules()
  const { world, SECONDS_PER_SIM_MINUTE } = await import('./world')
  const { primeWorld, stepWorld } = await import('./simulation')
  primeWorld()
  return { world, stepWorld, SECONDS_PER_SIM_MINUTE }
}

describe('demo simulation', () => {
  it('keeps the yard consistent over two simulated hours', async () => {
    const { world, stepWorld, SECONDS_PER_SIM_MINUTE } = await fresh()
    const startClock = world.clock
    const departures = new Set<string>()
    world.onTruckGone = (id) => departures.add(id)

    const steps = (120 * SECONDS_PER_SIM_MINUTE) / 0.1
    for (let i = 0; i < steps; i++) {
      stepWorld(0.1)
      if (i % 50) continue

      // One forklift per truck, and only on a truck at its own site.
      const served = new Map<string, string>()
      for (const f of world.forklifts) {
        expect(f.battery).toBeGreaterThanOrEqual(0)
        expect(f.battery).toBeLessThanOrEqual(100)
        if (!f.truckId) continue
        expect(served.has(f.truckId), `${f.truckId} served by ${served.get(f.truckId)} and ${f.id}`).toBe(false)
        served.set(f.truckId, f.id)
        const truck = world.trucks.find((t) => t.id === f.truckId)
        expect(truck?.siteId).toBe(f.siteId)
      }

      for (const t of world.trucks) {
        expect(t.done).toBeGreaterThanOrEqual(0)
        expect(t.done).toBeLessThanOrEqual(t.total)
        expect(Number.isFinite(t.x) && Number.isFinite(t.z)).toBe(true)
      }

      // A bay names at most one truck, and that truck is booked on that bay.
      for (const d of world.docks) {
        if (!d.truckId) continue
        const truck = world.trucks.find((t) => t.id === d.truckId)
        expect(truck, `${d.id} names ${d.truckId}`).toBeDefined()
        expect(truck!.dockId).toBe(d.id)
      }

      for (const site of Object.values(world.sites)) {
        expect(site.stock).toBeGreaterThanOrEqual(0)
        expect(site.stock).toBeLessThanOrEqual(site.capacity)
      }
    }

    expect(world.clock - startClock).toBeCloseTo(120, 0)
    // The yard is alive: trucks came and went, and the feed recorded it.
    expect(departures.size).toBeGreaterThan(10)
    expect(world.events.length).toBeGreaterThan(0)
    expect(world.events.length).toBeLessThanOrEqual(40)
  })

  it('books no new truck on a closed bay', async () => {
    const { world, stepWorld } = await fresh()
    const dock = world.docks.find((d) => !d.truckId) ?? world.docks[0]
    dock.closed = true
    // Let whatever is already on the bay finish and leave.
    for (let i = 0; i < 6000 && dock.truckId; i++) stepWorld(0.1)
    expect(dock.truckId).toBeNull()
    for (let i = 0; i < 3000; i++) stepWorld(0.1)
    expect(dock.truckId).toBeNull()
  })
})
