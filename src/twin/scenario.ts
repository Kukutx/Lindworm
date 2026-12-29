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

/** The steps of a comparison, one reading of one run at a time, so whoever runs it can let others in between. */
export function* steps({ start, minutes, readings = 24, runs = 1 }: Question): Generator<number, Comparison> {
  const at = Array.from({ length: readings + 1 }, (_, i) => (minutes * i) / readings)
  const sums = { baseline: {} as Record<string, number[]>, scenario: {} as Record<string, number[]> }
  const all = runs * 2 * at.length
  let done = 0
  for (let luck = 0; luck < runs; luck++) {
    for (const side of ['baseline', 'scenario'] as const) {
      const run = start(side === 'scenario', luck)
      for (let i = 0; i < at.length; i++) {
        if (i) run.step(at[i] - at[i - 1])
        for (const [key, value] of Object.entries(run.read())) (sums[side][key] ??= new Array<number>(at.length).fill(0))[i] += value / runs
        yield ++done / all
      }
    }
  }
  return { minutes: at, ...sums, runs }
}

/** The whole comparison at once. */
export function compare(question: Question): Comparison {
  const work = steps(question)
  for (;;) {
    const { done, value } = work.next()
    if (done) return value
  }
}

/** The comparison in slices of a few milliseconds, so a page goes on drawing meanwhile. `still` says whether it is still wanted. */
export async function compareGently(question: Question, still: () => boolean = () => true, slice = 6): Promise<Comparison | null> {
  const work = steps(question)
  for (;;) {
    const until = performance.now() + slice
    do {
      const { done, value } = work.next()
      if (done) return value
    } while (performance.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (!still()) return null
  }
}
