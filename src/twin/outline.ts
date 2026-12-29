import type { EntityModel } from './model'

/** Outlines on the ground plan: corners [x, z] in order, the last joined to the first. */
export type Point = [number, number]

/** The outline of a band `width` wide along a line: its corners cut where they would stick out far. */
export function stripOf(line: readonly (readonly [number, number])[], width: number): Point[] {
  const points = line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 1e-6)
  if (points.length < 2) return []
  const half = width / 2
  /** To the left of each stretch, as long as the band is half wide. */
  const beside = points.slice(1).map(([x, z], i): Point => {
    const [dx, dz] = [x - points[i][0], z - points[i][1]]
    const long = Math.hypot(dx, dz)
    return [(-dz / long) * half, (dx / long) * half]
  })
  const side = (sign: 1 | -1) =>
    points.flatMap(([x, z], i): Point[] => {
      const [a, b] = [beside[i - 1] ?? beside[i], beside[i] ?? beside[i - 1]]
      const at = ([dx, dz]: Point): Point => [x + dx * sign, z + dz * sign]
      const [mx, mz] = [a[0] + b[0], a[1] + b[1]]
      // How far out the two edges meet, in halves of the width: 1 where it goes straight on.
      const reach = (2 * half * half) / (mx * mx + mz * mz || 1e-9)
      if (reach > 2) return [at(a), at(b)]
      return [at([mx * reach, mz * reach])]
    })
  return [...side(1), ...side(-1).reverse()]
}

/** The box round some points: its middle and its size. */
export function boxOf(points: readonly (readonly [number, number])[]) {
  const [x, z] = [points.map((p) => p[0]), points.map((p) => p[1])]
  // Not by spreading: a coast has more corners than a call takes arguments.
  const [x0, x1, z0, z1] = [least(x), -least(x.map((n) => -n)), least(z), -least(z.map((n) => -n))]
  return { middle: [(x0 + x1) / 2, (z0 + z1) / 2] as Point, size: [x1 - x0, z1 - z0] as Point }
}
const least = (list: readonly number[]) => list.reduce((a, b) => Math.min(a, b), Infinity)

/** Whether a point lies within an outline. */
export function inside(outline: readonly (readonly [number, number])[], x: number, z: number) {
  let within = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [[ax, az], [bx, bz]] = [outline[i], outline[j]]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within
  }
  return within
}

/** Whether a point lies within an outline and in none of its holes. */
export const covers = ({ outline, holes = [] }: { outline: readonly (readonly [number, number])[]; holes?: readonly (readonly (readonly [number, number])[])[] }, x: number, z: number) => inside(outline, x, z) && !holes.some((hole) => inside(hole, x, z))

/** A line with the corners left out that lie less than `within` off it (Ramer, Douglas and Peucker). */
export function simplified<P extends readonly [number, number]>(line: readonly P[], within: number): P[] {
  if (line.length < 3 || within <= 0) return [...line]
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const spans = [[0, line.length - 1]]
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span
    const [[ax, az], [bx, bz]] = [line[from], line[to]]
    const [dx, dz] = [bx - ax, bz - az]
    const square = dx * dx + dz * dz
    let [far, at] = [within, -1]
    for (let i = from + 1; i < to; i++) {
      const [x, z] = line[i]
      // From the stretch itself, not the line it lies on: a line may turn back beyond either end.
      const t = square < 1e-18 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / square))
      const off = Math.hypot(x - ax - t * dx, z - az - t * dz)
      if (off > far) [far, at] = [off, i]
    }
    if (at < 0) continue
    keep[at] = 1
    spans.push([from, at], [at, to])
  }
  return line.filter((_, i) => keep[i])
}

const RAD = Math.PI / 180

/**
 * A thing with an outline or a line of its own, told as every other is: its position the middle of the box round it, its
 * size that box, its corners from its middle. `type`: the size of its type, whose height it has unless it says its own.
 */
export function settled(e: EntityModel, type: readonly [number, number, number]): EntityModel {
  if (!e.outline && !e.line) return e.height === undefined ? e : { ...e, size: [e.size?.[0] ?? type[0], e.height, e.size?.[2] ?? type[2]] }
  const corners = e.outline ?? stripOf(e.line!, e.width ?? type[2])
  const { middle, size } = boxOf(corners)
  const [x, z, heading = 0] = e.at ?? [0, 0]
  const [sin, cos] = [Math.sin(heading * RAD), Math.cos(heading * RAD)]
  const about = (points: readonly (readonly [number, number])[]) => points.map(([px, pz]): Point => [px - middle[0], pz - middle[1]])
  return {
    ...e,
    at: [x + middle[0] * cos + middle[1] * sin, z - middle[0] * sin + middle[1] * cos, heading],
    size: [Math.max(size[0], 0.01), e.height ?? e.size?.[1] ?? type[1], Math.max(size[1], 0.01)],
    outline: about(corners),
    ...(e.holes ? { holes: e.holes.map(about) } : {}),
  }
}
