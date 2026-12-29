import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Command, CommandResult, Feed, Sequenced, Snapshot } from '../protocol/contract'

/**
 * A backend and a client in one process. The simulation modules are
 * singletons, so each side loads its own copy: the "server" runs the reference
 * backend, the "client" follows it through a feed exactly as a browser would.
 */
async function pair() {
  vi.resetModules()
  const { createMockBackend } = await import('../backend/mockBackend')
  const backend = createMockBackend()
  const serverWorld = (await import('./world')).world

  vi.resetModules()
  const { world } = await import('./world')
  const { createLiveSource } = await import('./source')

  let onMessage: (m: Sequenced) => void = () => {}
  let onLink: ((up: boolean) => void) | undefined
  let snapshotGate: Promise<void> = Promise.resolve()
  const sent: Command[] = []
  const wire = {
    up: true,
    failSends: false,
    /** Makes the next snapshot wait until released, to open a window for messages to arrive first. */
    holdSnapshot() {
      let release = () => {}
      snapshotGate = new Promise((resolve) => (release = resolve))
      return release
    },
  }

  const feed: Feed = {
    async snapshot(): Promise<Snapshot> {
      const taken = structuredClone(backend.snapshot())
      await snapshotGate
      return taken
    },
    subscribe(message, link) {
      onMessage = message
      onLink = link
      queueMicrotask(() => link?.(true))
      return () => {
        onMessage = () => {}
      }
    },
    async send(command): Promise<CommandResult> {
      if (wire.failSends) throw new Error('offline')
      sent.push(command)
      return backend.command(command)
    },
  }

  const source = createLiveSource(feed)
  /** Delivers whatever the backend has published since the last call. */
  const pump = () => {
    if (!wire.up) return backend.poll().length
    const messages = structuredClone(backend.poll())
    for (const m of messages) onMessage(m)
    return messages.length
  }
  /** Runs both sides for `seconds`, publishing four times a second as the reference server does. */
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) {
      backend.step(0.1)
      source.step(0.1)
      if (i % 3 === 2) pump()
    }
    pump()
  }
  const link = (up: boolean) => {
    wire.up = up
    onLink?.(up)
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  return { backend, serverWorld, world, source, feed, wire, pump, run, link, settle, sent }
}

const active = (w: { trucks: { id: string; phase: string }[] }) => w.trucks.filter((t) => t.phase !== 'scheduled' && t.phase !== 'departing')

