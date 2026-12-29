/**
 * Where a figure is heading: the straight line through its recent readings, and when that line meets a limit. It says
 * so only where the readings bear it out, since a line can be drawn through anything.
 */
export interface Reading {
  /** Minutes on the world's clock. */
  at: number
  value: number
}

export interface Trend {
  /** Change per minute. */
  slope: number
  /** Where the line stands at the last reading. */
  now: number
  /** The readings' usual distance from the line. */
  spread: number
  /** Minutes the readings cover. */
  over: number
}

/** The line that lies closest to the readings; null with fewer than four, or all at one moment. */
export function trendOf(readings: readonly Reading[]): Trend | null {
  const n = readings.length
  if (n < 4) return null
  const last = readings[n - 1].at
  let [sx, sy, sxx, sxy] = [0, 0, 0, 0]
  for (const r of readings) {
    const x = r.at - last
    sx += x
    sy += r.value
    sxx += x * x
    sxy += x * r.value
  }
  const d = n * sxx - sx * sx
  if (d < 1e-9) return null
  const slope = (n * sxy - sx * sy) / d
  const now = (sy - slope * sx) / n
  let squares = 0
  for (const r of readings) squares += (r.value - (now + slope * (r.at - last))) ** 2
  return { slope, now, spread: Math.sqrt(squares / Math.max(1, n - 2)), over: last - readings[0].at }
}

/** How much further than the readings go back a line may be followed. */
const REACH = 6

/**
 * Minutes until the figure meets `limit` if it goes on as it has. Null where it is not heading there, where the way
 * there is longer than the readings can speak for, or where they move about more than they move along.
 */
export function minutesUntil(readings: readonly Reading[], limit: number): number | null {
  const trend = trendOf(readings)
  if (!trend || trend.slope === 0) return null
  if (Math.abs(trend.slope) * trend.over < 2 * trend.spread) return null
  const minutes = (limit - trend.now) / trend.slope
  return minutes > 0 && minutes <= trend.over * REACH ? minutes : null
}

/** Readings of many figures, one every so often at most, for as long as they are of use. */
export class Series {
  private readings = new Map<string, Reading[]>()
  /** Minutes kept, and minutes from one reading of a figure to the next. */
  private keep: number
  readonly every: number
  constructor(keep = 120, every = 1) {
    this.keep = keep
    this.every = every
  }
  take(key: string, at: number, value: number) {
    let list = this.readings.get(key)
    if (!list) this.readings.set(key, (list = []))
    const last = list[list.length - 1]
    // A clock put back makes what was read before it meaningless.
    if (last && at < last.at) list.length = 0
    else if (last && at - last.at < this.every - 1e-6) return
    list.push({ at, value })
    while (list[0].at < at - this.keep) list.shift()
  }
  /** The readings of a figure up to a moment, over the last so many minutes before it; all of them without either. */
  of(key: string, until = Infinity, over = Infinity): readonly Reading[] {
    const list = this.readings.get(key) ?? []
    return until === Infinity && over === Infinity ? list : list.filter((r) => r.at <= until && r.at >= until - over)
  }
  clear() {
    this.readings.clear()
  }
  read(): Record<string, Reading[]> {
    return Object.fromEntries([...this.readings].map(([key, list]) => [key, list.slice()]))
  }
  write(all: Record<string, readonly Reading[]>) {
    this.readings.clear()
    for (const [key, list] of Object.entries(all)) this.readings.set(key, list.slice())
  }
}
