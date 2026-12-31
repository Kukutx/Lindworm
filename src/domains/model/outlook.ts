import { clockAt } from '../../twin/sun'
import { expectedAt, readUsual, usualAt, weekdayOf, type Habit } from '../../twin/usual'
import type { Entity } from '../../twin/state'
import type { Twin } from './twin'

const DAY_MIN = 1440
/** How long the file of what is usual may take. */
const PATIENCE_MS = 20_000
/** Minutes the twin's clock may be ahead of this machine's before it is taken to show the day before, in a replay. */
const SKEW_MIN = 60

/** What a figure usually is at this hour of this day of the week, and what it will be if it goes on as it usually does. */
export interface Outlook {
  habit: Habit
  /** Days since Monday, and minutes since midnight. */
  weekday: number
  minutes: number
  usually: number
  /** Hour by hour from now on; it was off by less than `within` eight times in ten. None from a reading of before the link was lost. */
  ahead: { hours: number; value: number; within: number }[]
}

export function outlookOf(twin: Twin, entity: Entity, name: string, now = Date.now()): Outlook | null {
  const habit = twin.usual?.get(`${entity.id}.${name}`)
  const value = entity.properties[name]
  if (!habit || typeof value !== 'number') return null
  const { geo } = twin.model
  const here = new Date(now)
  const today = geo ? clockAt(now, geo.zone, geo.at) : { date: new Date(now - here.getTimezoneOffset() * 60_000).toISOString().slice(0, 10), minutes: here.getHours() * 60 + here.getMinutes() }
  const minutes = ((twin.state.clock % DAY_MIN) + DAY_MIN) % DAY_MIN
  const weekday = (weekdayOf(today.date) + (minutes > today.minutes + SKEW_MIN ? 6 : 0)) % 7
  return {
    habit,
    weekday,
    minutes,
    usually: usualAt(habit, weekday, minutes),
    ahead: twin.link === 'offline' ? [] : habit.within.map((within, i) => ({ hours: i + 1, value: expectedAt(habit, weekday, minutes, value, (i + 1) * 60), within })),
  }
}

/** Fetches what is usual; without it the twin shows what it did before. */
export async function learn(twin: Twin) {
  const { usual } = twin.model
  if (!usual) return
  try {
    const res = await fetch(usual, { signal: AbortSignal.timeout(PATIENCE_MS) })
    if (!res.ok) throw new Error(`it answered ${res.status}`)
    twin.usual = readUsual(await res.json())
  } catch (error) {
    console.error(`[lindworm] what is usual (${usual}) cannot be used, so it is not told: ${(error as Error).message}`)
  }
}