describe('live source', () => {
  it('takes the backend’s state on connect', async () => {
    const { world, serverWorld, source, settle } = await pair()
    source.start()
    expect(world.authority).toBe('remote')
    expect(world.link).toBe('connecting')
    await settle()
    expect(world.link).toBe('live')

    expect(world.clock).toBeCloseTo(serverWorld.clock, 5)
    for (const truck of active(serverWorld)) {
      const mine = world.trucks.find((t) => t.id === truck.id)
      expect(mine, truck.id).toBeDefined()
      expect(mine!.dockId).toBe(serverWorld.trucks.find((t) => t.id === truck.id)!.dockId)
    }
    // Every bay names the same truck on both sides.
    for (const d of serverWorld.docks) {
      const serverTruck = serverWorld.trucks.find((t) => t.id === d.truckId && t.phase !== 'departing')
      if (serverTruck) expect(world.docks.find((k) => k.id === d.id)!.truckId).toBe(d.truckId)
    }
  })

  it('follows the backend through arrivals, bay work and departures', async () => {
    const { world, serverWorld, source, run, settle } = await pair()
    source.start()
    await settle()

    for (let minute = 0; minute < 40; minute++) {
      run(5)
      expect(Math.abs(world.clock - serverWorld.clock)).toBeLessThan(1.5)
      for (const s of active(serverWorld)) {
        const truck = serverWorld.trucks.find((t) => t.id === s.id)!
        const mine = world.trucks.find((t) => t.id === s.id)
        // A truck the client has not seated yet is waiting for its bay to clear.
        if (!mine) continue
        expect(mine.done).toBe(truck.done)
        expect(mine.total).toBe(truck.total)
        expect(mine.held).toBe(truck.held)
        expect([mine.planned, mine.delayReason]).toEqual([truck.planned, truck.delayReason])
        // What is drawn never runs ahead of what the backend has confirmed.
        expect(mine.moved).toBeLessThanOrEqual(mine.done)
      }
      for (const f of serverWorld.forklifts) {
        const mine = world.forklifts.find((k) => k.id === f.id)!
        expect(Math.abs(mine.battery - f.battery)).toBeLessThanOrEqual(1.5)
      }
      for (const [id, site] of Object.entries(serverWorld.sites)) {
        expect(world.sites[id as keyof typeof world.sites].stock).toBe(site.stock)
      }
    }
    // The feed carries the same entries on both sides, newest first.
    expect(world.events.slice(0, 5).map((e) => e.id)).toEqual(serverWorld.events.slice(0, 5).map((e) => e.id))
  })

  it('ignores messages that a snapshot already covers, and replays ones that arrived while it loaded', async () => {
    const { world, backend, source, wire, pump, settle } = await pair()
    const release = wire.holdSnapshot()
    source.start()
    await settle()
    expect(world.link).toBe('connecting')

    // Published after the snapshot was taken but delivered before it was applied.
    const dock = world.docks[0]
    backend.command({ type: 'dock.setClosed', dockId: dock.id, closed: true })
    expect(pump()).toBeGreaterThan(0)
    expect(dock.closed).toBe(false)

    release()
    await settle()
    expect(world.link).toBe('live')
    expect(dock.closed).toBe(true)
    expect(world.events[0].code).toBe('dock.closed')
    expect(world.events.filter((e) => e.code === 'dock.closed').length).toBe(1)
  })

  it('applies a repeated message once', async () => {
    const { world, backend, source, feed, settle } = await pair()
    let deliver: (m: Sequenced) => void = () => {}
    const subscribe = feed.subscribe
    feed.subscribe = (message, link) => {
      deliver = message
      return subscribe(message, link)
    }
    source.start()
    await settle()

    backend.command({ type: 'dock.setClosed', dockId: world.docks[1].id, closed: true })
    const messages = structuredClone(backend.poll())
    for (const m of messages) deliver(m)
    for (const m of messages) deliver(m)
    expect(world.docks[1].closed).toBe(true)
    expect(world.events.filter((e) => e.code === 'dock.closed').length).toBe(1)
  })

  it('resynchronises after the link drops', async () => {
    const { world, serverWorld, backend, source, run, link, settle } = await pair()
    source.start()
    await settle()
    run(10)

    link(false)
    expect(world.link).toBe('offline')
    // The backend carries on without us; these messages are lost for good.
    const dock = world.docks[2]
    backend.command({ type: 'dock.setClosed', dockId: dock.id, closed: true })
    run(120)
    expect(dock.closed).toBe(false)

    link(true)
    await settle()
    expect(world.link).toBe('live')
    expect(dock.closed).toBe(true)
    expect(world.clock).toBeCloseTo(serverWorld.clock, 5)
    for (const s of active(serverWorld)) {
      const truck = serverWorld.trucks.find((t) => t.id === s.id)!
      const mine = world.trucks.find((t) => t.id === s.id)
      expect(mine, s.id).toBeDefined()
      expect(mine!.done).toBe(truck.done)
    }

    // And it keeps following afterwards.
    run(30)
    expect(Math.abs(world.clock - serverWorld.clock)).toBeLessThan(1.5)
  })

  it('reports whether a command was accepted, and changes nothing locally', async () => {
    const { world, source, wire, pump, settle, sent } = await pair()
    source.start()
    await settle()
    const dock = world.docks[0]

    await expect(source.command({ type: 'dock.setClosed', dockId: dock.id, closed: true })).resolves.toEqual({ ok: true })
    expect(sent).toHaveLength(1)
    // Accepted is not done: the change only shows once the backend publishes it.
    expect(dock.closed).toBe(false)
    pump()
    expect(dock.closed).toBe(true)

    await expect(source.command({ type: 'truck.departNow', truckId: 'TRK-0000' })).resolves.toEqual({ ok: false, reason: 'not_found' })

    wire.failSends = true
    await expect(source.command({ type: 'dock.setClosed', dockId: dock.id, closed: false })).resolves.toEqual({ ok: false, reason: 'network' })
    expect(dock.closed).toBe(true)
  })
})

