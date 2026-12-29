import { BufferGeometry, Float32BufferAttribute } from 'three'

/** Where a thing was at a moment. The way between two of another `run` is not known, or is none. */
export interface Sample {
  at: number
  x: number
  y: number
  z: number
  run: string
}

/** A place where it stood, for how many minutes in all, and whether it stands there now. */
export interface Stop {
  x: number
  y: number
  z: number
  minutes: number
  now: boolean
}

export interface Trail {
  lines: Sample[][]
  /** Longest first. */
  stops: Stop[]
}

export interface TrailOptions {
  /** Minutes without a sample past which the way in between is not known. */
  gap: number
  /** Metres within which it counts as standing: more for a large thing, whose reported position wanders more. */
  near: number
  /** Minutes it has to stand somewhere to be marked there. */
  least: number
}

const apart = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
/** Metres between two points of a line. */
const STEP = 0.4

/** The way a thing has come and where it stood on it; null for one that has not moved. */
export function trailOf(samples: readonly Sample[], { gap, near, least }: TrailOptions): Trail | null {
  const lines: Sample[][] = []
  const stops: Stop[] = []
  const stood = (from: Sample, to: Sample, sum: { x: number; y: number; z: number; n: number }, now: boolean) => {
    const minutes = to.at - from.at
    if (minutes < least) return
    const here = { x: sum.x / sum.n, y: sum.y / sum.n, z: sum.z / sum.n }
    // Back where it stood before, the times add up.
    const known = stops.find((s) => apart(s, here) <= near * 1.5)
    if (known) {
      known.minutes += minutes
      known.now ||= now
    } else stops.push({ ...here, minutes, now })
  }
  let i = 0
  while (i < samples.length) {
    let from = samples[i]
    let last = from
    let sum = { x: from.x, y: from.y, z: from.z, n: 1 }
    const line = [from]
    for (i++; i < samples.length; i++) {
      const s = samples[i]
      if (s.run !== last.run || s.at - last.at > gap) break
      if (apart(s, from) > near) {
        stood(from, last, sum, false)
        from = s
        sum = { x: 0, y: 0, z: 0, n: 0 }
      }
      sum.x += s.x
      sum.y += s.y
      sum.z += s.z
      sum.n++
      last = s
      if (apart(s, line[line.length - 1]) >= STEP) line.push(s)
    }
    stood(from, last, sum, i === samples.length)
    if (line.some((p) => apart(p, line[0]) > near)) lines.push(line)
  }
  return lines.length ? { lines, stops: stops.sort((a, b) => b.minutes - a.minutes) } : null
}

/** How plain the line is where it is newest and where it is oldest. */
const [NEW, OLD] = [0.75, 0.12]

/** The lines as one flat ribbon, `width` across, that fades with age: `from` and `to` are the clock at its two ends. */
export function ribbonOf(lines: readonly Sample[][], width: number, from: number, to: number): BufferGeometry {
  const position: number[] = []
  const color: number[] = []
  const index: number[] = []
  const pair = (p: Sample, dx: number, dz: number, wide: number) => {
    const w = (width / 2) * wide
    position.push(p.x - dz * w, p.y, p.z + dx * w, p.x + dz * w, p.y, p.z - dx * w)
    const alpha = OLD + (NEW - OLD) * Math.min(1, Math.max(0, (p.at - from) / (to - from || 1)))
    color.push(1, 1, 1, alpha, 1, 1, 1, alpha)
    return position.length / 3 - 2
  }
  for (const line of lines) {
    let before = null as { dx: number; dz: number; pair: number } | null
    for (let i = 0; i < line.length; i++) {
      const p = line[i]
      const next = line[i + 1]
      const length = next ? Math.hypot(next.x - p.x, next.z - p.z) : 0
      if (next && !length) continue
      const [dx, dz]: [number, number] = next ? [(next.x - p.x) / length, (next.z - p.z) / length] : [before?.dx ?? 0, before?.dz ?? 1]
      let here: number
      if (!before) here = pair(p, dx, dz, 1)
      else {
        const [mx, mz] = [before.dx + dx, before.dz + dz]
        const m = Math.hypot(mx, mz)
        // Round a corner the edges meet; where it turns back on itself the ribbon ends, and another begins.
        const turned = m < 1
        here = turned ? pair(p, before.dx, before.dz, 1) : pair(p, mx / m, mz / m, 2 / m)
        index.push(before.pair, before.pair + 1, here, before.pair + 1, here + 1, here)
        if (turned) here = pair(p, dx, dz, 1)
      }
      before = { dx, dz, pair: here }
    }
  }
  const ribbon = new BufferGeometry()
  ribbon.setAttribute('position', new Float32BufferAttribute(position, 3))
  ribbon.setAttribute('color', new Float32BufferAttribute(color, 4))
  ribbon.setIndex(index)
  return ribbon
}
