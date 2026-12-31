import { Box3, type BufferAttribute } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readModel, type TwinModel } from '../../twin/model'
import { cutTown, readCity, type CityFile } from '../../twin/cityTiles'
import type { Shade } from '../../twin/shade'
import type { TownFile } from '../../twin/town'
import { setDomain, domain } from '../../domain'
import { setLang } from '../../i18n'
import { MODELS } from './load'
import { modelDomain } from './index'
import { crossed, Faces, inset, TownView } from './scene/town'
import { groundOf } from './panels/map'
import { Around, BUILDING, heightText } from './surroundings'
import bologna from '../../../public/towns/bologna.json?raw'

const FILE: TownFile = {
  form: 1,
  title: 'Here',
  credit: 'Somebody',
  link: 'https://example.org/terms',
  origin: [44.5, 11.3],
  unit: 0.1,
  // A tower 97.2 m high, 10 m square, about the middle; a house beside it whose height nobody says.
  buildings: [
    [972, 0, 0, 1, [-50, -50, 100, 0, 0, 100, -100, 0]],
    [90, 0, 2, 0, [200, 0, 100, 0, 0, 100, -100, 0]],
  ],
  names: { 0: 'Old Tower' },
}
const MODEL = { id: 'm', title: 'M', geo: { at: [44.5, 11.3], zone: 'Europe/Rome' }, surroundings: { file: 'towns/here.json' }, places: [{ id: 'P', name: 'P', origin: [0, 0], size: [100, 100], bare: true }], types: { tree: { label: 'Tree', size: [2, 4, 2] } }, entities: [{ id: 'T-1', type: 'tree', place: 'P', at: [30, 30] }] }
const model = () => readModel(structuredClone(MODEL)).model as TwinModel
const answering = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) })))

afterEach(() => vi.unstubAllGlobals())

describe('the town around a model', () => {
  it('is fetched once, and tells those who wait for it', async () => {
    answering(FILE)
    const around = new Around(model())
    const told = vi.fn()
    around.subscribe(told)
    await Promise.all([around.load(), around.load()])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(told).toHaveBeenCalledTimes(1)
    const tower = around.building({ kind: BUILDING, id: '0' })!
    expect(tower.name).toBe('Old Tower')
    const pose = { x: 0, y: 0, z: 0, heading: 0, w: 0, h: 0, d: 0 }
    around.poseOf(tower, pose)
    expect(pose).toMatchObject({ x: 0, z: 0, w: 10, d: 10, h: 97.2 })
    expect(around.building({ kind: 'tree', id: '0' })).toBeUndefined()
  })
  it('leaves the model standing where its file cannot be read', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const [body, ok] of [[{}, false], [{ form: 3 }, true]] as const) {
      answering(body, ok)
      const around = new Around(model())
      await around.load()
      expect(around.now).toBeNull()
      expect(around.basis()).toBe('')
    }
    expect(said).toHaveBeenCalledTimes(2)
    said.mockRestore()
  })
  it('says which heights are measured and how many are not known', async () => {
    answering(FILE)
    const around = new Around(model())
    await around.load()
    expect(around.now!.whole.buildings.map(heightText)).toEqual(['97.2 m', 'about 9 m'])
    expect(around.basis()).toContain('The heights of 50% of them are not in the map data and are taken as 9 m.')
    expect(around.search('old', 5)).toEqual([{ ref: { kind: BUILDING, id: '0' }, code: 'Old Tower', text: 'Building · 97.2 m' }])
  })
})

