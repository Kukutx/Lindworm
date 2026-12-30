import { afterEach, describe, expect, it, vi } from 'vitest'
import { mapMessage } from './mapping'
import { readModel, type FeedModel } from './model'
import { publicFeed } from './publicFeed'

const PARKS: FeedModel = {
  url: 'https://data.example.org/parks',
  every: 60,
  mapping: { items: 'results', id: 'name', type: 'park', forget: 0, properties: { free: 'free' } },
}
const answer = (body: unknown, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 503, json: () => Promise.resolve(body) } as Response)
const settle = () => vi.advanceTimersByTimeAsync(0)

describe('publicFeed', () => {
  afterEach(() => vi.useRealTimers())
  const open = (feeds: FeedModel[], ask: (url: string) => Promise<Response>) => {
    vi.useFakeTimers()
    const [messages, links]: [unknown[], boolean[]] = [[], []]
    const asked = vi.fn((url: string, _init?: RequestInit) => ask(url))
    const feed = publicFeed(feeds, () => 600, asked as unknown as typeof fetch)
    const stop = feed.subscribe((m) => messages.push(m), (up) => links.push(up))
    return { feed, stop, messages, links, asked }
  }

  it('is there once something has answered, and knows what it was told', async () => {
    const { feed, stop, links, asked } = open([PARKS], () => answer({ results: [{ name: 'A', free: 12 }] }))
    await settle()
    expect(links).toEqual([true])
    expect(await feed.snapshot()).toMatchObject({ clock: 600, entities: [{ id: 'A', type: 'park', properties: { free: 12 } }] })
    // Nothing of the reader goes along.
    expect(asked.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    stop()
  })
  it('asks again when its time has come, and says what is no longer named', async () => {
    let list = [{ name: 'A', free: 12 }, { name: 'B', free: 3 }]
    const { feed, stop, messages, asked } = open([PARKS], () => answer({ results: list }))
    await settle()
    list = [{ name: 'A', free: 11 }]
    messages.length = 0
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toHaveBeenCalledTimes(2)
    expect(messages).toEqual([expect.objectContaining({ type: 'clock' }), expect.objectContaining({ type: 'entity', entity: expect.objectContaining({ id: 'A', properties: { free: 11 } }) }), expect.objectContaining({ type: 'gone', id: 'B' })])
    // Who starts over is told as well: a thing the model lists would be there again.
    expect(await feed.snapshot()).toMatchObject({ entities: [{ id: 'A' }], gone: ['B'] })
    list = [{ name: 'A', free: 11 }, { name: 'B', free: 1 }]
    await vi.advanceTimersByTimeAsync(60_000)
    expect((await feed.snapshot()).gone).toBeUndefined()
    stop()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(asked).toHaveBeenCalledTimes(3)
  })
  it('is offline only while none of them answers', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    let down = true
    const { stop, links } = open([PARKS, { ...PARKS, url: 'https://air.example.org/now' }], (url) => answer({ results: [{ name: 'A', free: 1 }] }, !(down && url.includes('data')) && !(down && url.includes('air'))))
    await settle()
    expect(links).toEqual([false])
    down = false
    await vi.advanceTimersByTimeAsync(60_000)
    expect(links).toEqual([false, true])
    expect(said).toHaveBeenCalledTimes(2)
    said.mockRestore()
    stop()
  })
  it('is told nothing', async () => {
    const { feed, stop } = open([PARKS], () => answer({ results: [] }))
    expect(await feed.send({ type: 'command', entity: 'A', command: 'close' })).toEqual({ ok: false, reason: 'forbidden' })
    stop()
  })
})

describe('a model that names feeds', () => {
  const model = { id: 'm', title: 'M', places: [{ id: 'P', name: 'P', origin: [0, 0], size: [1, 1] }], types: {}, entities: [] }
  it('is read', () => expect(readModel({ ...model, feeds: [PARKS] }).problems).toEqual([]))
  it('is refused with what is wrong with them', () => {
    const { problems } = readModel({ ...model, feeds: [{ url: 'http://x.example', every: 1, mapping: { idd: 'a' } }, { ...PARKS, mapping: { id: 'a', itmes: 'x' } }] })
    expect(problems).toEqual(["feeds[0].url: expected an https address", "feeds[0].every: expected seconds, at least 20: these are other people's servers", 'feeds[0].mapping: expected a mapping, with the path of the "id" at least, or "tags"', 'feeds[1].mapping.itmes: there is no such setting'])
  })
})

describe('the forms cities publish in, by a mapping', () => {
  it('reads NGSI-LD, as context brokers answer it', () => {
    // As in ETSI GS CIM 009 and the Smart Data Models' OffStreetParking.
    const entity = { id: 'urn:ngsi-ld:OffStreetParking:P1', type: 'OffStreetParking', availableSpotNumber: { type: 'Property', value: 47, observedAt: '2026-12-30T10:00:00Z' }, location: { type: 'GeoProperty', value: { type: 'Point', coordinates: [11.3426, 44.4938] } } }
    const [report] = mapMessage([entity], { id: 'id', type: { path: 'type', names: { OffStreetParking: 'park' } }, at: 'availableSpotNumber.observedAt', pose: { lon: 'location.value.coordinates.0', lat: 'location.value.coordinates.1', origin: [44.4938, 11.3426] }, properties: { free: 'availableSpotNumber.value' } })
    expect(report).toMatchObject({ id: entity.id, type: 'park', at: Date.UTC(2026, 11, 30, 10), properties: { free: 47 } })
    expect(report).toHaveProperty('pose.x', expect.closeTo(0, 6))
  })
  it('reads OGC SensorThings, a stream with its latest observation', () => {
    const answer = { value: [{ '@iot.id': 7, name: 'PM10', Thing: { name: 'Porta San Felice' }, Observations: [{ result: 21.5, phenomenonTime: '2026-12-30T09:00:00Z' }] }] }
    expect(mapMessage(answer, { items: 'value', only: { name: 'PM10' }, id: 'Thing.name', at: 'Observations.0.phenomenonTime', properties: { pm10: 'Observations.0.result' } })).toEqual([{ id: 'Porta San Felice', at: Date.UTC(2026, 11, 30, 9), properties: { pm10: 21.5 } }])
  })
})
