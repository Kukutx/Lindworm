import { beforeEach, describe, expect, it, vi } from 'vitest'

// Alerts and bay history are read off the world, so each test loads its own.
async function fresh() {
  vi.resetModules()
  const { truckLateness, world } = await import('./world')
  const { primeWorld, stepWorld } = await import('./simulation')
  const alerts = await import('./alerts')
  const history = await import('./history')
  const { applyCommand } = await import('./commands')
  const { affectedBy } = await import('./affected')
  primeWorld()
  return { truckLateness, world, stepWorld, applyCommand, affectedBy, ...alerts, ...history }
}

describe('alerts', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('reports low stock from the start, most severe first', () => {
    const alerts = ctx.computeAlerts()
    expect(alerts.length).toBeGreaterThan(0)
    expect(alerts.every((a) => a.code === 'stock.low' && a.severity === 'warning')).toBe(true)
    expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length)
  })

  it('raises a closed bay as a notice and drops it when reopened', () => {
    const { world, applyCommand, computeAlerts } = ctx
    const dock = world.docks[0]
    applyCommand({ type: 'dock.setClosed', dockId: dock.id, closed: true })
    const alert = computeAlerts().find((a) => a.code === 'dock.closed')
    expect(alert).toMatchObject({ severity: 'info', ref: { kind: 'dock', id: dock.id }, siteId: dock.siteId })
    // Notices do not count towards the badge.
    expect(ctx.countUrgent([alert!])).toBe(0)

    applyCommand({ type: 'dock.setClosed', dockId: dock.id, closed: false })
    expect(computeAlerts().some((a) => a.code === 'dock.closed')).toBe(false)
  })

  it('has a plan for every truck of the demo, and names the ones well behind it while they are on the road', () => {
    const { world, stepWorld, computeAlerts, ALERT_RULES, truckLateness } = ctx
    const seen = new Map<string, number>()
    const named = new Set<string>()
    for (let i = 0; i < 9000; i++) {
      stepWorld(0.1)
      const late = new Set(computeAlerts().filter((a) => a.code === 'truck.late').map((a) => a.ref!.id))
      for (const t of world.trucks) {
        if (t.phase === 'scheduled') continue
        const by = truckLateness(t)!
        // The plan does not move, and what is said on the way holds at the gate.
        expect(Math.abs(by - (seen.get(t.id) ?? by)), t.id).toBeLessThanOrEqual(1)
        seen.set(t.id, by)
        expect(late.has(t.id), t.id).toBe(t.phase === 'enroute' && by >= ALERT_RULES.lateMinutes)
        expect(!!t.delayReason, t.id).toBe(by >= ALERT_RULES.lateMinutes)
        if (late.has(t.id)) named.add(t.id)
      }
    }
    expect(seen.size).toBeGreaterThan(20)
    expect(named.size).toBeGreaterThan(1)
    expect(named.size).toBeLessThan(seen.size / 2)
  }, 20_000)

  it('counts the minutes on the road to the gate, as a backend does, and a booking from when the truck is on its bay', async () => {
    const { world, bookingsOf } = ctx
    const { truckMinutesLeft, truckMinutesToBay } = await import('./view')
    const { minutesToGate } = await import('./world')
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    expect(truckMinutesLeft(truck)).toBe(Math.max(1, Math.ceil(minutesToGate(truck))))
    expect(truckMinutesToBay(truck)).toBeGreaterThan(truckMinutesLeft(truck))
    expect(bookingsOf(truck.dockId, truckMinutesToBay)[0].start).toBe(world.clock + truckMinutesToBay(truck))
  })

  it('escalates a truck left held at the gate', () => {
    const { world, stepWorld, applyCommand, computeAlerts, ALERT_RULES } = ctx
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    applyCommand({ type: 'truck.setHeld', truckId: truck.id, held: true })
    for (let i = 0; i < 1500 && truck.phase !== 'gate'; i++) stepWorld(0.1)
    expect(truck.phase).toBe('gate')

    const first = computeAlerts().find((a) => a.code === 'truck.held')!
    expect(first.severity).toBe('warning')
    const since = first.since

    world.clock += ALERT_RULES.heldCriticalMinutes + 1
    const later = computeAlerts().find((a) => a.code === 'truck.held')!
    expect(later.severity).toBe('critical')
    // Same cause, same alert: it keeps its identity and its start time.
    expect(later.id).toBe(first.id)
    expect(later.since).toBe(since)
    // Critical sorts to the top.
    expect(computeAlerts()[0].code).toBe('truck.held')

    applyCommand({ type: 'truck.setHeld', truckId: truck.id, held: false })
    expect(computeAlerts().some((a) => a.code === 'truck.held')).toBe(false)
  })

  it('says what else a cause has a hold on, as far as the world bears it out', () => {
    const { world, computeAlerts, affectedBy, ALERT_RULES } = ctx
    const working = world.trucks.find((t) => t.phase === 'working' && t.done < t.total)!
    const next = world.trucks.find((t) => t.phase === 'enroute' && t.id !== working.id)!
    for (const f of world.forklifts) f.truckId = null
    for (const t of world.trucks) if (t !== working && t.dockId === working.dockId) t.dockId = 'elsewhere'
    next.dockId = working.dockId
    computeAlerts()
    world.clock += ALERT_RULES.stalledMinutes + 1
    const stalled = computeAlerts().find((a) => a.id === `stalled:${working.id}`)!
    const { customer, id } = world.shipments[working.shipmentId]
    expect(affectedBy(stalled)).toEqual([{ ref: null, text: `Shipment #${id} for ${customer}` }, { ref: { kind: 'truck', id: next.id }, text: expect.stringContaining(`${next.id}, next at the bay about `) }])

    const forklift = world.forklifts[0]
    Object.assign(forklift, { truckId: working.id, battery: 12, state: 'toTruck' })
    const left = working.total - working.done
    expect(affectedBy(computeAlerts().find((a) => a.id === `battery:${forklift.id}`)!)).toEqual([{ ref: { kind: 'truck', id: working.id }, text: `${working.id}, which it is working on: ${left} pallet${left === 1 ? '' : 's'} left` }])

    // A shipment does not say what is in it: nothing is made up for low stock.
    expect(affectedBy(computeAlerts().find((a) => a.code === 'stock.low')!)).toEqual([])
  })

  it('holds back a stalled truck until it has been stalled a while', () => {
    const { world, computeAlerts, ALERT_RULES } = ctx
    const truck = world.trucks.find((t) => t.phase === 'working' && t.done < t.total)!
    for (const f of world.forklifts) if (f.truckId === truck.id) f.truckId = null
    expect(computeAlerts().some((a) => a.code === 'truck.stalled')).toBe(false)
    world.clock += ALERT_RULES.stalledMinutes + 0.5
    expect(computeAlerts().some((a) => a.code === 'truck.stalled' && a.params.truck === truck.id)).toBe(true)
  })

  it('warns about a forklift running flat away from its charger, and about a lost link', () => {
    const { world, computeAlerts } = ctx
    const forklift = world.forklifts.find((f) => f.state !== 'charging')!
    forklift.battery = 15
    expect(computeAlerts().find((a) => a.code === 'forklift.battery')).toMatchObject({ severity: 'warning' })
    forklift.battery = 6
    expect(computeAlerts().find((a) => a.code === 'forklift.battery')).toMatchObject({ severity: 'critical' })

    world.link = 'offline'
    expect(computeAlerts()[0]).toMatchObject({ code: 'link.offline', severity: 'critical', ref: null })
  })
})