describe('a town in squares', () => {
  // Two squares of 200 m with a house each, 600 m apart, the far one called something.
  const ring = (x: number) => [x * 10, 100, 200, 0, 0, 200, -200, 0]
  const { city, squares } = cutTown({ ...FILE, buildings: [[120, 0, 0, 0, ring(10)], [300, 0, 0, 0, ring(610)]], names: { 1: 'Far House' } }, 200)
  const view = (x: number): [number, number][] => [[x, 0], [x + 50, 0], [x + 50, 50], [x, 50]]
  /** Answers for its files, `slow` ones once they are let go. */
  function serving(broken: string[] = []) {
    const asked: string[] = []
    vi.stubGlobal('fetch', vi.fn((address: string) => {
      asked.push(address)
      const key = /\/s(.+)\.json$/.exec(address)?.[1]
      const body = key ? squares.get(key) : city
      return Promise.resolve({ ok: !broken.includes(key ?? '') && !!body, status: 500, json: () => Promise.resolve(body) })
    }))
    return asked
  }
  const settled = () => vi.waitFor(() => expect(vi.mocked(fetch).mock.results.length).toBeGreaterThan(0)).then(() => new Promise((ok) => setTimeout(ok, 5)))

  it('fetches a square where it is looked at, and finds what has a name before that', async () => {
    const asked = serving()
    const around = new Around(model())
    await around.load()
    expect(asked).toEqual(['towns/here.json'])
    expect(around.now).toMatchObject({ count: 2, title: 'Here' })
    const [{ ref }] = around.search('far', 5)
    expect(ref).toEqual({ kind: BUILDING, id: '3_0/0' })
    expect(around.building(ref)).toMatchObject({ height: 30, name: 'Far House' })
    expect(around.building({ kind: BUILDING, id: '0_0/0' })).toBeUndefined()
    expect(around.meet([20, 50, 20], [0, -1, 0.001])).toBeNull()
    around.look(view(0), [0, 0], 10)
    await settled()
    expect(asked).toEqual(['towns/here.json', 'towns/here/s0_0.json'])
    expect(around.building({ kind: BUILDING, id: '0_0/0' })).toMatchObject({ height: 12 })
    expect(around.meet([20, 50, 20], [0, -1, 0.001])).toMatchObject({ index: 0, roof: true, piece: { key: '0_0' } })
    // Looked at again, nothing more is asked for; and with no room for any, neither.
    around.look(view(0), [0, 0], 10)
    around.look(view(600), [600, 0], 0)
    await settled()
    expect(asked).toHaveLength(2)
    // One that is picked is fetched wherever the view is.
    around.pick(ref)
    await settled()
    expect(asked[2]).toBe('towns/here/s3_0.json')
  })

  it('answers for the sun only once the buildings about a point are there', async () => {
    serving()
    const around = new Around(model())
    expect(around.shade([20, 20])).toBeNull()
    await around.load()
    expect(around.shade([20, 20])).toBe('soon')
    await settled()
    const shade = around.shade([20, 20])
    if (!shade || shade === 'soon') throw new Error('it is not there')
    expect(around.shade([20, 20])).toBe(shade)
    // The one about it as it is, the other as it looks from afar or as it is: both stand in the way.
    expect(shade.blocks.map((b) => b.height)).toEqual([12, 30])
    expect(shade.over(20, 20)).toEqual([0])
  })

  it('looks at two places in turn without beginning anew, and tells one far outside from another', async () => {
    const asked = serving()
    const around = new Around(model())
    await around.load()
    const [here, there]: [number, number][] = [[20, 20], [700, 20]]
    for (let i = 0; i < 4; i++) {
      around.shade(here)
      around.shade(there)
      await settled()
    }
    const [a, b] = [around.shade(here), around.shade(there)]
    expect([a, b]).not.toContain('soon')
    expect(a).not.toBe(b)
    for (let i = 0; i < 5; i++) expect([around.shade(here), around.shade(there)]).toEqual([a, b])
    expect(around.shade(here)).toBe(a)
    expect(asked).toHaveLength(3)
    // Beyond opposite edges other buildings throw their shadow, or none.
    const [west, east] = [around.shade([-3700, 0]), around.shade([4500, 0])]
    expect([west, east].map((shade) => (shade as { blocks: readonly { height: number }[] }).blocks.map((block) => block.height))).toEqual([[12], [30]])
  })

  it('is met by a line as it is drawn: from afar where a square is not there', async () => {
    serving()
    const around = new Around(model())
    await around.load()
    expect(around.meetAll([20, 50, 20], [0, -1, 0.001])).toMatchObject({ roof: true })
    expect(around.meetAll([20, 50, 20], [0, -1, 0.001])!.t).toBeCloseTo(38, 1)
    expect(around.meetAll([20, 50, 500], [0, -1, 0.001])).toBeNull()
  })

  it('has a building without a name on its way once it is asked for, and none that cannot be', async () => {
    serving(['3_0'])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const around = new Around(model())
    const [ref, never, broken] = ['0_0/0', '7_7/0', '3_0/1'].map((id) => ({ kind: BUILDING, id }))
    expect(around.coming(ref)).toBe(true)
    await around.load()
    expect([around.coming(ref), around.coming(never), around.coming(broken), around.coming({ kind: 'tree', id: '0_0/0' })]).toEqual([true, false, true, false])
    await settled()
    expect(around.building(ref)).toMatchObject({ height: 12 })
    expect([around.coming(ref), around.coming(broken)]).toEqual([false, false])
    vi.restoreAllMocks()
  })

  it('goes on without a square that cannot be had, says so once and tries it again later', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const asked = serving(['0_0'])
    const around = new Around(model())
    await around.load()
    around.look(view(0), [0, 0], 10)
    await settled()
    around.look(view(0), [0, 0], 10)
    await settled()
    expect(asked).toHaveLength(2)
    expect(said).toHaveBeenCalledTimes(1)
    // The sun is looked at with what is known of it, as it is drawn.
    around.shade([20, 20])
    await settled()
    expect((around.shade([20, 20]) as Shade).blocks.map((b) => b.height)).toEqual([12, 30])
    asked.splice(2)
    now.mockReturnValue(12_000)
    around.look(view(0), [0, 0], 10)
    await settled()
    expect(asked).toHaveLength(3)
    expect(said).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('is drawn once, near or from afar, and again after it was let go of', async () => {
    serving()
    const around = new Around(model())
    await around.load()
    // The windows are painted on a canvas, which only a page has.
    const pen = new Proxy({}, { get: () => () => {}, set: () => true })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) })
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const drawn = new TownView()
    const shown = () => drawn.group.children.map((group) => [group.visible, group.children.length > 0])
    const draw = () => {
      for (let i = 0; i < 300 && !drawn.done; i++) drawn.update(0.1)
      expect(drawn.done).toBe(true)
    }
    drawn.show(around.now!.city!)
    draw()
    expect(shown()).toEqual([[true, true], [true, true]])
    around.look(view(0), [0, 0], 10)
    await settled()
    drawn.keep(around.now!.pieces)
    draw()
    // The far part of the square that is there makes way for it.
    expect(shown()).toEqual(expect.arrayContaining([[false, true], [true, true], [true, true]]))
    drawn.keep(new Map())
    expect(shown()).toEqual([[true, true], [true, true]])
    // As where effects run twice: let go of, then shown again.
    drawn.keep(around.now!.pieces)
    drawn.dispose()
    expect(drawn.group.children).toHaveLength(0)
    drawn.show(around.now!.city!)
    drawn.keep(around.now!.pieces)
    draw()
    expect(shown().filter(([visible]) => visible)).toHaveLength(2)
    drawn.dispose()
  })

  it('lets go of what was left longest ago', async () => {
    // Twenty squares in a row.
    const row = cutTown({ ...FILE, names: undefined, buildings: Array.from({ length: 20 }, (_, i) => [120, 0, 0, 0, ring(10 + i * 200)]) }, 200)
    vi.stubGlobal('fetch', vi.fn((address: string) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(row.squares.get(/\/s(.+)\.json$/.exec(address)?.[1] ?? '') ?? row.city) })))
    const around = new Around(model())
    await around.load()
    for (let i = 0; i < 20; i++) {
      around.look(view(i * 200 + 80), [i * 200 + 100, 0], 1)
      await settled()
    }
    expect([...around.now!.pieces.keys()]).toEqual(Array.from({ length: 13 }, (_, i) => `${i + 7}_0`))
    // All of them looked at, and then none, from far away: those over the few that are kept go, though none comes.
    const told = vi.fn()
    around.look([[0, 0], [4000, 0], [4000, 50], [0, 50]], [2000, 0], 20)
    await vi.waitFor(() => expect(around.now!.pieces.size).toBe(20))
    around.subscribe(told)
    around.look([], [2000, 0], 0)
    expect(around.now!.pieces.size).toBe(12)
    expect(told).toHaveBeenCalledTimes(1)
    around.look([], [2000, 0], 0)
    expect(told).toHaveBeenCalledTimes(1)
  })
})