/**
 * A feed whose every snapshot request waits until the test answers it, so
 * requests can be made to overlap, fail or arrive late.
 */
async function manual() {
  vi.resetModules()
  const { createMockBackend } = await import('../backend/mockBackend')
  const backend = createMockBackend()
  vi.resetModules()
  const { world } = await import('./world')
  const { createLiveSource } = await import('./source')
  const { MAX_BACKLOG, RESYNC_MS } = await import('../../../twin/follow')

  const asked: { resolve: (s: Snapshot) => void; reject: (e: Error) => void }[] = []
  let deliver: (m: Sequenced) => void = () => {}
  let onLink: (up: boolean) => void = () => {}
  const feed: Feed = {
    snapshot: () => new Promise<Snapshot>((resolve, reject) => asked.push({ resolve, reject })),
    subscribe(message, link) {
      deliver = message
      onLink = link ?? (() => {})
      return () => {}
    },
    send: async (command) => backend.command(command),
  }
  const source = createLiveSource(feed)
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  /** The backend's state now, as a snapshot would carry it. */
  const take = () => structuredClone(backend.snapshot())
  return { backend, world, source, asked, take, settle, MAX_BACKLOG, RESYNC_MS, deliver: (m: Sequenced) => deliver(m), link: (up: boolean) => onLink(up) }
}

