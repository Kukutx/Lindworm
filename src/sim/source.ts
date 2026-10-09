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

/** Follows a backend through a feed, resynchronising from a snapshot whenever the link comes up. */
export function createLiveSource(feed: Feed): WorldSource {
  let synced = false
  let seq = 0
  const backlog: Sequenced[] = []

  const receive = (m: Sequenced) => {
    if (!synced) return void backlog.push(m)
    if (m.seq <= seq) return
    seq = m.seq
    applyMessage(m)
  }
  const sync = () => {
    synced = false
    feed
      .snapshot()
      .then((snapshot) => {
        applySnapshot(snapshot)
        seq = snapshot.seq
        synced = true
        for (const m of backlog.splice(0)) receive(m)
        world.link = 'live'
      })
      .catch(() => {
        world.link = 'offline'
      })
  }

  let unsubscribe: (() => void) | undefined

  return {
    name: 'live',
    live: true,
    start() {
      world.authority = 'remote'
      world.link = 'connecting'
      unsubscribe = feed.subscribe(receive, (up) => {
        if (up) sync()
        else world.link = 'offline'
      })
    },
    stop() {
      unsubscribe?.()
      unsubscribe = undefined
    },
    resync: sync,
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
