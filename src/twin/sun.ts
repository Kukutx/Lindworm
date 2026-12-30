import type { Anchor } from './town'

/**
 * Where the sun stands, for a place on the earth and a moment: the low-precision formulas of the Astronomical Almanac,
 * good to about a hundredth of a degree between 1950 and 2050, with the air's bending of light near the horizon left out.
 */
export interface SunAt {
  /** Degrees above the horizon; below it at night. */
  altitude: number
  /** Degrees clockwise from north. */
  azimuth: number
}

const RAD = Math.PI / 180
const DAY = 86_400_000
/** Noon of the first of January 2000, which these formulas count from. */
const EPOCH = Date.UTC(2000, 0, 1, 12)
const round = (degrees: number) => ((degrees % 360) + 360) % 360

export function sunAt(time: number, [lat, lon]: readonly [number, number]): SunAt {
  const n = (time - EPOCH) / DAY
  const mean = round(280.46 + 0.9856474 * n)
  const anomaly = round(357.528 + 0.9856003 * n) * RAD
  const along = (mean + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const tilt = (23.439 - 0.0000004 * n) * RAD
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along)) / RAD
  const declination = Math.asin(Math.sin(tilt) * Math.sin(along))
  // Greenwich's sidereal time, in degrees, and from it how far past south the sun is here.
  const hour = (round(280.46061837 + 360.98564736629 * n + lon - ascension + 180) - 180) * RAD
  const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const altitude = Math.asin(sin * Math.sin(declination) + cos * Math.cos(declination) * Math.cos(hour)) / RAD
  const azimuth = round(Math.atan2(Math.sin(hour), Math.cos(hour) * sin - Math.tan(declination) * cos) / RAD + 180)
  return { altitude, azimuth }
}

/** The way to the sun on a model's plan, as a vector of length 1: x to the right, y up, z towards the reader. */
export function sunWay({ altitude, azimuth }: SunAt, north = 0): [number, number, number] {
  const [up, flat] = [Math.sin(altitude * RAD), Math.cos(altitude * RAD)]
  const turn = (azimuth - north) * RAD
  return [flat * Math.sin(turn), up, -flat * Math.cos(turn)]
}

/** A day of the year at a place: its date, and how its clocks go. */
export interface Day {
  /** `2026-12-21` */
  date: string
  /** The IANA name of its time zone: `Europe/Rome`. By the sun, without one. */
  zone?: string
}

const formats = new Map<string, Intl.DateTimeFormat>()
/** How far a zone's clocks are ahead of Greenwich at a moment, in ms. */
function ahead(time: number, zone: string): number {
  let format = formats.get(zone)
  if (!format) formats.set(zone, (format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })))
  const part = Object.fromEntries(format.formatToParts(time).map((p) => [p.type, Number(p.value)]))
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - Math.floor(time / 1000) * 1000
}

/** The moment at which the clocks of a place show so many minutes past midnight on a day. */
export function momentOf({ date, zone }: Day, minutes: number, at: readonly [number, number]): number {
  const shown = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000
  if (!zone) return shown - (at[1] / 15) * 3_600_000
  // Twice: the first guess may lie on the other side of the hour the clocks are changed.
  const first = shown - ahead(shown, zone)
  return shown - ahead(first, zone)
}

/** What the clocks of a place show now: its date, and minutes past midnight. */
export function clockAt(time: number, zone: string | undefined, at: readonly [number, number]): { date: string; minutes: number } {
  const shown = new Date(time + (zone ? ahead(time, zone) : (at[1] / 15) * 3_600_000))
  return { date: shown.toISOString().slice(0, 10), minutes: shown.getUTCHours() * 60 + shown.getUTCMinutes() }
}

/** Minutes past midnight at which the sun's upper edge comes up and goes down, bent light included; null where it does not that day. */
export function daylight(day: Day, { at }: Pick<Anchor, 'at'>): { rise: number; set: number } | null {
  const EDGE = -0.833
  const above = (minutes: number) => sunAt(momentOf(day, minutes, at), at).altitude - EDGE
  const cross = (from: number, to: number) => {
    let [a, b] = [from, to]
    const rising = above(b) > above(a)
    for (let i = 0; i < 24; i++) {
      const mid = (a + b) / 2
      if (above(mid) > 0 === rising) b = mid
      else a = mid
    }
    return (a + b) / 2
  }
  const steps = Array.from({ length: 97 }, (_, i) => i * 15)
  const up = steps.findIndex((m, i) => i > 0 && above(steps[i - 1]) <= 0 && above(m) > 0)
  const down = steps.findIndex((m, i) => i > 0 && above(steps[i - 1]) > 0 && above(m) <= 0)
  return up < 0 || down < 0 ? null : { rise: cross(steps[up - 1], steps[up]), set: cross(steps[down - 1], steps[down]) }
}
