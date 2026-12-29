import { beforeEach, describe, expect, it } from 'vitest'
import { sendCommand } from '../app/command'
import { domain, setDomain } from '../domain'
import { warehouse } from '../domains/warehouse'
import { ROAD_SPEED, resetWorld, world } from '../domains/warehouse/sim/world'
import { TRAIL_MINUTES, openRecording, recordingFile, runWorld, seek, startReplay, stopReplay, wayOf } from './replay'
import { useStore } from './useStore'

const run = (seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) runWorld(0.1)
}

beforeEach(() => {
  stopReplay()
  setDomain(warehouse)
  resetWorld()
  useStore.setState({ speed: 1 })
})

describe('going back in time', () => {
  it('has nothing to show before anything was watched', () => {
    expect(startReplay()).toBe(false)
    expect(useStore.getState().replay).toBeNull()
  })

  it('shows the world as it was, and brings back exactly the present it left', () => {
    run(60)
    const clock = world.clock
    const places = world.trucks.map((t) => [t.id, t.x, t.z])
    run(60)
    const now = JSON.stringify(domain().recording.capture())

    expect(startReplay(clock)).toBe(true)
    useStore.setState({ speed: 0 })
    runWorld(0.1)
    expect(world.clock).toBeCloseTo(clock, 1)
    world.trucks.forEach((t, i) => {
      expect(t.id).toBe(places[i][0])
      expect(Math.hypot(t.x - (places[i][1] as number), t.z - (places[i][2] as number))).toBeLessThan(ROAD_SPEED)
    })

    stopReplay()
    expect(JSON.stringify(domain().recording.capture())).toBe(now)
    expect(useStore.getState()).toMatchObject({ replay: null, speed: 1 })
  })

  it('plays on at the speed the world had, stops at its end, and does not record itself', () => {
    run(100)
    const frames = JSON.parse(recordingFile().join('')).frames.length
    const end = world.clock
    startReplay(end - 10)
    const from = useStore.getState().replay!.at
    run(20)
    // Five seconds to a minute, as the demo runs.
    expect(useStore.getState().replay!.at - from).toBeCloseTo(4, 0)
    run(60)
    expect(useStore.getState().replay!.at).toBe(useStore.getState().replay!.to)
    expect(useStore.getState().speed).toBe(0)
    expect(JSON.parse(recordingFile().join('')).frames.length).toBe(frames)
  })

  it('takes no command, and lets go of what was not there', async () => {
    run(5)
    const early = world.clock
    run(400)
    const late = world.trucks.find((t) => t.phase !== 'scheduled' && Number(t.id.slice(4)) > 2612)!
    useStore.getState().select({ kind: 'truck', id: late.id }, false)
    startReplay(early)
    runWorld(0.1)
    expect(useStore.getState().selection).toBeNull()
    expect(await sendCommand({ type: 'dock.setClosed', dockId: world.docks[0].id, closed: true })).toEqual({ ok: false, reason: 'invalid_state' })
    expect(seek(Number.NaN)).toBe(false)
  })

  it('opens a recording saved before, and says what is wrong with another', () => {
    run(60)
    const file = recordingFile().join('')
    resetWorld()
    expect(openRecording(file, 'shift.json')).toBeNull()
    expect(useStore.getState().replay).toMatchObject({ file: 'shift.json' })
    stopReplay()
    expect(openRecording('nonsense', 'x')).toBeTruthy()
    expect(openRecording(file.replace('"domain":"warehouse"', '"domain":"factory"'), 'x')).toBeTruthy()
    expect(openRecording(file.replaceAll('WH-01:Bay 1', 'WH-01:Bay 9'), 'x')).toBeTruthy()
    expect(useStore.getState().replay).toBeNull()
  })
})

describe('the way a thing has come', () => {
  it('ends where it is, now and in a replay, and goes back no further than it should', () => {
    run(200)
    const f = world.forklifts.find((v) => v.state !== 'charging')!
    const now = wayOf({ kind: 'forklift', id: f.id })!
    const last = now.samples.at(-1)!
    expect(Math.hypot(last.x - f.x, last.z - f.z)).toBeLessThan(5)
    expect(last.at - now.samples[0].at).toBeGreaterThan(TRAIL_MINUTES - 1)
    expect(last.at - now.samples[0].at).toBeLessThan(TRAIL_MINUTES + 1)
    startReplay(world.clock - 10)
    runWorld(0.1)
    const then = wayOf({ kind: 'forklift', id: f.id })!
    expect(then.samples.at(-1)!.at).toBeLessThan(last.at - 9)
    expect(Math.hypot(then.samples.at(-1)!.x - f.x, then.samples.at(-1)!.z - f.z)).toBeLessThan(5)
  })

  it('is only of the truck asked for, not of the one before it on its bay', () => {
    run(400)
    for (const truck of world.trucks.filter((v) => v.phase !== 'scheduled')) {
      const { samples } = wayOf({ kind: 'truck', id: truck.id })!
      expect(samples.length).toBeGreaterThan(0)
      // A jump from where one left the map to where the next comes in would be a hundred metres.
      for (let i = 1; i < samples.length; i++) expect(Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z)).toBeLessThan(ROAD_SPEED * 2)
    }
  })

  it('is not made of a way the picture only acts out, under a backend that reports no position', () => {
    run(20)
    const f = world.forklifts[0]
    const authority = world.authority
    world.authority = 'remote'
    expect(wayOf({ kind: 'forklift', id: f.id })!.samples).toEqual([])
    world.forklifts[0].fix = { x: 1, z: 2, heading: null }
    world.authority = authority
    run(2)
    world.authority = 'remote'
    expect(wayOf({ kind: 'forklift', id: f.id })!.samples.length).toBeGreaterThan(0)
    // Not reported for a moment: it has gone a way nobody saw, which is not joined up.
    world.authority = authority
    f.fix = null
    run(2)
    f.fix = { x: 1, z: 2, heading: null }
    run(2)
    world.authority = 'remote'
    expect(new Set(wayOf({ kind: 'forklift', id: f.id })!.samples.map((s) => s.run)).size).toBe(2)
    world.authority = authority
    world.forklifts[0].fix = null
    expect(wayOf({ kind: 'dock', id: world.docks[0].id })).toBeNull()
  })
})
