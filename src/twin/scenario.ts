/**
 * What-if: the same world run forward twice, once as it stands and once with some of its assumptions changed. Where
 * chance has a part in it, several pairs are run, each pair on the same luck, and averaged: the difference is then the
 * change's own and not the dice's.
 */
export interface Run {
  /** Moves this run on by some minutes. */
  step(minutes: number): void
  /** Its figures now, by name. */
  read(): Record<string, number>
}

export interface Comparison {
  /** Minutes from now of each reading. */
  minutes: number[]
  baseline: Record<string, number[]>
  scenario: Record<string, number[]>
  runs: number
}

export interface Question {
  /** A fresh run from now: `changed`, with the assumptions changed; `luck`, which draw of chance it is on. */
  start(changed: boolean, luck: number): Run
  /** How far ahead. */
  minutes: number
  /** Readings taken on the way, after the one now. */
  readings?: number
  runs?: number
}

/** Runs both sides through and reads them on the way. It takes as long as it takes: a page asks a worker for it. */
export function compare({ start, minutes, readings = 24, runs = 1 }: Question): Comparison {
  const at = Array.from({ length: readings + 1 }, (_, i) => (minutes * i) / readings)
  const sums = { baseline: {} as Record<string, number[]>, scenario: {} as Record<string, number[]> }
  for (let luck = 0; luck < runs; luck++) {
    for (const side of ['baseline', 'scenario'] as const) {
      const run = start(side === 'scenario', luck)
      for (let i = 0; i < at.length; i++) {
        if (i) run.step(at[i] - at[i - 1])
        for (const [key, value] of Object.entries(run.read())) (sums[side][key] ??= new Array<number>(at.length).fill(0))[i] += value / runs
      }
    }
  }
  return { minutes: at, ...sums, runs }
}
