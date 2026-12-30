import { describe, expect, it } from 'vitest'
import { Recorder, apply, diff, type Json } from './recorder'

const same = (a: Json, b: Json) => {
  const patch = diff(a, b)
  expect(patch === null ? a : apply(a, patch)).toEqual(b)
  return patch
}

describe('what changed between two states', () => {
  it('is only what changed, and makes the one from the other', () => {
    const a = { clock: 1, trucks: [{ id: 'A', x: 1 }, { id: 'B', x: 2 }], note: 'x' }
    const b = { clock: 2, trucks: [{ id: 'A', x: 1 }, { id: 'B', x: 3 }], more: null }
    const before = structuredClone(a)
    expect(same(a, b)).toEqual({ k: { clock: { v: 2 }, trucks: { k: { 1: { k: { x: { v: 3 } } } } }, more: { v: null } }, x: ['note'] })
    expect(a).toEqual(before)
    expect(diff(a, structuredClone(a))).toBeNull()
    same([1, 2], [1, 2, 3])
    same({ a: [1] }, { a: { 0: 1 } })
    same({ a: null }, { a: {} })
    same(null, { a: 1 })
  })
})

describe('a recording', () => {
  const world = (n: number): Json => ({ n, things: Array.from({ length: 5 }, (_, i) => ({ id: i, x: i === n % 5 ? n : 0 })), list: Array.from({ length: n % 4 }, (_, i) => i) })
  const made = (frames: number, options = {}) => {
    const r = new Recorder({ every: 1, keep: 1000, keyEvery: 10, ...options })
    for (let n = 0; n < frames; n++) r.take(n, world(n))
    return r
  }

  it('gives back every state it took, in any order asked', () => {
    const r = made(57)
    expect(r.span).toEqual({ from: 0, to: 56 })
    for (let n = 0; n < 57; n++) expect(r.at(n)!.state, `on from ${n}`).toEqual(world(n))
    for (const n of [56, 3, 30, 29, 28, 0, 41]) expect(r.at(n)!.state, `jumping to ${n}`).toEqual(world(n))
  })

  it('says between which two states a moment lies, and how far', () => {
    const r = made(20)
    expect(r.at(7.25)).toEqual({ state: world(7), next: world(8), k: 0.25 })
    // Across a key frame.
    expect(r.at(9.5)).toEqual({ state: world(9), next: world(10), k: 0.5 })
    // Outside what is kept, the nearest there is.
    expect(r.at(-5)).toEqual({ state: world(0), next: null, k: 0 })
    expect(r.at(99)).toEqual({ state: world(19), next: null, k: 0 })
    expect(new Recorder().at(3)).toBeNull()
  })

  it('reads a few places through it, the same as from whole states', () => {
    const state = (n: number): Json => ({ n, list: [{ x: n * 1.5, fix: n > 20 && n < 40 ? { x: n / 3 } : null }], ...(n % 7 ? { odd: { place: `p${n % 3}`, x: n / 7 } } : {}) })
    const r = new Recorder({ every: 1, keep: 60, keyEvery: 10 })
    for (let n = 0; n < 100; n++) r.take(n, state(n))
    const paths = [['list', '0', 'x'], ['list', '0', 'fix', 'x'], ['odd', 'place'], ['odd', 'x'], ['nothing', 'here']]
    const wants = (n: number) => {
      const { list, odd } = state(n) as { list: { x: number; fix: { x: number } | null }[]; odd?: { place: string; x: number } }
      return [list[0].x, list[0].fix?.x, odd?.place, odd?.x, undefined]
    }
    for (const recorder of [r, Recorder.open(JSON.parse(JSON.stringify(r.save('w'))), 'w')]) {
      const seen: [number, unknown[]][] = []
      recorder.read(paths, 47, 93, (at, values) => seen.push([at, [...values]]))
      expect(seen.map(([at]) => at)).toEqual(Array.from({ length: 47 }, (_, i) => 47 + i))
      for (const [at, values] of seen) expect(values, `at ${at}`).toEqual(wants(at))
    }
    let first = -1
    r.read(paths, -5, 50, (at) => (first = first < 0 ? at : first))
    expect(first).toBe(r.span!.from)
  })

  it('knows every key there has been under a path, also of what came and went between two whole states', () => {
    const r = new Recorder({ every: 0, keep: Infinity, keyEvery: 100 })
    const take = (at: number, ...ids: string[]) => r.take(at, { state: { things: Object.fromEntries(ids.map((id) => [id, { x: at, name: `${id}${at}` }])) } })
    take(0, 'a')
    take(1, 'a', 'b')
    take(2, 'a')
    take(3, 'c')
    expect(r.keysUnder(['state', 'things']).sort()).toEqual(['a', 'b', 'c'])
    expect(r.keysUnder(['state', 'things', 'b'])).toEqual(['x', 'name'])
    expect(r.keysUnder(['state', 'nothing'])).toEqual([])
    const seen: unknown[] = []
    r.read([['state', 'things', 'b', 'x'], ['state', 'things', 'a', 'x'], ['state', 'things', 'a', 'x']], 0, 3, (at, values) => seen.push([at, ...values]))
    expect(seen).toEqual([[0, undefined, 0, 0], [1, 1, 1, 1], [2, undefined, 2, 2], [3, undefined, undefined, undefined]])
  })

  it('lets go of what is too old, and still gives back what it keeps', () => {
    const r = made(100, { keep: 25 })
    const { from, to } = r.span!
    expect(to).toBe(99)
    // At least what was asked for, at most one key frame's stretch more.
    expect(to - from).toBeGreaterThanOrEqual(25)
    expect(to - from).toBeLessThan(25 + 10)
    for (let n = from; n <= to; n++) expect(r.at(n)!.state).toEqual(world(n))
  })

  it('goes on past midnight, and passes over a clock that is put back a little', () => {
    const r = new Recorder({ every: 1 })
    r.take(1438, 'a')
    r.take(1439, 'b')
    expect(r.due(1439.5)).toBe(false)
    expect(r.due(0.2)).toBe(true)
    r.take(0.2, 'c')
    r.take(1.5, 'd')
    expect(r.span).toEqual({ from: 1438, to: 1441.5 })
    r.take(1, 'late')
    expect(r.at(1441.5)!.state).toBe('d')
    expect(r.length).toBe(4)
  })

  it('holds no more than it has room for, however large the state', () => {
    const big = (n: number): Json => Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`thing-${i}`, { a: n + i, b: (n * i) / 7 }]))
    const r = new Recorder({ every: 1, keep: 1e6, keyEvery: 10, room: 200_000 })
    for (let n = 0; n < 400; n++) r.take(n, big(n))
    expect(r.bytes).toBeLessThanOrEqual(200_000)
    expect(r.span!.to).toBe(399)
    expect(r.span!.from).toBeGreaterThan(300)
    const { from, to } = r.span!
    for (let n = from; n <= to; n++) expect(r.at(n)!.state).toEqual(big(n))
  })

  it('forgets the places of things that have gone', () => {
    const passing = (n: number): Json => Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`T-${n - (n % 2) + i * 2}`, { a: n, b: n / 3 }]))
    const r = new Recorder({ every: 1, keep: 20, keyEvery: 5 })
    let most = 0
    const parts: string[] = []
    let half: Iterator<string> | undefined
    for (let n = 0; n < 6000; n++) {
      r.take(n, passing(n))
      most = Math.max(most, r.bytes)
      // One that is on its way to a file meanwhile is as it was.
      if (n === 3000) half = r.write('plant')[Symbol.iterator]()
    }
    for (let part = half!.next(); !part.done; part = half!.next()) parts.push(part.value)
    expect(most).toBeLessThan(500_000)
    expect(r.save('plant').spots.length).toBeLessThan(2000)
    const { from, to } = r.span!
    for (let n = from; n <= to; n++) expect(r.at(n)!.state).toEqual(passing(n))
    const then = Recorder.open(JSON.parse(parts.join('')), 'plant')
    expect(then.span!.to).toBe(3000)
    for (let n = then.span!.from; n <= 3000; n++) expect(then.at(n)!.state).toEqual(passing(n))
  })

  it('keeps every kind of figure to the digit', () => {
    const odd = [0, -0.5, 1 / 3, 1e-9, 123456.7891, 2 ** 31, -(2 ** 40), 1e300, 214748.3647, 0.1 + 0.2]
    const state = (n: number): Json => ({ x: odd[n % odd.length], y: { z: -odd[(n * 3) % odd.length] }, t: n % 3 ? n : 'text', on: n % 2 === 0, no: n % 4 ? null : 1 })
    const r = new Recorder({ every: 1, keyEvery: 7 })
    for (let n = 0; n < 60; n++) r.take(n, state(n))
    const back = Recorder.open(JSON.parse([...r.write('plant')].join('')), 'plant')
    for (let n = 0; n < 60; n++) for (const rec of [r, back]) expect(JSON.parse(JSON.stringify(rec.at(n)!.state))).toEqual(JSON.parse(JSON.stringify(state(n))))
  })

  it('reads a file of the form before this one, and of the name', () => {
    const file = { waretrack: 'recording', version: 1, domain: 'plant', frames: [{ at: 0, state: { a: 1, b: { c: 2 } } }, { at: 1, patch: { k: { b: { k: { c: { v: 3 } } } } } }, { at: 2, patch: null }] }
    const back = Recorder.open(file, 'plant')
    expect([0, 1, 2].map((n) => back.at(n)!.state)).toEqual([{ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } }, { a: 1, b: { c: 3 } }])
  })

  it('goes to a file and back; another domain’s, or a damaged one, is refused in words', () => {
    const file = JSON.parse(JSON.stringify(made(33).save('plant')))
    const back = Recorder.open(file, 'plant')
    for (const n of [0, 12, 32]) expect(back.at(n)!.state).toEqual(world(n))
    expect(() => Recorder.open(file, 'other')).toThrow('a recording of "plant"')
    expect(() => Recorder.open({ hello: 1 }, 'plant')).toThrow('not a recording')
    expect(() => Recorder.open(null, 'plant')).toThrow('not a recording')
    expect(() => Recorder.open({ ...file, version: 9 }, 'plant')).toThrow('version 9')
    expect(() => Recorder.open({ ...file, frames: file.frames.slice(1) }, 'plant')).toThrow('without a beginning')
    expect(() => Recorder.open({ ...file, frames: [...file.frames, file.frames[0]] }, 'plant')).toThrow('damaged')
    expect(() => Recorder.open({ ...file, frames: [] }, 'plant')).toThrow('empty')
  })
})
