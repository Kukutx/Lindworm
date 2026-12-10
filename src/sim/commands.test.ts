import { beforeEach, describe, expect, it, vi } from 'vitest'

// Each test gets its own world: the modules are singletons, so load them afresh.
async function fresh() {
  vi.resetModules()
  const { world } = await import('./world')
  const { primeWorld, stepWorld } = await import('./simulation')
  const { applyCommand } = await import('./commands')
  primeWorld()
  return { world, stepWorld, applyCommand }
}

describe('operator commands', () => {
  let ctx: Awaited<ReturnType<typeof fresh>>
  beforeEach(async () => {
    ctx = await fresh()
  })

  it('closes and reopens a bay, logging each change once', () => {
    const { world, applyCommand } = ctx
    const dock = world.docks[0]
    const before = world.events[0]?.id ?? 0

    expect(applyCommand({ type: 'dock.setClosed', dockId: dock.id, closed: true })).toEqual({ ok: true })
    expect(dock.closed).toBe(true)
    expect(world.events[0].code).toBe('dock.closed')
    expect(world.events[0].id).toBe(before + 1)

    // Asking again for the state that already holds is accepted and changes nothing.
    expect(applyCommand({ type: 'dock.setClosed', dockId: dock.id, closed: true })).toEqual({ ok: true })
    expect(world.events[0].id).toBe(before + 1)

    expect(applyCommand({ type: 'dock.setClosed', dockId: dock.id, closed: false })).toEqual({ ok: true })
    expect(dock.closed).toBe(false)
    expect(world.events[0].code).toBe('dock.reopened')
  })

  // A command that got no answer may have been carried out, and the operator is told to try again: that must do no harm.
  // A second truck.departNow is refused (below, 'sends a part-worked truck away').
  it('carries out a command sent twice only once', () => {
    const { world, applyCommand } = ctx
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    const forklift = world.forklifts.find((f) => f.truckId)!
    for (const command of [
      { type: 'truck.setHeld', truckId: truck.id, held: true },
      { type: 'forklift.setResting', forkliftId: forklift.id, resting: true },
    ] as const) {
      expect(applyCommand(command)).toEqual({ ok: true })
      const logged = world.events[0].id
      const state = JSON.stringify([truck, forklift])
      expect(applyCommand(command)).toEqual({ ok: true })
      expect(world.events[0].id, command.type).toBe(logged)
      expect(JSON.stringify([truck, forklift]), command.type).toBe(state)
    }
  })

  it('refuses what does not exist', () => {
    const { applyCommand } = ctx
    expect(applyCommand({ type: 'dock.setClosed', dockId: 'WH-99:Bay 9', closed: true })).toEqual({ ok: false, reason: 'not_found' })
    expect(applyCommand({ type: 'truck.setHeld', truckId: 'TRK-0000', held: true })).toEqual({ ok: false, reason: 'not_found' })
    expect(applyCommand({ type: 'truck.departNow', truckId: 'TRK-0000' })).toEqual({ ok: false, reason: 'not_found' })
    expect(applyCommand({ type: 'forklift.setResting', forkliftId: 'FL-99', resting: true })).toEqual({ ok: false, reason: 'not_found' })
  })

  it('refuses malformed requests', () => {
    const { world, applyCommand } = ctx
    const send = applyCommand as (c: unknown) => ReturnType<typeof applyCommand>
    expect(send({ type: 'warp.drive' })).toEqual({ ok: false, reason: 'invalid' })
    expect(send(null)).toEqual({ ok: false, reason: 'invalid' })
    expect(send({ type: 'dock.setClosed', dockId: world.docks[0].id, closed: 'yes' })).toEqual({ ok: false, reason: 'invalid' })
    // A missing or wrong-typed id is malformed, not "no longer on site".
    for (const bad of [{ type: 'dock.setClosed', closed: true }, { type: 'dock.setClosed', dockId: 7, closed: true }, { type: 'truck.setHeld', truckId: ['TRK-1'], held: true }, { type: 'truck.departNow' }, { type: 'forklift.setResting', forkliftId: null, resting: true }])
      expect(send(bad), JSON.stringify(bad)).toEqual({ ok: false, reason: 'invalid' })
    // And a wrong-typed value is malformed even when the id names nothing.
    expect(send({ type: 'forklift.setResting', forkliftId: 'FL-99', resting: 'yes' })).toEqual({ ok: false, reason: 'invalid' })
  })

  it('holds only a truck that has not passed the gate', () => {
    const { world, applyCommand } = ctx
    const docked = world.trucks.find((t) => t.phase === 'working')!
    expect(applyCommand({ type: 'truck.setHeld', truckId: docked.id, held: true })).toEqual({ ok: false, reason: 'invalid_state' })

    const inbound = world.trucks.find((t) => t.phase === 'enroute')!
    expect(applyCommand({ type: 'truck.setHeld', truckId: inbound.id, held: true })).toEqual({ ok: true })
    expect(inbound.held).toBe(true)
  })

  it('a held truck waits at the gate until released', () => {
    const { world, stepWorld, applyCommand } = ctx
    const truck = world.trucks.find((t) => t.phase === 'enroute')!
    applyCommand({ type: 'truck.setHeld', truckId: truck.id, held: true })
    for (let i = 0; i < 1200; i++) stepWorld(0.1)
    expect(truck.phase).toBe('gate')

    applyCommand({ type: 'truck.setHeld', truckId: truck.id, held: false })
    for (let i = 0; i < 600 && truck.phase === 'gate'; i++) stepWorld(0.1)
    expect(truck.phase).not.toBe('gate')
  })

  it('sends a part-worked truck away with what it has', () => {
    const { world, stepWorld, applyCommand } = ctx
    const truck = world.trucks.find((t) => t.phase === 'working' && t.done > 0 && t.done < t.total)!
    const done = truck.done
    expect(applyCommand({ type: 'truck.departNow', truckId: truck.id })).toEqual({ ok: true })
    expect(truck.total).toBe(done)
    // Nothing left to do: a second request no longer applies.
    expect(applyCommand({ type: 'truck.departNow', truckId: truck.id })).toEqual({ ok: false, reason: 'invalid_state' })

    const id = truck.id
    for (let i = 0; i < 900 && truck.id === id && truck.phase === 'working'; i++) stepWorld(0.1)
    expect(truck.id !== id || truck.phase !== 'working').toBe(true)
  })

  it('stands a working forklift down and hands its truck to another', () => {
    const { world, stepWorld, applyCommand } = ctx
    const forklift = world.forklifts.find((f) => f.truckId)!
    const truckId = forklift.truckId!
    expect(applyCommand({ type: 'forklift.setResting', forkliftId: forklift.id, resting: true })).toEqual({ ok: true })
    expect(forklift.truckId).toBeNull()
    expect(forklift.state).toBe('toCharger')

    for (let i = 0; i < 300; i++) stepWorld(0.1)
    const truck = world.trucks.find((t) => t.id === truckId)
    if (truck && truck.phase === 'working' && truck.done < truck.total) {
      const helper = world.forklifts.find((f) => f.truckId === truckId)
      expect(helper).toBeDefined()
      expect(helper!.id).not.toBe(forklift.id)
    }
  })
})