describe('bay history', () => {
  it('opens a visit when a truck is on the bay and closes it when the truck leaves', async () => {
    const { world, stepWorld, recordHistory, visitsOf } = await fresh()
    recordHistory()
    const truck = world.trucks.find((t) => t.phase === 'working')!
    const [open] = visitsOf(truck.dockId).slice(-1)
    expect(open).toMatchObject({ truckId: truck.id, end: null, carrier: truck.carrier })
    // A truck met part-way through its work has been there a while already.
    expect(open.start).toBeLessThanOrEqual(world.clock)

    const id = truck.id
    for (let i = 0; i < 9000 && world.trucks.some((t) => t.id === id && t.phase === 'working'); i++) {
      stepWorld(0.1)
      recordHistory()
    }
    const closed = visitsOf(truck.dockId).find((v) => v.truckId === id)!
    expect(closed.end).not.toBeNull()
    expect(closed.end!).toBeGreaterThanOrEqual(closed.start)
    expect(closed.pallets).toBe(closed.total)
  })

  it('never shows two trucks on one bay at once', async () => {
    const { world, stepWorld, recordHistory, seedHistory, visitsOf } = await fresh()
    seedHistory()
    for (let i = 0; i < 6000; i++) {
      stepWorld(0.1)
      recordHistory()
    }
    for (const dock of world.docks) {
      const list = visitsOf(dock.id)
      expect(list.filter((v) => v.end === null).length).toBeLessThanOrEqual(1)
      for (let i = 1; i < list.length; i++) expect(list[i].start).toBeGreaterThanOrEqual(list[i - 1].end ?? Infinity)
    }
  })

  it('seeds a morning without disturbing the simulation', async () => {
    const a = await fresh()
    for (let i = 0; i < 600; i++) a.stepWorld(0.1)
    const plain = a.world.trucks.map((t) => `${t.id}:${t.phase}:${t.done}`)

    const b = await fresh()
    b.seedHistory()
    expect(b.world.docks.every((d) => b.visitsOf(d.id).length > 2)).toBe(true)
    for (let i = 0; i < 600; i++) b.stepWorld(0.1)
    expect(b.world.trucks.map((t) => `${t.id}:${t.phase}:${t.done}`)).toEqual(plain)
  })

  it('puts a truck docking on its bay, as every count calls it docked, and no longer books it', async () => {
    const { world, recordHistory, visitsOf, bookingsOf, minutesOnBay, MINUTES_PER_PALLET } = await fresh()
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    expect(bookingsOf(truck.dockId, () => 5).map((b) => b.truck.id)).toEqual([truck.id])
    Object.assign(truck, { phase: 'docking', leg: 2, s: 0 })
    recordHistory()
    expect(bookingsOf(truck.dockId, () => 5)).toEqual([])
    expect(visitsOf(truck.dockId).at(-1)).toMatchObject({ truckId: truck.id, end: null, start: world.clock, pallets: 0 })
    // Still reversing in, it holds the bay until its whole load has moved; at work, until the rest has.
    expect(minutesOnBay(truck, () => 1)).toBeCloseTo(1 + truck.total * MINUTES_PER_PALLET, 5)
    truck.phase = 'working'
    expect(minutesOnBay(truck, () => 4)).toBe(4)
    // Once at work, it is the same visit.
    recordHistory()
    expect(visitsOf(truck.dockId).filter((v) => v.truckId === truck.id)).toHaveLength(1)
  })

  it('estimates when a booked truck will hold its bay', async () => {
    const { world, bookingsOf, MINUTES_PER_PALLET } = await fresh()
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    const [booking] = bookingsOf(truck.dockId, () => 7)
    expect(booking.truck.id).toBe(truck.id)
    expect(booking.start).toBeCloseTo(world.clock + 7, 5)
    expect(booking.end - booking.start).toBeCloseTo(truck.total * MINUTES_PER_PALLET, 5)
  })
})
