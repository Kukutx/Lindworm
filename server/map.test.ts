import { describe, expect, it } from 'vitest'
import { readModel } from '../src/twin/model.ts'
import { MAPPED } from './map.ts'
import { draw, heightFor, legendOf, shownIn } from './mapView/draw.ts'
import { createGateway } from './twin.ts'

function site() {
  const { model, problems } = readModel({
    id: 'site',
    title: 'Site',
    places: [
      { id: 'A', name: 'Yard', origin: [0, 0], size: [20, 10], zones: [{ label: 'Gate', at: [-5, 0], size: [8, 4] }] },
      { id: 'B', name: 'House', origin: [40, 0], size: [20, 10], floors: [{ id: 'G', name: 'Ground', y: 0 }, { id: 'U', name: 'Upper', y: 3 }] },
    ],
    types: {
      cart: {
        label: 'Cart',
        size: [4, 1, 2],
        properties: { load: { label: 'Load', unit: 'kg', decimals: 1 }, secret: { label: 'Secret', hidden: true }, driver: { label: 'Driver', kind: 'text' } },
        status: { value: "load > 100 ? 'over' : 'fine'", states: { over: { label: 'Overloaded', tone: 'red' }, fine: { label: 'Fine', tone: 'green' } } },
      },
      room: { label: 'Room', size: [8, 3, 8] },
    },
    entities: [
      { id: 'C1', type: 'cart', place: 'A', at: [5, 0, 90] },
      { id: 'C2', type: 'cart', place: 'B', floor: 'U', at: [0, 0] },
      { id: 'R1', type: 'room', place: 'B', floor: 'U', at: [0, 0] },
    ],
    rules: [{ id: 'over', type: 'cart', when: 'load > 100', severity: 'critical', text: '{id} carries {load} kg' }],
  })
  expect(problems).toEqual([])
  return createGateway({ model: model!, simulate: false, log: () => {} })
}

describe('a twin from above', () => {
  it('gives the ground of each thing on the whole site, and says what nobody has reported yet', () => {
    const gateway = site()
    gateway.ingest([{ id: 'C1', properties: { load: 120.04, secret: 'x' } }])
    gateway.step(0.1)
    const map = gateway.map({ thing: 'C1' })
    expect(map).toMatchObject({ title: 'Site', simulated: false, places: [{ id: 'A', x: 0, w: 20 }, { id: 'B', x: 40, floors: [{ id: 'G' }, { id: 'U' }] }] })
    // A cart 4 by 2 m, turned by a quarter.
    const [xs, zs] = [0, 1].map((k) => map.things[0].shape.filter((_, i) => i % 2 === k))
    expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([4, 6, -2, 2])
    expect(map.things.map((t) => [t.id, t.tone, t.state, t.known])).toEqual([['C1', 'red', 'Overloaded', true], ['C2', null, null, false], ['R1', null, null, false]])
    expect(map.alerts).toEqual([{ thing: 'C1', severity: 'critical', text: 'C1 carries 120 kg' }])
    // Nothing hidden, and nothing made up where there is no reading.
    expect(map.about).toEqual({ id: 'C1', label: 'Cart', state: 'Overloaded', readings: [{ label: 'Load', text: '120 kg' }, { label: 'Driver', text: null }] })
    expect(gateway.map({ place: 'B' }).things.map((t) => t.id)).toEqual(['C2', 'R1'])
    expect(gateway.map({ thing: 'nobody' }).about).toBeUndefined()
  })

  it('leaves out the least pressing where there are too many, and says how many', () => {
    const gateway = site()
    gateway.ingest(Array.from({ length: MAPPED + 50 }, (_, i) => ({ id: `N${i}`, type: 'cart', place: 'A', properties: { load: i === MAPPED + 49 ? 500 : 1 } })))
    gateway.step(0.1)
    const map = gateway.map({})
    expect([map.things.length, map.more]).toEqual([MAPPED, 53])
    expect(map.things[0].id).toBe(`N${MAPPED + 49}`)
  })

  it('is drawn one storey at a time, small things on large ones, with nothing of a name taken for markup', () => {
    const gateway = site()
    gateway.ingest([{ id: '<img src=x onerror=alert(1)>', type: 'cart', place: 'A', properties: { load: 1 } }, { id: 'C2', properties: { load: 200 } }])
    gateway.step(0.1)
    const map = gateway.map({})
    const shot = { width: 600, height: heightFor(map, { width: 600 }) }
    const all = draw(map, shot)
    expect(all).not.toContain('<img')
    expect(all).toContain('data-thing="&lt;img src=x onerror=alert(1)&gt;"')
    expect(all).toContain('House · Ground')
    expect(all).not.toContain('data-thing="C2"')
    expect(all).not.toMatch(/NaN|Infinity|undefined/)

    const upper = { place: 'B', floor: 'U' }
    const drawn = draw(map, { ...shot, ...upper, picked: 'C2' })
    expect(drawn.indexOf('data-thing="R1"')).toBeLessThan(drawn.indexOf('data-thing="C2"'))
    expect(drawn).toContain('class="thing under none unknown" data-thing="R1"')
    expect(drawn).toContain('class="thing red alerted picked" data-thing="C2"')
    expect(shownIn(map, upper).map((t) => t.id)).toEqual(['C2', 'R1'])
    expect(legendOf(map.things)).toEqual([{ tone: 'red', state: 'Overloaded', count: 1 }, { tone: 'green', state: 'Fine', count: 1 }])
  })
})
