import type { PathLeg, Vec2 } from '../types'

/**
 * Builds a drivable leg from a polyline, rounding every interior corner with a
 * quadratic curve so vehicles sweep through turns instead of pivoting.
 */
export function buildLeg(points: Vec2[], speed: number, reverse = false, radius = 5): PathLeg {
  const out: number[] = []
  const push = (x: number, z: number) => {
    const n = out.length
    if (n >= 2 && Math.hypot(out[n - 2] - x, out[n - 1] - z) < 1e-4) return
    out.push(x, z)
  }
  const last = points.length - 1
  push(points[0][0], points[0][1])
  for (let i = 1; i < last; i++) {
    const [px, pz] = points[i - 1]
    const [cx, cz] = points[i]
    const [nx, nz] = points[i + 1]
    const la = Math.hypot(cx - px, cz - pz)
    const lb = Math.hypot(nx - cx, nz - cz)
    const r = Math.min(radius, la * (i === 1 ? 1 : 0.5), lb * (i === last - 1 ? 1 : 0.5))
    const ax = cx + ((px - cx) / la) * r
    const az = cz + ((pz - cz) / la) * r
    const bx = cx + ((nx - cx) / lb) * r
    const bz = cz + ((nz - cz) / lb) * r
    const steps = 12
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      const u = 1 - t
      push(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * az + 2 * u * t * cz + t * t * bz)
    }
  }
  push(points[last][0], points[last][1])

  const pts = new Float32Array(out)
  const n = pts.length / 2
  const cum = new Float32Array(n)
  for (let i = 1; i < n; i++) {
    cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1])
  }
  return { pts, cum, length: cum[n - 1], reverse, speed }
}

export interface PathSample {
  x: number
  z: number
  dx: number
  dz: number
}

const _s: PathSample = { x: 0, z: 0, dx: 0, dz: 1 }

/** The point of a leg nearest to one beside it: how far along, and how far off. */
export function nearestOn(leg: PathLeg, x: number, z: number): { s: number; distance: number } {
  let best = { s: 0, distance: Infinity }
  for (let i = 0; i + 1 < leg.cum.length; i++) {
    const [ax, az] = [leg.pts[i * 2], leg.pts[i * 2 + 1]]
    const [dx, dz] = [leg.pts[i * 2 + 2] - ax, leg.pts[i * 2 + 3] - az]
    const length = dx * dx + dz * dz
    const k = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length)) : 0
    const distance = Math.hypot(x - ax - dx * k, z - az - dz * k)
    if (distance < best.distance) best = { s: leg.cum[i] + (leg.cum[i + 1] - leg.cum[i]) * k, distance }
  }
  return best
}

/** Position and travel direction at distance `s` along a leg. Reuses one object. */
export function sampleLeg(leg: PathLeg, s: number, out: PathSample = _s): PathSample {
  const { pts, cum } = leg
  const n = cum.length
  const d = Math.max(0, Math.min(leg.length, s))
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= d) lo = mid
    else hi = mid
  }
  const seg = cum[hi] - cum[lo] || 1
  const t = (d - cum[lo]) / seg
  const x0 = pts[lo * 2]
  const z0 = pts[lo * 2 + 1]
  const x1 = pts[hi * 2]
  const z1 = pts[hi * 2 + 1]
  out.x = x0 + (x1 - x0) * t
  out.z = z0 + (z1 - z0) * t
  out.dx = (x1 - x0) / seg
  out.dz = (z1 - z0) / seg
  return out
}

export const angDiff = (to: number, from: number) => {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

export const approach = (v: number, target: number, maxStep: number) =>
  v < target ? Math.min(target, v + maxStep) : Math.max(target, v - maxStep)
