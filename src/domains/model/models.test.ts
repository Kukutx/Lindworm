import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { domain, setDomain, SITE, type Domain } from '../../domain'
import { setLang } from '../../i18n'
import { partsOf, readModel, type TwinModel } from '../../twin/model'
import { pathOf } from '../../twin/simulate'
import { MODELS } from './load'
import { firstOf, modelDomain } from './index'
import { bodyOf } from './scene/shapes'

vi.setConfig({ testTimeout: 20_000 })

const ANSWERS: Record<string, unknown> = {
  'opendata.comune.bologna.it': {
    total_count: 3,
    results: [
      { parcheggio: 'VIII Agosto', posti_liberi: 28, posti_totali: 625, ora: '17:29' },
      { parcheggio: 'Riva Reno', posti_liberi: 205, posti_totali: 470, ora: '17:29' },
      { parcheggio: 'Autostazione', posti_liberi: 101, posti_totali: 257, ora: '17:29' },
    ],
  },
}

/** What a model says to its reader, by where it says it. Units and codes are the same in every language. */
function words(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => words(v, out))
  else if (typeof value === 'object' && value !== null) {
    for (const [key, inner] of Object.entries(value)) {
      // A type's title is the property that has it.
      if (key === 'messages' || (key === 'title' && 'label' in value)) continue
      if (typeof inner === 'string' && ['label', 'plural', 'short', 'name', 'kind', 'title', 'say', 'text', 'line', 'sub'].includes(key) && !(key === 'kind' && ['flag', 'ref', 'text', 'number', 'choice'].includes(inner))) out.add(inner)
      else words(inner, out)
    }
  }
  return out
}
/** A line that is all figures and units has nothing to translate. */
const wordless = (text: string) => !/[A-Za-z]{2,}/.test(text.replace(/\{[^{}]*\}/g, '').replace(/\b(kW|kWh|bar|m\/s|id)\b/g, ''))

it('tells the first of each type where there are too many to tell', () => {
  const of = (type: string, n: number) => Array.from({ length: n }, (_, i) => ({ type, id: `${type}${i}` }))
  const all = [...of('park', 300), ...of('school', 200), ...of('station', 5)]
  expect(firstOf(all, 505)).toBe(all)
  const told = firstOf(all, 100)
  expect(told).toHaveLength(100)
  expect(['park', 'school', 'station'].map((type) => told.filter((t) => t.type === type).length)).toEqual([48, 47, 5])
  expect(told[0].id).toBe('park0')
})

