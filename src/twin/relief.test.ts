import { describe, expect, it } from 'vitest'
import type { Point } from './outline'
import type { Drawn } from './plan'
import { Relief, makeRelief, type Corner, type ReliefFile } from './relief'
import { Shade } from './shade'
import { SunMap, blockOf, daily, litAt } from './sunlight'
import { cutTown, readCity } from './cityTiles'
import { makeTown, readTown } from './town'

const origin: [number, number] = [44.5, 11.3]
/** A land of 20 m squares whose crossings are as high as `high` says, in its own metres. */
function landOf(high: (x: number, z: number) => number, reach = 10, anchor?: { at: [number, number]; north?: number }) {
  const rows: number[][] = []
  for (let k = -reach; k <= reach; k++) {
    const list = Array.from({ length: reach * 2 + 1 }, (_, n) => Math.round(high((n - reach) * 20, k * 20) * 100))
    rows.push([-reach, k, list[0], ...list.slice(1).map((h, n) => h - list[n])])
  }
  return new Relief({ cell: 20, unit: 0.01, rows }, { origin }, anchor)
}
const bumpy = (x: number, z: number) => 100 + 12 * Math.sin(x / 37) + 9 * Math.cos(z / 29) + x * 0.05

describe('the lie of the land', () => {
  it('tells its heights from that of the origin, and goes on past its edge as high as it ends', () => {
    const land = landOf((x) => 50 + x / 10)
    expect(land.at(0, 0)).toBe(0)
    expect(land.at(35, -71)).toBeCloseTo(3.5, 4)
    expect(land.at(900, 0)).toBeCloseTo(20, 4)
    expect([land.low, land.high]).toEqual([expect.closeTo(-20, 4), expect.closeTo(20, 4)])
  })

  it('lies on the plan of a model that looks another way', () => {
    // The far side of the plan looks east: what rises to the east rises away from the viewer.
    const land = landOf((x) => x / 10, 10, { at: origin, north: 90 })
    expect(land.at(0, -100)).toBeCloseTo(10, 3)
    expect(land.at(100, 0)).toBeCloseTo(0, 3)
    expect(land.normal(0, 0)[2]).toBeGreaterThan(0.05)
    expect(land.crossing(0, 0)[1]).toBeCloseTo(200, 3)
  })

  it('knows where nobody measured, and takes the nearest height there', () => {
    const rows = [[0, 0, 10, 0, 0], [0, 1, 10, 0], [0, 2, 40, 0]]
    const land = new Relief({ cell: 10, unit: 1, rows }, { origin })
    expect([land.has(5, 5), land.has(15, 5), land.has(5, 15), land.has(-5, 5)]).toEqual([true, false, true, false])
    expect(land.at(20, 10)).toBe(land.at(20, 0))
  })

  it('refuses what is no grid', () => {
    const made = (file: Partial<ReliefFile>) => () => new Relief({ cell: 10, unit: 1, rows: [[0, 0, 1, 1], [0, 1, 1, 1]], ...file }, { origin })
    expect(made({})).not.toThrow()
    expect(made({ cell: 0 })).toThrow('"cell"')
    expect(made({ rows: [] })).toThrow('"rows"')
    expect(made({ rows: [[0, 0, 1, 1], [0, 0.5, 1]] })).toThrow('relief.rows[1]')
    expect(made({ rows: [[0, 0, 1], [1e6, 1e6, 1]] })).toThrow('a grid of')
  })
})