describe('a model in which nothing goes on', () => {
  const before = domain()
  afterEach(() => {
    setDomain(before)
    setLang('en')
  })
  it('has the hour of its place for a clock, and no past or future to show', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 30, 11, 30) })
    try {
      const shown = modelDomain(model())
      shown.runtime.start()
      expect(shown.runtime.still!()).toBe(true)
      expect(shown.runtime.live()).toBe(false)
      expect(shown.runtime.clock()).toBeCloseTo(12 * 60 + 30, 3)
      vi.advanceTimersByTime(120_000)
      shown.runtime.step(0.1)
      expect(shown.runtime.clock()).toBeCloseTo(12 * 60 + 32, 3)
      expect(shown.projector).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })
  it('is not one that has commands, rules of its own or feeds', () => {
    const still = (more: object) => {
      const shown = modelDomain(readModel({ ...structuredClone(MODEL), ...more }).model!)
      return shown.runtime.still!()
    }
    expect(still({})).toBe(true)
    expect(still({ routes: { round: { points: [[0, 0], [9, 0]] } }, entities: [{ ...MODEL.entities[0], route: 'round' }] })).toBe(false)
    expect(still({ types: { tree: { ...MODEL.types.tree, properties: { height: { label: 'Height', initial: 1 } }, simulate: { height: 'height + dt' } } } })).toBe(false)
    expect(still({ types: { tree: { ...MODEL.types.tree, properties: { cut: { label: 'Cut', kind: 'flag', initial: false } }, commands: { cut: { label: 'Cut', set: { cut: 'true' } } } } } })).toBe(false)
  })
})

