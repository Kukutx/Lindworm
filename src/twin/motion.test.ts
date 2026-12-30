import { describe, expect, it } from 'vitest'
import { readModel, type TwinModel } from './model'
import { Motions } from './motion'
import { advance, prime } from './simulate'
import { TwinState } from './state'

const S = 1000

describe('how a thing moves, by where it was', () => {
  it('takes a way shorter than the error of a position for none, however long it goes on', () => {
    const motions = new Motions()
    const heard = Array.from({ length: 60 }, (_, i) => motions.take('bus', { x: i % 2 ? 4 : 0, z: 0, within: 5 }, i * S, i * S))
    expect(heard.some((m) => m?.pace)).toBe(false)
    expect(heard).toContainEqual({ pace: 0 })
  })

  it('still sees somebody walk by positions that bad', () => {
    const motions = new Motions()
    const paces = Array.from({ length: 30 }, (_, i) => motions.take('p', { x: 0, z: 1.4 * i, within: 5 }, i * S, i * S)).filter((m) => m !== null)
    expect(paces.length).toBeGreaterThan(3)
    for (const m of paces) expect(m).toEqual({ pace: expect.closeTo(84, 5), heading: 0 })
  })

  it('goes by when it was measured, not by when that came in', () => {
    const motions = new Motions()
    motions.take('t', { x: 0, z: 0 }, 0, 50 * S)
    expect(motions.take('t', { x: 20, z: 0 }, 10 * S, 50 * S)).toEqual({ pace: 120, heading: 90 })
    // One from before, late: it tells nothing.
    expect(motions.take('t', { x: 10, z: 0 }, 5 * S, 51 * S)).toBeNull()
  })

  it('gives one that is seldom heard of longer before it is taken to stand', () => {
    const motions = new Motions()
    for (const t of [0, 60, 120]) motions.take('ship', { x: t * 5, z: 0 }, t * S, t * S)
    expect([motions.quiet('ship', 200 * S), motions.quiet('ship', 301 * S), motions.quiet('nobody', 0)]).toEqual([false, true, true])
  })
})

describe('the pace of a thing', () => {
  const model = readModel({
    id: 'm',
    title: 'M',
    places: [{ id: 'A', name: 'A', origin: [0, 0], size: [40, 40] }, { id: 'B', name: 'B', origin: [50, 0], size: [40, 40] }],
    types: { cart: { label: 'Cart', size: [1, 1, 1], speed: '90', line: '{pace / 60 | 1} m/s' }, load: { label: 'Load', size: [1, 1, 1], stands: 'on', properties: { on: { label: 'On', kind: 'ref' } } } },
    routes: { r: { points: [[0, 0], [30, 0]], loop: false } },
    entities: [{ id: 'C', type: 'cart', place: 'A', route: 'r' }, { id: 'D', type: 'cart', place: 'A', at: [0, 0] }, { id: 'L', type: 'load', place: 'A', at: [0, 0], properties: { on: 'C' } }],
    kpis: [{ key: 'pace', label: 'Pace', value: "avg('cart.pace')" }],
  }).model as TwinModel

  it('is that of its route in the demo, and what it carries has it too', () => {
    const state = new TwinState(model)
    prime(state)
    advance(state, 0.1)
    expect(['C', 'D', 'L'].map((id) => state.value('pace', state.entities.get(id)!))).toEqual([90, 0, 90])
    expect(state.value("avg('cart.pace')", null)).toBe(45)
  })

  it('is not measured from one place to another', () => {
    const state = new TwinState(model, true)
    state.report({ id: 'D', pose: { x: 0, z: 0 } }, 0)
    state.report({ id: 'D', place: 'B', pose: { x: 20, z: 0 } }, 2 * S)
    expect(state.entities.get('D')).toMatchObject({ pace: 0, moving: false, heading: 0 })
    state.report({ id: 'D', pose: { x: 24, z: 0, heading: 10 } }, 4 * S)
    expect(state.entities.get('D')).toMatchObject({ pace: 120, moving: true, heading: 10 })
    state.report({ id: 'D', pose: { x: 28, z: 0, pace: 0 } }, 6 * S)
    expect(state.entities.get('D')).toMatchObject({ pace: 0, moving: false })
    // Said apart: first that it has moved, then where it is there.
    state.report({ id: 'D', place: 'A' }, 7 * S)
    state.report({ id: 'D', pose: { x: -15, z: 0 } }, 8 * S)
    expect(state.entities.get('D')).toMatchObject({ x: -15, pace: 0, moving: false })
  })
})
