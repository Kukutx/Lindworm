import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../protocol/contract'

async function client() {
  vi.resetModules()
  const { createMockBackend } = await import('../backend/mockBackend')
  const snapshot = structuredClone(createMockBackend().snapshot()) as Snapshot
  vi.resetModules()
  const { world } = await import('./world')
  const remote = await import('./remote')
  return { world, snapshot, ...remote }
}

describe('what a backend reports', () => {
  afterEach(() => vi.restoreAllMocks())

  it('draws a truck from a carrier this build does not know, in the house livery', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { world, snapshot, applySnapshot, applyMessage } = await client()
    const truck = snapshot.trucks[0]
    truck.carrier = 'acme-freight' as never
    applySnapshot(snapshot)

    const mine = world.trucks.find((t) => t.id === truck.id)!
    expect(mine).toBeDefined()
    expect(mine.carrier).not.toBe('acme-freight')
    expect(warn).toHaveBeenCalledTimes(1)

    // Said once, not on every update.
    applyMessage({ type: 'truck', truck })
    applyMessage({ type: 'truck', truck: { ...truck, palletsDone: truck.palletsDone } })
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('leaves a product it has no artwork for out of the inventory', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { world, snapshot, applySnapshot, applyMessage } = await client()
    const site = snapshot.sites[0]
    const known = site.inventory.length
    site.inventory.push({ product: 'unobtainium' as never, units: 12, status: 'In Stock' })
    applySnapshot(snapshot)
    expect(world.sites[site.id].inventory).toHaveLength(known)

    applyMessage({ type: 'site', site: { ...site, stock: site.stock + 1 } })
    expect(world.sites[site.id].inventory).toHaveLength(known)
    expect(world.sites[site.id].stock).toBe(site.stock + 1)
  })

  it('ignores entities it has no place for', async () => {
    const { world, snapshot, applySnapshot, applyMessage } = await client()
    applySnapshot(snapshot)
    const before = JSON.stringify(world.docks.map((d) => [d.id, d.closed]))
    applyMessage({ type: 'dock', dock: { id: 'WH-99:Bay 1', closed: true, trucksToday: 3 } })
    applyMessage({ type: 'forklift', forklift: { id: 'FL-99', battery: 50, movesToday: 1, status: 'charging', truckId: null } })
    applyMessage({ type: 'truck', truck: { ...snapshot.trucks[0], id: 'TRK-9999', dockId: 'WH-99:Bay 1' } })
    expect(JSON.stringify(world.docks.map((d) => [d.id, d.closed]))).toBe(before)
    expect(world.trucks.some((t) => t.id === 'TRK-9999')).toBe(false)
  })

  it('treats ids as names, never as a way onto an object’s prototype', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { world, snapshot, applySnapshot, applyMessage } = await client()
    const site = snapshot.sites[0]
    applyMessage({ type: 'site', site: { ...site, id: '__proto__' as never, polluted: 'from the stream' } as never })
    applyMessage({ type: 'site', site: { ...site, id: 'constructor' as never, stock: -1 } })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(world.sites, '__proto__')).toBe(false)

    // Names that every object inherits are not products or carriers.
    site.inventory.push({ product: 'constructor' as never, units: 5, status: 'In Stock' }, { product: 'toString' as never, units: 5, status: 'In Stock' })
    const truck = snapshot.trucks[0]
    truck.carrier = 'hasOwnProperty' as never
    // A shipment id is a key like any other.
    truck.shipment.id = '__proto__'
    applySnapshot(snapshot)
    expect(world.sites[site.id].inventory.map((i) => i.product)).not.toContain('constructor')
    expect(world.sites[site.id].inventory.map((i) => i.product)).not.toContain('toString')
    const mine = world.trucks.find((t) => t.id === truck.id)!
    expect(mine.carrier).not.toBe('hasOwnProperty')
    expect(Object.keys(world.shipments)).toContain('__proto__')
    expect(world.shipments['__proto__'].truckId).toBe(truck.id)
    expect(Object.getPrototypeOf(world.shipments)).toBeNull()
  })
})
