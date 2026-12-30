import { Box3, type BufferAttribute } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readModel, type TwinModel } from '../../twin/model'
import type { TownFile } from '../../twin/town'
import { setDomain, domain } from '../../domain'
import { setLang } from '../../i18n'
import { MODELS } from './load'
import { modelDomain } from './index'
import { crossed, Faces, inset } from './scene/town'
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
    for (const [body, ok] of [[{}, false], [{ form: 2 }, true]] as const) {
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
    expect(around.now!.town.buildings.map(heightText)).toEqual(['97.2 m', 'about 9 m'])
    expect(around.basis()).toContain('The heights of 50% of them are not in the map data and are taken as 9 m.')
    expect(around.search('old', 5)).toEqual([{ ref: { kind: BUILDING, id: '0' }, code: 'Old Tower', text: 'Building · 97.2 m' }])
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
    const town = JSON.parse(bologna) as TownFile
    const found = readModel((await MODELS.bologna()).default).model!
    expect(town.origin).toEqual(found.geo!.at)
    expect(town.credit).toContain('OpenStreetMap')
    expect(town.licence).toBe('ODbL-1.0')
    expect(town.credit).toContain('Comune di Bologna')
    // The Torre degli Asinelli, whose eaves the city's survey has at 89.2 m, is the highest there is.
    const highest = Math.max(...town.buildings.map(([height]) => height)) * town.unit
    expect(highest).toBeCloseTo(89.2)
    expect(town.buildings.filter(([, , known]) => known === 0).length / town.buildings.length).toBeGreaterThan(0.94)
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