describe.each(Object.keys(MODELS))('the model %s', (name) => {
  let model: TwinModel
  let shown: Domain
  /** What is there of a type now: a demo's things may come and go. */
  const there = (type: string) => (shown.summary([]) as { entities: { id: string; type: string }[] }).entities.filter((e) => e.type === type).map((e) => e.id)
  const before = domain()
  beforeAll(async () => {
    const read = readModel((await MODELS[name]()).default)
    expect(read.problems).toEqual([])
    model = read.model!
    shown = modelDomain(model)
    setDomain(shown)
    // What a model asks of others is answered here as they answer.
    vi.stubGlobal('fetch', (url: string) => Promise.resolve(Object.hasOwn(ANSWERS, new URL(url).host) ? Response.json(ANSWERS[new URL(url).host]) : Response.error()))
    shown.runtime.start()
    if (model.feeds) await vi.waitFor(() => expect(shown.runtime.link()).toBe('live'))
    for (let i = 0; i < 300; i++) {
      shown.runtime.step(0.2)
      shown.runtime.observe()
    }
  })
  afterAll(() => {
    vi.unstubAllGlobals()
    setLang('en')
    setDomain(before)
  })

  it.each(['zh', 'it'])('says everything in %s too', (lang) => {
    const own = model.messages![lang]
    // What stands in a real town is called what it is called there.
    const names = new Set(model.surroundings ? [model.title, ...model.entities.map((e) => e.properties?.name)] : [])
    expect([...words(model)].filter((text) => !names.has(text) && !wordless(text) && !Object.hasOwn(own, text))).toEqual([])
  })

  it('has a figure for every KPI, of the whole and of each place, and what it says of a place is of that place', () => {
    const { places, kpis } = shown
    expect(places.length).toBeGreaterThan(0)
    for (const ids of [places, ...places.map((id) => [id])]) {
      for (const kpi of kpis(ids)) expect(`${kpi.value} ${kpi.sub}`, kpi.key).not.toMatch(/—|NaN|undefined|Infinity/)
    }
    const where = kpis([places[0]]).map((k) => k.sub)
    if (places.length > 1) expect(where.every((sub) => sub.includes(shown.place(places[0]).name) || /\d sites/.test(sub))).toBe(true)
    else expect(where.every(Boolean)).toBe(true)
  })

  it.each(['en', 'zh', 'it'])('draws each place, each list and a card of each type in %s', (lang) => {
    setLang(lang)
    const { places, List, PlaceDetail, detail, tabs, search } = shown
    const drawn = [renderToString(createElement(PlaceDetail, { id: null }))]
    for (const id of places) drawn.push(renderToString(createElement(PlaceDetail, { id })))
    for (const { key } of tabs(places)) drawn.push(renderToString(createElement(List, { tab: key, sites: places, legend: false })))
    for (const type of Object.keys(model.types)) {
      const [id] = there(type)
      expect(search(id, 7).map((h) => h.ref)).toContainEqual({ kind: type, id })
      drawn.push(renderToString(detail({ kind: type, id })))
    }
    for (const html of drawn) {
      expect(html.length).toBeGreaterThan(100)
      expect(html).not.toMatch(/NaN|undefined|Infinity|\[object/)
    }
  })

  it('knows where everything is, and nothing it was never told of', () => {
    const at = { x: 0, y: 0, z: 0, heading: 0, w: 0, h: 0, d: 0 }
    const now = new Set(Object.keys(model.types).flatMap(there))
    for (const e of model.entities.filter((e) => now.has(e.id))) {
      const ref = { kind: e.type, id: e.id }
      expect(shown.exists(ref)).toBe(true)
      expect(shown.poseOf(ref, at)).toBe(true)
      expect(Object.values(at).every(Number.isFinite)).toBe(true)
      const site = shown.siteOf(ref)
      if (site === undefined) continue
      const { size, origin, floors } = model.places.find((p) => p.id === site)!
      const [w, d] = (model.types[e.type].stands === undefined && floors?.find((f) => f.id === e.floor)?.size) || size
      expect(Math.abs(at.x - origin[0]), e.id).toBeLessThanOrEqual(w / 2)
      expect(Math.abs(at.z - origin[1]), e.id).toBeLessThanOrEqual(d / 2)
    }
    expect(shown.exists({ kind: SITE, id: 'nowhere' })).toBe(false)
    expect(shown.exists({ kind: 'nothing', id: model.entities[0].id })).toBe(false)
    expect(shown.poseOf({ kind: 'nothing', id: 'x' }, at)).toBe(false)
  })

  it('has a body for each type, and shows on it the state it is in', () => {
    for (const [key, type] of Object.entries(model.types)) {
      const { still, status, moving, glass } = bodyOf(type)
      const own = partsOf(type).filter((p) => p.shape === 'plan')
      const parts = [still, status, glass, ...moving.map((m) => m.geometry), ...own].filter((g) => g !== null)
      expect(parts.length, key).toBeGreaterThan(0)
      if (type.status) expect(status !== null || [...moving.map((m) => m.part), ...own].some((p) => p.status || p.shade), key).toBe(true)
    }
    expect(shown.portrait('type:nothing')).toBeNull()
  })

  it('takes back any moment of it, and refuses a recording of something else', () => {
    const { recording, runtime } = shown
    const kept = JSON.parse(JSON.stringify(recording!.capture()))
    // Of a real place the clock goes on by itself, and nothing else does.
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_800_000)
    for (let i = 0; i < 100; i++) runtime.step(0.5)
    later.mockRestore()
    expect(recording!.capture()).not.toEqual(kept)
    expect(recording!.fits(kept)).toBe(true)
    recording!.restore(kept, null, 0)
    expect(recording!.capture()).toEqual(kept)
    expect(recording!.fits({ state: { clock: 1, events: [], entities: { x: { type: 'nothing', properties: {}, place: null } } }, watch: {} } as never)).toBe(false)
    expect(recording!.fits(null)).toBe(false)
  })

  it('knows the way of what moves, round the corners of its route', () => {
    if (!model.routes) return
    const mover = model.entities.find((e) => e.route)!
    const trace = shown.recording.trace!({ kind: mover.type, id: mover.id })!
    const { points, at, length } = pathOf(model.routes[mover.route!])
    const values = (along: number) => [0, 0, 0, mover.place ?? null, null, mover.route!, along]
    const [ox, oz] = mover.place ? shown.place(mover.place).origin : [0, 0]
    const world = (i: number) => ({ x: ox + points[i][0], y: 0, z: oz + points[i][1] })
    expect(trace.corners!(values(at[1] - 1), values(at[1] + 1))).toEqual([world(1)])
    expect(trace.corners!(values(at[1] + 1), values(at[1] + 1))).toEqual([])
    // Past the end, and on from the start.
    expect(trace.corners!(values(length - 1), values(1))).toContainEqual(world(0))
    expect(shown.recording.trace!({ kind: mover.type, id: 'nobody' })).toBeNull()
  })

  it('answers a what-if, and an assumption left as it is changes nothing', async () => {
    // Where nothing is simulated there is nothing to run ahead.
    if (shown.runtime.still!() || model.feeds) return expect(shown.projector).toBeUndefined()
    const { projector, places } = shown
    const [lever] = projector!.levers(null)
    const before = shown.recording!.capture()
    const same = await projector!.run({ site: null, minutes: 60, levers: {} })
    for (const s of same.series) expect(s.scenario, s.key).toEqual(s.baseline)
    const changed = await projector!.run({ site: null, minutes: 120, levers: { [lever.key]: lever.min } })
    expect(changed.series.some((s) => s.scenario.some((n, i) => Math.abs(n - s.baseline[i]) > 1e-6))).toBe(true)
    expect((await projector!.run({ site: places[0], minutes: 60, levers: {} })).series.length).toBeGreaterThan(0)
    // The world shown is not the one it was tried on.
    expect(shown.recording!.capture()).toEqual(before)
  })

  it('carries out what its cards offer, through the one tool, and refuses the rest', async () => {
    if (shown.runtime.still!() || model.feeds) return expect(await shown.runtime.command({ type: 'command', entity: model.entities[0].id, command: 'x' })).toMatchObject({ ok: false })
    const [type, { commands }] = Object.entries(model.types).find(([, t]) => t.commands)!
    const [id] = there(type)
    const answers = []
    for (const id of there(type)) for (const command of Object.keys(commands!)) answers.push(await shown.runtime.command(shown.toCommand('operate', { id, command })!))
    expect(answers).toContainEqual({ ok: true })
    expect(await shown.runtime.command({ type: 'command', entity: 'nobody', command: 'x' })).toMatchObject({ ok: false })
    expect(() => shown.toCommand('operate', { id })).toThrow()
    expect(shown.toCommand('something_else', {})).toBeNull()
  })

  it('tells an assistant what it is and what stands in it', () => {
    const told = shown.summary(shown.alerts()) as { model: { title: string }; sites: unknown[]; entities: unknown[]; more?: number }
    expect(told.model.title).toBe(model.title)
    expect(told.sites).toHaveLength(shown.places.length)
    // Of very many it is told the first of each type, and how many more there are.
    expect(new Set((told.entities as { type: string }[]).map((e) => e.type)).size).toBeGreaterThanOrEqual(new Set(model.entities.map((e) => e.type)).size)
    expect(told.entities.length + (told.more ?? 0)).toBeGreaterThanOrEqual(model.entities.length)
    expect(JSON.parse(JSON.stringify(told))).toEqual(told)
  })
})
