import type { Forklift } from '../types'

/**
 * Whose turn it is where forklifts would drive through one another: which waits for which, and who is before each bay. What
 * they do with it is in `simulation.ts`; it is here so that a frame of the yard holds it too.
 */

/**
 * The ground before a bay, between its door and its truck: the forklift at work there crosses the lane again and again, and
 * turns on it. So it is either at work in there or others pass through, never both; those that pass go first once it stands
 * at the door or in the truck.
 */
export interface Crossing {
  work: Forklift | null
  through: Set<Forklift>
  /** Who waits to pass, since when, when they last said so, and how far from the wall they would. */
  asked: Map<Forklift, { since: number; at: number; out: number }>
}
export const crossings = new Map<string, Crossing>()
/** Whom each one lets by, and for how long it has stood for that. */
export const waits = new Map<Forklift, { for: Forklift | null; since: number }>()

export interface TurnsFrame {
  waits: [id: string, other: string | null, since: number][]
  crossings: Record<string, { work: string | null; through: string[]; asked: [id: string, since: number, at: number, out: number][] }>
}

export const turns = {
  clear() {
    crossings.clear()
    waits.clear()
  },
  read: (): TurnsFrame => ({
    waits: [...waits].filter(([, w]) => w.since > 0).map(([f, w]) => [f.id, w.for?.id ?? null, w.since]),
    crossings: Object.fromEntries(
      [...crossings]
        .filter(([, c]) => c.work || c.through.size || c.asked.size)
        .map(([dock, c]) => [dock, { work: c.work?.id ?? null, through: [...c.through].map((f) => f.id), asked: [...c.asked].map(([f, a]) => [f.id, a.since, a.at, a.out]) }]),
    ),
  }),
  /** Puts it back, for these forklifts; a recording from before they waited says nothing of it, and nobody waits yet. */
  write(frame: TurnsFrame | undefined, forklifts: readonly Forklift[]) {
    turns.clear()
    if (!frame) return
    const by = new Map(forklifts.map((f) => [f.id, f]))
    const all = (ids: readonly string[]) => ids.flatMap((id) => by.get(id) ?? [])
    for (const [id, other, since] of frame.waits) for (const f of all([id])) waits.set(f, { for: (other !== null && by.get(other)) || null, since })
    for (const [dock, { work, through, asked }] of Object.entries(frame.crossings))
      crossings.set(dock, {
        work: (work !== null && by.get(work)) || null,
        through: new Set(all(through)),
        asked: new Map(asked.flatMap(([id, since, at, out]) => all([id]).map((f) => [f, { since, at, out }] as const))),
      })
  },
}
