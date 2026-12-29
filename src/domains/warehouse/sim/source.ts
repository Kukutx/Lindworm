import { follow } from '../../../twin/follow'
import type { Command, CommandResult, Feed } from '../protocol/contract'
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
  /** While held, what a backend reports is left alone: the world is showing something else (its past). */
  hold?(on: boolean): void
}

/** Built-in simulation: trucks, forklifts and stock evolve on their own. */
export const demoSource: WorldSource = {
  name: 'demo',
  live: false,
  start: primeWorld,
  step: stepWorld,
  command: (c) => Promise.resolve(applyCommand(c)),
}

/** Follows a backend: takes its whole state, then every change (`src/twin/follow.ts`), while the simulation only animates. */
export function createLiveSource(feed: Feed): WorldSource {
  const link = follow(feed, {
    snapshot: applySnapshot,
    message: applyMessage,
    link: (state) => (world.link = state),
  })
  return {
    name: 'live',
    live: true,
    start() {
      world.authority = 'remote'
      link.start()
    },
    stop: link.stop,
    resync: link.resync,
    hold: link.hold,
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
