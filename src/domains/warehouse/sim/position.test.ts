import { describe, expect, it, vi } from 'vitest'
import type { Snapshot, TruckState } from '../protocol/contract'

async function live() {
  vi.resetModules()
  const { createMockBackend } = await import('../backend/mockBackend')
  const snapshot = structuredClone(createMockBackend().snapshot()) as Snapshot
  vi.resetModules()
  const w = await import('./world')
  const remote = await import('./remote')
  const { stepWorld } = await import('./simulation')
  const { truckMinutesLeft } = await import('./view')
  w.world.authority = 'remote'
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) stepWorld(0.1)
  }
  return { ...w, ...remote, snapshot, run, truckMinutesLeft }
}

const inbound = (snapshot: Snapshot): TruckState => snapshot.trucks.find((t) => t.siteId === 'WH-01' && t.status !== 'docked')!

describe('a vehicle whose place is known', () => {
  it('is drawn where it is reported, in its site’s own metres, and does what is reported', async () => {
    const { world, snapshot, applySnapshot, applyMessage, run, toWorld } = await live()
    applySnapshot(snapshot)
    const s = { ...inbound(snapshot), status: 'docking' as const, position: { x: 12, z: 15, heading: 90 } }
    applyMessage({ type: 'truck', truck: s })
    run(5)
    const t = world.trucks.find((x) => x.id === s.id)!
    const [x, z] = toWorld('WH-01', [12, 15])
    expect(Math.hypot(t.x - x, t.z - z)).toBeLessThan(0.1)
    expect(t.heading).toBeCloseTo(Math.PI / 2, 1)
    expect(t.phase).toBe('docking')
    // It glides to the next report rather than jumping there.
    applyMessage({ type: 'truck', truck: { ...s, position: { x: 16, z: 15 } } })
    run(0.1)
    expect(Math.abs(t.x - x)).toBeLessThan(1.5)
    run(5)
    expect(t.x).toBeCloseTo(x + 4, 1)
  })

  it('goes back to its route when nothing says where it is, and leaves from where it was', async () => {
    const { world, snapshot, applySnapshot, applyMessage, run } = await live()
    applySnapshot(snapshot)
    const s = { ...inbound(snapshot), status: 'docking' as const, position: { x: 25, z: 19 } }
    applyMessage({ type: 'truck', truck: s })
    run(3)
    const { position: _, ...unknown } = s
    applyMessage({ type: 'truck', truck: { ...unknown, status: 'docked' } })
    run(40)
    const t = world.trucks.find((x) => x.id === s.id)!
    expect(t.phase).toBe('working')
    applyMessage({ type: 'truck', truck: { ...s, status: 'docked', position: { x: -20, z: 19 } } })
    run(3)
    applyMessage({ type: 'truck', truck: { ...s, status: 'departed' } })
    const at = t.x
    run(0.2)
    expect(t.phase).toBe('departing')
    expect(Math.abs(t.x - at)).toBeLessThan(3)
    run(120)
    expect(t.phase).toBe('scheduled')
  })

  it('holds for forklifts, and ignores a place that is none', async () => {
    const { world, snapshot, applySnapshot, applyMessage, run } = await live()
    applySnapshot(snapshot)
    const s = snapshot.forklifts[0]
    applyMessage({ type: 'forklift', forklift: { ...s, position: { x: 3, z: 9, heading: 0 } } })
    run(2)
    const f = world.forklifts.find((x) => x.id === s.id)!
    expect([f.x, f.z]).toEqual([3, 9])
    applyMessage({ type: 'forklift', forklift: { ...s, position: { x: Number.NaN, z: 1 } } })
    expect(f.fix).toBeNull()
  })
})

describe('the clock of a backend', () => {
  it('is taken for a real one until it shows its pace, and never jumps once it has', async () => {
    const { world, takeClock, run, clockwork } = await live()
    takeClock(600, 0)
    run(30)
    expect(world.clock).toBeCloseTo(600.5, 1)
    // This one goes a minute in five seconds.
    takeClock(606, 30)
    expect(clockwork.pace).toBeCloseTo(0.2)
    run(10)
    expect(world.clock).toBeCloseTo(608, 1)
    // Two messages in the same instant say nothing of the pace.
    takeClock(608, 40)
    takeClock(609, 40.1)
    expect(clockwork.pace).toBeCloseTo(0.2, 1)
  })

  it('says when a truck is due as the backend does, and has it wait on the road until then', async () => {
    const { world, snapshot, applySnapshot, run, truckMinutesLeft, takeClock } = await live()
    const s = inbound(snapshot)
    Object.assign(s, { status: 'enroute', etaMinutes: 20 })
    takeClock(snapshot.clock, 0)
    applySnapshot(snapshot)
    const t = world.trucks.find((x) => x.id === s.id)!
    expect(truckMinutesLeft(t)).toBe(20)
    run(122)
    expect(t.phase).toBe('enroute')
    expect(truckMinutesLeft(t)).toBe(18)
  })
})