describe('where a model says it lies', () => {
  const problems = (more: object) => readModel({ ...structuredClone(MODEL), ...more }).problems
  it('is checked', () => {
    expect(problems({})).toEqual([])
    expect(problems({ geo: { at: [144.5, 11.3], zone: 'Europe/Nowhere', north: 'up' } })).toEqual(['geo.at: expected a latitude and a longitude, in degrees', 'geo.north: expected degrees', 'geo.zone: there is no time zone "Europe/Nowhere"'])
    expect(problems({ geo: undefined })).toEqual(['surroundings: needs "geo", to know where the model lies in it'])
    expect(problems({ surroundings: { file: 'https://elsewhere.example/town.json', walls: ['pinkish'] } })).toHaveLength(2)
  })
})

describe('the example of Bologna', () => {
  it('has its things on the plan its town is drawn on, and names whose maps they are', async () => {
    const file = JSON.parse(bologna) as CityFile
    const town = readCity(file)
    const found = readModel((await MODELS.bologna()).default).model!
    expect(file.origin).toEqual(found.geo!.at)
    expect(town.credit).toContain('OpenStreetMap')
    expect(file.licence).toBe('ODbL-1.0')
    expect(town.credit).toContain('Comune di Bologna')
    // The Torre Unipol, 103.7 m in the city's survey, is the highest there is.
    expect(Math.max(...town.far.buildings.map(({ height }) => height))).toBe(104)
    expect(Math.max(...[...town.named.values()].map(({ height }) => height))).toBeCloseTo(103.7)
    expect(town.count).toBe(62532)
    expect(town.guessed / town.count).toBeLessThan(0.15)
  })
  it('is on the map in the corner to its last square, its places among it', () => {
    const { x, z, w, d } = groundOf({ x: -1750, z: -1750, w: 3500, d: 3500 }, readCity(JSON.parse(bologna) as CityFile))
    // The municipality is 16 km across and 15 from north to south, and its middle lies east and north of the middle of that.
    expect([w / 1000, d / 1000].map(Math.round)).toEqual([17, 16])
    expect([x < -8900, x + w > 7200, z < -6900, z + d > 8000]).toEqual([true, true, true, true])
    expect(groundOf({ x: -20000, z: -1750, w: 3500, d: 3500 }, readCity(JSON.parse(bologna) as CityFile)).x).toBe(-20000)
  })
})

describe('the edge of a roof', () => {
  const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]]
  it('is set in by as much on every side, and round a courtyard, which runs the other way, set out', () => {
    const sorted = (ring: readonly (readonly [number, number])[] | null) => ring!.map(([x, z]) => `${Math.round(x)} ${Math.round(z)}`).sort()
    expect(sorted(inset(square, 1))).toEqual(['1 1', '1 9', '9 1', '9 9'])
    expect(sorted(inset([...square].reverse(), 1))).toEqual(['-1 -1', '-1 11', '11 -1', '11 11'])
  })
  it('that would run across itself is found', () => {
    expect(crossed([square])).toBe(false)
    expect(crossed([[[0, 0], [10, 10], [10, 0], [0, 10]]])).toBe(true)
    // Two rings of one roof.
    expect(crossed([square, [[5, 5], [15, 5], [15, 8], [5, 8]]])).toBe(true)
  })
})

describe('the faces of a town', () => {
  it('reach as far as what they are of, also past what packed numbers hold', () => {
    const faces = new Faces([0, 0])
    faces.level([[-700, 0], [700, 0], [700, 10], [-700, 10]], [], 0, [255, 255, 255])
    const box = new Box3().setFromBufferAttribute(faces.made()!.attributes.position as BufferAttribute)
    expect((box.max.x - box.min.x) / 1400).toBeCloseTo((box.max.z - box.min.z) / 10, 6)
  })
})
