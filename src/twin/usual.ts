/**
 * What a figure usually is at an hour of the week, learnt from its own past (`npm run usual`), and what follows from it
 * for the hours ahead: it goes on from where it stands as it usually does from this hour on. That beats both leaving it
 * as it is and following its line on wherever people have habits: `within` says by how much it was still wrong.
 */
export const WEEK_HOURS = 168
const DAY_MIN = 1440
const WEEK_MIN = WEEK_HOURS * 60

export interface Habit {
  /** What it usually is, hour by hour from Monday 0:00. */
  hours: readonly number[]
  /** By how much it was wrong, one hour ahead, two and so on: eight times in ten by less. */
  within: readonly number[]
  /** The least and the most it has been. */
  range: readonly [number, number]
}

/** By what they are of: `{id}.{property}`. */
export type Usual = ReadonlyMap<string, Habit>

export interface UsualFile {
  version: 1
  /** Whose records they are, and the days they are of. */
  credit?: string
  from?: string
  to?: string
  things: Record<string, Record<string, Habit>>
}

const numbers = (list: unknown, least: number, most = least): list is number[] => Array.isArray(list) && list.length >= least && list.length <= most && list.every((n) => typeof n === 'number' && Number.isFinite(n))

export function readUsual(file: unknown): Usual {
  const { version, things } = (file ?? {}) as Partial<UsualFile>
  if (version !== 1 || typeof things !== 'object' || !things) throw new Error('it is no file of npm run usual')
  const out = new Map<string, Habit>()
  for (const [id, figures] of Object.entries(things)) {
    for (const [name, habit] of Object.entries(figures ?? {})) {
      if (!numbers(habit?.hours, WEEK_HOURS) || !numbers(habit.within, 1, 24) || !numbers(habit.range, 2)) throw new Error(`"${name}" of "${id}" needs ${WEEK_HOURS} "hours", "within" and "range"`)
      out.set(`${id}.${name}`, habit)
    }
  }
  return out
}

/** Days since Monday of a date such as `2026-12-31`. */
export const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7

/** What it usually is so many minutes after midnight of a day of the week (Monday is 0), the days after it included. */
export function usualAt({ hours }: Pick<Habit, 'hours'>, weekday: number, minutes: number): number {
  const at = ((((weekday * DAY_MIN + minutes) % WEEK_MIN) + WEEK_MIN) % WEEK_MIN) / 60
  const hour = Math.floor(at)
  return hours[hour] + (hours[(hour + 1) % WEEK_HOURS] - hours[hour]) * (at - hour)
}

/** What it will be so many minutes on if it goes on from `value` as it usually does. */
export function expectedAt(habit: Habit, weekday: number, minutes: number, value: number, ahead: number): number {
  const [least, most] = habit.range
  const goes = usualAt(habit, weekday, minutes + ahead) - usualAt(habit, weekday, minutes)
  // What it is now may lie outside what it has been.
  return Math.min(Math.max(most, value), Math.max(Math.min(least, value), value + goes))
}