describe('live source recovery', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks again for a snapshot that failed, waiting longer each time, while the stream is up', async () => {
    vi.useFakeTimers()
    const { world, source, asked, take, link, RESYNC_MS } = await manual()
    source.start()
    link(true)
    expect(asked).toHaveLength(1)
    asked[0].reject(new Error('503'))
    await vi.advanceTimersByTimeAsync(0)
    expect(world.link).toBe('offline')

    await vi.advanceTimersByTimeAsync(RESYNC_MS.first - 1)
    expect(asked).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(asked).toHaveLength(2)
    asked[1].reject(new Error('503'))
    await vi.advanceTimersByTimeAsync(RESYNC_MS.first * 2 - 1)
    expect(asked).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(asked).toHaveLength(3)

    asked[2].resolve(take())
    await vi.advanceTimersByTimeAsync(0)
    expect(world.link).toBe('live')
  })

  it('treats a snapshot it cannot use as a failed one: offline, then asks again', async () => {
    vi.useFakeTimers()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    // Node's process, without pulling Node's types into the app's tests.
    const node = (globalThis as unknown as { process: { on(e: string, f: (r: unknown) => void): void; off(e: string, f: (r: unknown) => void): void } }).process
    node.on('unhandledRejection', onUnhandled)
    try {
      const { world, source, asked, take, link, RESYNC_MS } = await manual()
      source.start()
      link(true)
      // A backend that left a part out.
      const broken = take() as Partial<Snapshot>
      delete broken.events
      asked[0].resolve(broken as Snapshot)
      await vi.advanceTimersByTimeAsync(0)
      expect(world.link).toBe('offline')
      expect(errors).toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(RESYNC_MS.first)
      expect(asked).toHaveLength(2)
      asked[1].resolve(take())
      await vi.advanceTimersByTimeAsync(0)
      expect(world.link).toBe('live')
      expect(unhandled).toEqual([])
    } finally {
      node.off('unhandledRejection', onUnhandled)
      errors.mockRestore()
    }
  })

  it('stops asking once the stream is down, and starts again when it is back', async () => {
    vi.useFakeTimers()
    const { world, source, asked, take, link } = await manual()
    source.start()
    link(true)
    asked[0].reject(new Error('503'))
    await vi.advanceTimersByTimeAsync(0)
    link(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toHaveLength(1)
    link(true)
    expect(asked).toHaveLength(2)
    asked[1].resolve(take())
    await vi.advanceTimersByTimeAsync(0)
    expect(world.link).toBe('live')
  })

  it('never lets an older snapshot overwrite a newer one', async () => {
    const { world, backend, source, asked, take, link, settle } = await manual()
    source.start()
    link(true)
    const older = take()
    for (let i = 0; i < 600; i++) backend.step(0.1)
    backend.poll()
    // The view comes back on screen and asks again before the first answer is in.
    source.resync?.()
    const newer = take()
    expect(newer.clock).toBeGreaterThan(older.clock)

    asked[1].resolve(newer)
    await settle()
    asked[0].resolve(older)
    await settle()
    expect(world.clock).toBeCloseTo(newer.clock, 5)
    expect(world.link).toBe('live')
  })

  it('does not call a dropped link live when a snapshot asked for before the drop arrives', async () => {
    const { world, source, asked, take, link, settle } = await manual()
    source.start()
    link(true)
    link(false)
    asked[0].resolve(take())
    await settle()
    expect(world.link).toBe('offline')
  })

  it('starts each snapshot with nothing held back, so a backend that restarted its numbering is followed', async () => {
    const { world, source, asked, take, link, deliver, settle } = await manual()
    source.start()
    link(true)
    // From before the restart: numbered far ahead of anything the restarted backend will send.
    deliver({ type: 'clock', clock: 900, seq: 5000 })
    link(false)
    link(true)
    const fresh = { ...take(), seq: 10, clock: 600 }
    asked[1].resolve(fresh)
    await settle()
    expect(world.clock).toBe(600)
    deliver({ type: 'clock', clock: 601, seq: 11 })
    expect(world.clock).toBe(601)
    // The answer to the request from before the restart changes nothing.
    asked[0].resolve({ ...take(), seq: 4999, clock: 899 })
    await settle()
    expect(world.clock).toBe(601)
  })

  it('holds back a bounded number of messages while a snapshot loads', async () => {
    const { world, source, asked, take, link, deliver, settle, MAX_BACKLOG } = await manual()
    source.start()
    link(true)
    for (let i = 1; i <= MAX_BACKLOG + 1; i++) deliver({ type: 'clock', clock: 600 + i / 1000, seq: i })
    // Too many to replay: the snapshot is asked for again, and the first answer no longer counts.
    expect(asked).toHaveLength(2)
    asked[0].resolve(take())
    await settle()
    expect(world.link).not.toBe('live')
    asked[1].resolve({ ...take(), seq: MAX_BACKLOG + 1, clock: 700 })
    await settle()
    expect(world.link).toBe('live')
    expect(world.clock).toBe(700)
  })
})

describe('reference backend', () => {
  it('numbers its messages without gaps and publishes whole entities', async () => {
    const { backend } = await pair()
    let last = backend.snapshot().seq
    for (let i = 0; i < 600; i++) {
      backend.step(0.1)
      if (i % 3) continue
      for (const m of backend.poll()) {
        expect(m.seq).toBe(last + 1)
        last = m.seq
        if (m.type === 'truck') {
          expect(m.truck).toMatchObject({ id: expect.any(String), dockId: expect.any(String), status: expect.any(String), palletsDone: expect.any(Number), palletsTotal: expect.any(Number) })
          // Business state only: nothing about where the truck is in the yard.
          expect(m.truck).not.toHaveProperty('x')
          expect(m.truck).not.toHaveProperty('legs')
        }
      }
    }
    expect(backend.snapshot().seq).toBe(last)
    expect(last).toBeGreaterThan(20)
  })

  it('leaves departed trucks out of a snapshot', async () => {
    const { backend } = await pair()
    for (let i = 0; i < 3000; i++) backend.step(0.1)
    const snapshot = backend.snapshot()
    expect(snapshot.version).toBe('v1')
    expect(snapshot.trucks.every((t) => t.status !== 'departed')).toBe(true)
    // One live visit per bay.
    expect(new Set(snapshot.trucks.map((t) => t.dockId)).size).toBe(snapshot.trucks.length)
  })
})
