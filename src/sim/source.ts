import type { Command, CommandResult, Feed, Sequenced } from '../protocol/contract'
import { applyCommand } from './commands'
import { applyMessage, applySnapshot } from './remote'
import { primeWorld, stepWorld } from './simulation'
import { world } from './world'

/**
 * Where the world's state comes from.
 *
 * Everything on screen — the 3D scene and every panel — only ever *reads* the
 * `world` object in `./world`. A source is the one thing that *writes* it:
 *
 *   - `start()` runs once before the first frame.
 *   - `step(dt)` runs every frame and moves the world on by `dt` seconds.
 *   - `command(c)` carries an operator action to whoever is in charge and
 *     resolves with whether it was accepted.
 *
 * Two sources ship: `demoSource`, where the built-in simulation decides
 * everything, and `createLiveSource(feed)`, where a backend decides and the
 * simulation only animates (see `protocol/contract.ts` for what it must send).
 */
export interface WorldSource {
  readonly name: string
  /** True when a backend owns time, so pause and fast-forward do not apply. */
  readonly live: boolean
  start(): void
  step(dt: number): void
  command(c: Command): Promise<CommandResult>
  /** Stops listening to a backend. The demo has nothing to stop. */
  stop?(): void
  /** Takes the backend's whole state again, after the view has been away. */
  resync?(): void
}

/** Built-in simulation: trucks, forklifts and stock evolve on their own. */
export const demoSource: WorldSource = {
  name: 'demo',
  live: false,
  start: primeWorld,
  step: stepWorld,
  command: (c) => Promise.resolve(applyCommand(c)),
}

/** Waits before asking again for a snapshot that failed while the stream stayed up: doubling from the first to the last. */
export const RESYNC_MS = { first: 1000, max: 30_000 }
/** Most stream messages held back while a snapshot loads. Past this the snapshot is asked for again. */
export const MAX_BACKLOG = 5000

/**
 * Follows a backend through a feed, resynchronising from a snapshot whenever
 * the link comes up.
 *
 * Each snapshot request is numbered, and only the answer to the latest one is
 * applied: an older snapshot that arrives late never overwrites a newer one,
 * and one that arrives after the link went down does not claim it is up. A
 * snapshot that fails is asked for again while the stream stays up.
 */
export function createLiveSource(feed: Feed): WorldSource {
  let up = false
  let synced = false
  let loading = false
  let seq = 0
  let generation = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let wait = RESYNC_MS.first
  const backlog: Sequenced[] = []

  const receive = (m: Sequenced) => {
    if (!synced) {
      // Without a snapshot on its way, the next one will cover this message anyway.
      if (!loading) return
      backlog.push(m)
      // A snapshot this slow is out of date by the time it lands: ask again rather than hold everything.
      if (backlog.length > MAX_BACKLOG) sync()
      return
    }
    if (m.seq <= seq) return
    seq = m.seq
    applyMessage(m)
  }

  /** Forgets any snapshot on its way and any retry waiting. */
  const settle = () => {
    generation++
    clearTimeout(retry)
    retry = undefined
    synced = false
    loading = false
  }

  const sync = () => {
    settle()
    const mine = generation
    loading = true
    // Whatever arrived before this snapshot was asked for is in it, or belongs to an earlier connection
    // (a backend that restarted numbers from the start again).
    backlog.length = 0
    // A snapshot that never came and one that came but could not be used (a backend that left out a
    // part) are the same failure: the view says it is offline and asks again later.
    const fail = (error: unknown) => {
      if (mine !== generation) return
      console.error('[waretrack] could not take the backend’s state; asking again', error)
      loading = false
      synced = false
      world.link = 'offline'
      retry = setTimeout(() => {
        if (mine === generation && up) sync()
      }, wait)
      wait = Math.min(wait * 2, RESYNC_MS.max)
    }
    feed
      .snapshot()
      .then((snapshot) => {
        if (mine !== generation) return
        applySnapshot(snapshot)
        seq = snapshot.seq
        loading = false
        synced = true
        wait = RESYNC_MS.first
        for (const m of backlog.splice(0)) receive(m)
        world.link = 'live'
      })
      .catch(fail)
  }

  let unsubscribe: (() => void) | undefined

  return {
    name: 'live',
    live: true,
    start() {
      world.authority = 'remote'
      world.link = 'connecting'
      try {
        unsubscribe = feed.subscribe(receive, (isUp) => {
          up = isUp
          if (isUp) return sync()
          settle()
          world.link = 'offline'
        })
      } catch (error) {
        console.error('[waretrack] could not connect to the backend', error)
        world.link = 'offline'
      }
    },
    stop() {
      unsubscribe?.()
      unsubscribe = undefined
      up = false
      settle()
    },
    // Only while the stream is up: otherwise its coming back takes the snapshot.
    resync: () => {
      if (up) sync()
    },
    step: stepWorld,
    // The change itself comes back on the stream; this only says whether it was accepted.
    command: (c) => feed.send(c).catch((): CommandResult => ({ ok: false, reason: 'network' })),
  }
}

let active: WorldSource = demoSource

export const worldSource = () => active

/** Choose the source before the app mounts (see `main.tsx`). */
export function setWorldSource(source: WorldSource) {
  active = source
}