describe('a line over the land', () => {
  const land = landOf(bumpy)
  /** The first place along a line that is under the ground, by small steps. */
  const stepped = (from: Corner, way: Corner, reach: number) => {
    for (let t = 0; t < reach; t += 0.02) if (from[1] + way[1] * t < land.at(from[0] + way[0] * t, from[2] + way[2] * t)) return t
    return null
  }
  it('meets it where small steps find it', () => {
    let met = 0
    for (let n = 0; n < 60; n++) {
      const a = n * 0.77
      const from: Corner = [Math.cos(n) * 90, 6 + (n % 7) * 5, Math.sin(n * 1.7) * 90]
      if (from[1] < land.at(from[0], from[2])) continue
      const way: Corner = [Math.cos(a), ((n % 5) - 3) * 0.12, Math.sin(a)]
      // As far as the grid goes: what is past it is another matter.
      const reach = Math.min((200 - Math.abs(from[0])) / Math.abs(way[0]), (200 - Math.abs(from[2])) / Math.abs(way[2])) - 0.1
      const [found, truth] = [land.cast(from, way, reach), stepped(from, way, reach)]
      if (truth === null) expect(found).toBeNull()
      else {
        met++
        expect(found).toBeCloseTo(truth, 1)
      }
    }
    expect(met).toBeGreaterThan(20)
  })

  it('meets what is under it, and past the edge the lowest ground', () => {
    expect(land.cast([10, 50, 10], [0, -1, 0])).toBeCloseTo(50 - land.at(10, 10), 5)
    expect(land.cast([10, 50, 10], [0, 1, 0])).toBeNull()
    expect(land.cast([500, 50, 0], [1, -1, 0])).toBeCloseTo(50 - land.low, 5)
  })

  it('lets a point fall where a line down the same way meets it', () => {
    let near = 0
    for (let n = 0; n < 80; n++) {
      const [x, z] = [Math.cos(n) * 80, Math.sin(n * 1.7) * 80]
      const [sx, sz] = [Math.cos(n * 0.7) * (0.3 + (n % 5) * 0.3), Math.sin(n * 0.7) * (0.3 + (n % 5) * 0.3)]
      const y = land.at(x, z) + 1 + (n % 9)
      const fell = land.drop(x, y, z, sx, sz)
      if (fell === null) continue
      near++
      expect(Math.abs(fell - land.cast([x, y, z], [sx, -1, sz])!)).toBeLessThan(0.3)
    }
    expect(near).toBeGreaterThan(50)
    expect(land.drop(0, land.at(0, 0) - 1, 0, 1, 0)).toBe(0)
  })

  it('has to be as steep as the steepest look over it', () => {
    const from: Corner = [0, land.at(0, 0) + 0.1, 0]
    for (let n = 0; n < 12; n++) {
      const [dx, dz] = [Math.cos(n / 2), Math.sin(n / 2)]
      // The sun is never under the horizon here.
      const rise = land.rise(from, dx, dz, 0)
      expect(land.hides(from, [dx, rise + 0.002, dz])).toBe(false)
      expect(rise).toBeGreaterThanOrEqual(0)
      if (rise > 0.01) expect(land.hides(from, [dx, rise - 0.002, dz])).toBe(true)
    }
  })
})

describe('what lies on the land', () => {
  const land = landOf(bumpy)
  const area = (face: Corner[]) => face.reduce((sum, [x, , z], i) => sum + x * face[(i + 1) % face.length][2] - z * face[(i + 1) % face.length][0], 0) / 2
  it('is cut into pieces that each lie on one of its triangles, and none of it is lost', () => {
    const face: Corner[] = [[-93, 1, -51], [77.7, 4, -20], [13, 7, 88]]
    const pieces = land.cut(face)
    expect(pieces.length).toBeGreaterThan(40)
    expect(pieces.reduce((sum, p) => sum + area(p), 0)).toBeCloseTo(area(face), 6)
    for (const piece of pieces) {
      expect(Math.sign(area(piece))).toBe(Math.sign(area(face)))
      // On one triangle its middle is as high as its corners are between them.
      const middle = [0, 2].map((c) => piece.reduce((sum, p) => sum + p[c], 0) / piece.length)
      expect(land.at(middle[0], middle[1])).toBeCloseTo(piece.reduce((sum, [x, , z]) => sum + land.at(x, z), 0) / piece.length, 5)
    }
  })
  it('may be upright', () => {
    const pieces = land.cut([[0, 0, 0], [60, 0, 5], [60, 3, 5]])
    expect(pieces.length).toBeGreaterThan(3)
    expect(Math.max(...pieces.flat().map((p) => p[1]))).toBe(3)
  })
})

