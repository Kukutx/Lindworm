import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { domain, setDomain } from '../domain'
import { modelDomain } from '../domains/model'
import { MODELS } from '../domains/model/load'
import { warehouse } from '../domains/warehouse'
import { resetWorld, world } from '../domains/warehouse/sim/world'
import { readModel } from '../twin/model'
import { busiest, runBusy, showsBusy, useBusy } from './busy'
import { openRecording, recordingFile, runWorld, stopReplay } from './replay'
import { useStore } from './useStore'

const run = (seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) runWorld(0.1)
}
/** Counts until it is through. */
const count = () => {
  const was = useBusy.getState().ground
  for (let i = 0; i < 5000 && useBusy.getState().ground === was; i++) runBusy(1 / 60)
  return useBusy.getState()
}

beforeEach(() => {
  setDomain(warehouse)
  resetWorld()
  useStore.setState({ speed: 1 })
})
afterEach(() => {
  useStore.getState().setBusy(false)
  stopReplay()
})

describe('a look at where it has been busy', () => {
  it('counts what the view has watched, of every kind that moved, and again as the world goes on', () => {
    run(60)
    useStore.getState().setBusy(true)
    const { ground, from, to } = count()
    expect(ground!.kindsOf('passes').sort()).toEqual(['forklift', 'truck'])
    expect(to).toBeCloseTo(world.clock, 0)
    expect(to - from).toBeGreaterThan(8)
    // The busiest spot of the trucks is on the ground of a site or a road by it.
    expect(ground!.tops(ground!.sum('passes', 'truck'))).toHaveLength(3)
    run(20)
    for (let i = 0; i < 50; i++) runBusy(0.1)
    expect(count().to).toBeGreaterThan(to)
    useStore.getState().setBusy(false)
    expect(useBusy.getState().ground).toBeNull()
  })

  it('counts a whole recording while one is shown, also of trucks that have left since', () => {
    run(60)
    const gone = new Set(world.trucks.map((t) => t.id))
    run(240)
    expect(world.trucks.some((t) => !gone.has(t.id))).toBe(true)
    const file = recordingFile().join('')
    useStore.getState().setBusy(true)
    const watched = count()
    expect(openRecording(file, 'yard.json')).toBeNull()
    const read = count()
    expect(read.to - read.from).toBeCloseTo(watched.to - watched.from, 5)
    expect(read.ground!.sum('passes', null)).toEqual(watched.ground!.sum('passes', null))
  })

  it('says where a spot is by what stands there, for whoever asks while no card is open', async () => {
    expect(await busiest('passes', null, null)).toBeNull()
    run(240)
    const found = (await busiest('minutes', 'forklift', 'WH-01'))!
    expect(found.kinds).toContain('forklift')
    expect(found.spots.length).toBeGreaterThan(0)
    for (const { near, place, x, z } of found.spots) {
      expect(place).toBe('WH-01')
      expect(['dock', 'charger']).toContain(near!.kind)
      expect(near!.id).toMatch(/^WH-01/)
      const pose = { x: 0, y: 0, z: 0, heading: 0, w: 0, h: 0, d: 0 }
      expect(domain().poseOf(near!, pose)).toBe(true)
      expect(Math.hypot(pose.x - x, pose.z - z)).toBeLessThan(18)
    }
    expect(useBusy.getState().ground).toBeNull()
  })

  it('counts anew when another recording is opened over the one shown', () => {
    run(30)
    const short = recordingFile().join('')
    run(60)
    const long = recordingFile().join('')
    expect(openRecording(long, 'long.json')).toBeNull()
    useStore.getState().setBusy(true)
    const first = count()
    expect(openRecording(short, 'short.json')).toBeNull()
    const second = count()
    expect(second.to).toBeLessThan(first.to - 1)
  })

  it('lies on the loading platform, where the forklifts drive on it', () => {
    run(120)
    useStore.getState().setBusy(true)
    const { ground } = count()
    expect(Math.max(...ground!.strips(ground!.sum('passes', 'forklift')).map((s) => s.y))).toBe(0.5)
  })

  it('counts what goes along a route whose type gives no speed', async () => {
    const model = structuredClone(((await MODELS.factory()) as { default: { types: Record<string, { speed?: unknown; stands?: unknown }>; entities: { type: string; route?: string }[] } }).default)
    for (const type of Object.values(model.types)) for (const key of ['speed', 'stands'] as const) delete type[key]
    const routed = model.entities.find((e) => e.route)!.type
    setDomain(modelDomain(readModel(model).model!))
    expect(showsBusy()).toBe(true)
    expect(domain().kinds[routed].follows).toBe(true)
    run(60)
    useStore.getState().setBusy(true)
    expect(count().ground!.kindsOf('passes')).toContain(routed)
  })

  it('takes the card in turn with a pick and the other looks', () => {
    const { setBusy, setWhatIf, select } = useStore.getState()
    setBusy(true)
    expect(useStore.getState()).toMatchObject({ busy: true, selection: null })
    setWhatIf(true)
    expect(useStore.getState()).toMatchObject({ busy: false, whatIf: true })
    setBusy(true)
    expect(useStore.getState()).toMatchObject({ busy: true, whatIf: false })
    select({ kind: 'truck', id: world.trucks[0].id }, false)
    expect(useStore.getState().busy).toBe(false)
  })

  it('is there for a model in which something moves, and not for one in which nothing does', async () => {
    const load = async (name: string) => modelDomain(readModel(((await MODELS[name]()) as { default: unknown }).default).model!)
    setDomain(await load('microgrid'))
    expect(showsBusy()).toBe(false)
    useStore.getState().setBusy(true)
    expect(useStore.getState().busy).toBe(false)

    setDomain(await load('factory'))
    expect(showsBusy()).toBe(true)
    run(60)
    useStore.getState().setBusy(true)
    const { ground } = count()
    expect(ground!.kindsOf('passes').map((kind) => domain().kinds[kind].label())).toEqual(['Vehicle'])
  })
})
