import { expectedAt, weekdayOf, WEEK_HOURS, type Habit, type UsualFile } from '../src/twin/usual.ts'

/** A reading of one thing's figure: `at` is what a clock there showed, `2026-12-31T12:49`. */
export interface Past {
  id: string
  at: string
  value: number
}

const HOUR = 3_600_000
const WEEK = WEEK_HOURS * HOUR
/** A reading counts for the hour it is this close to. */
const NEAR = 15 * 60_000
/** Hours ahead whose error is told, weeks that are kept back to measure it, and weeks what is usual is made of. */
const AHEAD = 4
const KEPT_BACK = 13
const WEEKS = 52
/** The hours of the day it is measured in: at night little changes, and the error would look better than it is. */
const DAYTIME = [7, 22] as const
/** Fewest readings an hour of the week needs. */
const FEWEST = 4

const quantile = (list: number[], share: number) => {
  const sorted = list.toSorted((a, b) => a - b)
  const at = (sorted.length - 1) * share
  const low = Math.floor(at)
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low)
}
const tidy = (n: number) => Math.round(n * 10) / 10
/** Hours since a Monday 0:00, as clocks there show them. */
const hourOf = (t: number) => Math.round((t % WEEK) / HOUR + 72) % WEEK_HOURS

/** The reading closest to each full hour. */
function hourly(past: readonly { t: number; value: number }[]): Map<number, number> {
  const best = new Map<number, { off: number; value: number }>()
  for (const { t, value } of past) {
    const hour = Math.round(t / HOUR) * HOUR
    const off = Math.abs(t - hour)
    if (off <= NEAR && off < (best.get(hour)?.off ?? Infinity)) best.set(hour, { off, value })
  }
  return new Map([...best].map(([t, { value }]) => [t, value]))
}

/** The middle of what each hour of the week was, in the weeks before a moment; null where an hour has too few. */
function hoursBefore(readings: ReadonlyMap<number, number>, end: number): number[] | null {
  const by: number[][] = Array.from({ length: WEEK_HOURS }, () => [])
  for (const [t, value] of readings) if (t < end && t >= end - WEEKS * WEEK) by[hourOf(t)].push(value)
  return by.some((list) => list.length < FEWEST) ? null : by.map((list) => tidy(quantile(list, 0.5)))
}

export interface Tried {
  hours: number
  /** The mean error, and that of saying it stays as it is. */
  off: number
  still: number
  within: number
}

/**
 * What is usual, from the last year of readings; and how far off it was in the last weeks, foretold with what was known
 * before these. Readings below `least` are the counter's faults, not figures.
 */
export function habitOf(past: readonly Past[], least = -Infinity): { habit: Habit; tried: Tried[] } | { problem: string } {
  const good = past.flatMap(({ at, value }) => {
    const t = Date.parse(`${at.slice(0, 16)}Z`)
    return Number.isFinite(t) && Number.isFinite(value) && value >= least ? [{ t, value }] : []
  })
  const readings = hourly(good)
  if (!readings.size) return { problem: 'no readings' }
  let end = 0
  for (const t of readings.keys()) end = Math.max(end, t + 1)
  const [hours, before] = [hoursBefore(readings, end), hoursBefore(readings, end - KEPT_BACK * WEEK)]
  if (!hours || !before) return { problem: `an hour of the week has fewer than ${FEWEST} readings, with the last ${KEPT_BACK} weeks or without them` }
  const kept = [...readings].filter(([t]) => t >= end - WEEKS * WEEK).map(([, value]) => value)
  const range = [quantile(kept, 0.001), quantile(kept, 0.999)].map(tidy) as [number, number]
  const trial: Habit = { hours: before, within: [0], range }
  const tried = Array.from({ length: AHEAD }, (_, i) => {
    const errors: number[] = []
    let still = 0
    for (const [t, value] of readings) {
      const then = readings.get(t + (i + 1) * HOUR)
      const hour = new Date(t + (i + 1) * HOUR).getUTCHours()
      if (t < end - KEPT_BACK * WEEK || then === undefined || hour < DAYTIME[0] || hour > DAYTIME[1]) continue
      const at = new Date(t)
      errors.push(Math.abs(expectedAt(trial, weekdayOf(at.toISOString().slice(0, 10)), at.getUTCHours() * 60, value, (i + 1) * 60) - then))
      still += Math.abs(value - then)
    }
    const count = Math.max(1, errors.length)
    return { hours: i + 1, off: errors.reduce((a, b) => a + b, 0) / count, still: still / count, within: errors.length ? quantile(errors, 0.8) : NaN }
  })
  if (tried.some(({ within }) => !Number.isFinite(within))) return { problem: 'too few readings in a row to try it on' }
  return { habit: { hours, within: tried.map(({ within }) => tidy(within)), range }, tried }
}

/** The file a model names in `usual`. Lines are kept short of a number each, so that a change of it can be read. */
export const written = (file: UsualFile) => `${JSON.stringify(file, null, 1).replace(/\n\s+(?=-?[\d.]+,?\n)|(?<=[\d.])\n\s+(?=\])/g, '')}\n`