describe('the sun over hills', () => {
  const tower = { outline: [[20, 20], [32, 20], [32, 32], [20, 32]] as Point[], height: 18 }
  const land = landOf(bumpy, 20)
  const blocks = [tower, { ...tower, outline: tower.outline.map(([x, z]): Point => [x - 70, z - 40]), foot: 6 }].map((b) => ({ ...b, ground: land.at((b.outline[0][0] + b.outline[2][0]) / 2, (b.outline[0][1] + b.outline[2][1]) / 2) }))
  const shade = new Shade(blocks, land)
  const day = daily({ date: '2026-12-21', zone: 'Europe/Rome' }, { at: origin })

  it('is hidden by a hill as by a building, which stands as high as its ground', () => {
    const ridge = new Shade([], landOf((x) => (x > 95 ? 60 : 0)))
    expect(ridge.reaches([0, 0.1, 0], [1, 0.5, 0])).toBe(false)
    expect(ridge.reaches([0, 0.1, 0], [1, 0.8, 0])).toBe(true)
    expect(shade.over(26, 26)).toEqual([0])
    expect(shade.cast([26, 300, 26], [0.001, -1, 0])!.t).toBeCloseTo(300 - blocks[0].ground - 18, 2)
  })

  it('is hidden by a hill from a point past the edge of the grid too', () => {
    const hill = landOf((x) => (x > 95 && x < 125 ? 60 : 0))
    expect(hill.rise([-230, 1, 0], 1, 0, 0)).toBeCloseTo(59 / 330, 1)
  })

  it('is taken by a building that is tried out on a hill, from there', () => {
    const hill = landOf((x) => x / 4)
    const [x, z] = [120, 0]
    const from: Corner = [x, hill.at(x, z) + 0.1, z]
    const trial = { x: x + 20, z, width: 10, depth: 10, height: 30, turn: 0 }
    const over = new Shade([], hill)
    expect(over.reaches(from, [1, 1, 0], [blockOf(trial, hill)])).toBe(false)
    expect(over.reaches(from, [1, 4, 0], [blockOf(trial, hill)])).toBe(true)
    expect(over.reaches(from, [1, 1, 0], [blockOf(trial)])).toBe(true)
  })

  it('is mapped as a line of sight from each place finds it', () => {
    const map = new SunMap(shade, day, [0, 0], 60, 3)
    while (!map.done) map.work(50)
    let [off, seen] = [0, 0]
    for (let i = 0; i < map.hours.length; i += 7) {
      const [x, z] = map.at(i)
      if (shade.over(x, z).length) continue
      const truth = litAt(shade, [x, land.at(x, z) + 0.1, z], day).filter(Boolean).length / 12
      off += Math.abs(map.hours[i] - truth)
      seen++
    }
    expect(seen).toBeGreaterThan(400)
    // Its few looks at how high the land rises leave the edge of a hill's shadow a little soft.
    expect(off / seen).toBeLessThan(0.2)
  })
})

describe('heights from a map', () => {
  const point = (x: number, z: number, h: number): Drawn => ({ layer: '', name: null, points: [[x, z]], closed: false, properties: { quota: h } })
  const slope = (x: number, z: number) => 80 + x * 0.2 - z * 0.1
  const points = Array.from({ length: 400 }, (_, n) => [((n * 137) % 1000) - 500, ((n * 311) % 997) - 498] as const).map(([x, z]) => point(x, z, slope(x, z)))

  it('are those of the slope they were measured on', () => {
    const land = new Relief(makeRelief(points, ([x, z]) => Math.hypot(x, z) < 350), { origin })
    for (const [x, z] of [[120, 80], [-222, 41], [10, -300]]) expect(land.at(x, z)).toBeCloseTo(slope(x, z) - 80, 0)
    expect([land.has(0, 0), land.has(470, 470)]).toEqual([true, false])
  })
  it('come from contours as well, all along them', () => {
    const contours = Array.from({ length: 21 }, (_, n): Drawn => ({ layer: '', name: null, points: [[(n - 10) * 50, -500], [(n - 10) * 50, 500]], closed: false, properties: { ele: String(100 + n * 10) } }))
    const land = new Relief(makeRelief(contours, ([x, z]) => Math.hypot(x, z) < 300), { origin })
    expect(land.at(125, 37)).toBeCloseTo(25, 0)
  })
  it('need a height, and somebody who wants them', () => {
    expect(() => makeRelief([{ ...points[0], properties: {} }], () => true)).toThrow('how high')
    expect(() => makeRelief(points, () => false)).toThrow('where the town does')
    expect(() => makeRelief([...points, point(6e5, 6e5, 1)], () => true)).toThrow('too far for squares of 50 m')
    expect(() => makeRelief(points, () => true, { cell: 1 })).toThrow('5 to 500')
  })

  it('go with a town, whole or in squares, and its buildings stand on them', () => {
    const house: Drawn = { layer: '', name: null, points: [[200, 100], [220, 100], [220, 120], [200, 120]], closed: true, properties: { height: 9 } }
    const file = makeTown({ buildings: [house], relief: points }, { title: 'A', credit: '', origin, radius: 300 })
    const [building] = readTown(JSON.parse(JSON.stringify(file))).buildings
    expect(building.ground).toBeCloseTo(slope(210, 110) - 80, 0)
    expect(building.sunk).toBeCloseTo(3, 0)
    const { city, squares } = cutTown(file, 500)
    expect([...squares.values()].every((square) => square.relief === undefined)).toBe(true)
    const read = readCity(city)
    expect(readTown([...squares.values()][0], undefined, read.relief).buildings[0].ground).toBe(building.ground)
    expect(readTown({ ...file, relief: undefined }).buildings[0].ground).toBeUndefined()
  })
})
