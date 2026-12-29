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

  it('says how late a truck is only as far as it has been told', async () => {
    const { world, snapshot, applySnapshot, applyMessage } = await client()
    const { truckLateness } = await import('./world')
    const { computeAlerts } = await import('./alerts')
    const { affectedBy } = await import('./affected')
    const { alertText, latenessText, reasonText } = await import('./wording')
    const truck = snapshot.trucks.find((t) => t.status === 'enroute')!
    for (const key of ['etaMinutes', 'plannedAt', 'arrivedAt', 'delayReason'] as const) delete truck[key]
    applySnapshot({ ...snapshot, clock: 600 })
    const mine = world.trucks.find((t) => t.id === truck.id)!
    const say = (said: object) => (applyMessage({ type: 'truck', truck: { ...truck, ...said } }), truckLateness(mine))
    const alert = () => computeAlerts().find((a) => a.code === 'truck.late')

    // No plan; a plan and no word of when it comes: the way it is drawn on is not one.
    expect(say({ etaMinutes: 10 })).toBeNull()
    expect(say({ plannedAt: 605 })).toBeNull()
    expect(latenessText(mine)).toBeNull()
    // Past its time and still on the road, it is late by that at least.
    expect(say({ plannedAt: 580 })).toBe(20)
    expect(say({ plannedAt: 580, etaMinutes: 5 })).toBe(25)
    expect(say({ plannedAt: 605, etaMinutes: 5 })).toBe(0)
    expect(say({ plannedAt: 620, etaMinutes: 5 })).toBe(-15)
    expect(latenessText(mine)).toBe('15 min early')
    expect(alert()).toBeUndefined()

    say({ plannedAt: 590, etaMinutes: 12, delayReason: 'traffic' })
    expect(alert()).toMatchObject({ severity: 'warning', ref: { kind: 'truck', id: truck.id }, params: { minutes: 22, reason: 'traffic' } })
    expect(alertText(alert()!)).toBe(`${truck.id} is 22 min late for ${truck.siteId} · Traffic`)
    expect(affectedBy(alert()!)[0].text).toContain(truck.shipment.id)
    expect(reasonText('Fähre verpasst')).toBe('Fähre verpasst')
    expect(reasonText('toString')).toBe('toString')

    // The way it is drawn on has an end, which is not the gate it is reported to be short of.
    say({ plannedAt: 580 })
    mine.phase = 'gate'
    expect(alert()).toMatchObject({ params: { minutes: 20 } })

    // There at last: how late it was goes on being said, but nobody can do anything about it.
    expect(say({ status: 'gate', plannedAt: 590, arrivedAt: 612 })).toBe(22)
    expect(alert()).toBeUndefined()
    expect(say({ status: 'gate', plannedAt: 590 })).toBeNull()
    // Nothing that is no time counts, and midnight is no day's delay.
    expect(say({ plannedAt: 'soon', etaMinutes: 5 })).toBeNull()
    applyMessage({ type: 'clock', clock: 10 })
    expect(say({ plannedAt: 1430, etaMinutes: 5 })).toBe(25)
    applyMessage({ type: 'clock', clock: 1430 })
    expect(say({ plannedAt: 5, etaMinutes: 20 })).toBe(5)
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
