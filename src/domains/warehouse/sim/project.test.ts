import { beforeEach, describe, expect, it } from 'vitest'
import { leversOf, project } from './project'
import { capture, restore } from './recording'
import { recordHistory } from './history'
import { primeWorld, stepWorld } from './simulation'
import { recordTrend } from './trend'
import { computeAlerts } from './alerts'
import { resetWorld, world } from './world'

const run = (seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) {
    stepWorld(0.1)
    recordHistory()
    recordTrend()
  }
  computeAlerts()
}

beforeEach(() => {
  resetWorld()
  primeWorld()
})

describe('a frame of the yard', () => {
  it('is plain JSON, and put back the yard goes on exactly as it did', () => {
    run(70)
    const kept = capture()
    expect(JSON.parse(JSON.stringify(kept))).toEqual(kept)
    const written = JSON.stringify(kept)
    run(200)
    const after = capture()
    // Nothing the world did since has reached into the frame.
    expect(JSON.stringify(kept)).toBe(written)
    restore(JSON.parse(written))
    expect(capture()).toEqual(kept)
    run(200)
    expect(capture()).toEqual(after)
  })

  it('holds whose turn it is among the forklifts, whenever it is taken', () => {
    let turns = 0
    for (let i = 0; i < 12; i++) {
      run(37)
      const kept = JSON.stringify(capture())
      turns += Object.keys((JSON.parse(kept) as { turns: { crossings: object } }).turns.crossings).length
      run(60)
      const after = capture()
      restore(JSON.parse(kept))
      run(60)
      expect(capture()).toEqual(after)
    }
    expect(turns).toBeGreaterThan(0)
  })

  it('from before trucks had a plan says nothing of one', () => {
    const old = capture() as unknown as { trucks: Record<string, unknown>[] }
    for (const t of old.trucks) for (const key of ['planned', 'arrived', 'delayReason']) delete t[key]
    expect(world.trucks.some((t) => t.planned !== null)).toBe(true)
    restore(old as never)
    expect(world.trucks.every((t) => t.planned === null && t.arrived === null && t.delayReason === null)).toBe(true)
  })

  it("from before the program was called Lindworm has its own carrier's trucks and visits under the name it has now", () => {
    run(70)
    const kept = JSON.stringify(capture())
    const old = kept.replaceAll('"carrier":"lindworm"', '"carrier":"waretrack"')
    expect(old).not.toBe(kept)
    restore(JSON.parse(old))
    expect(capture()).toEqual(JSON.parse(kept))
  })

  it('part of the way to the next, what moves stands between and what is counted is as it was', () => {
    run(30)
    const a = capture()
    const truck = world.trucks.find((t) => t.phase === 'enroute' || t.phase === 'gate' || t.phase === 'docking')!
    const [x, z, clock] = [truck.x, truck.z, world.clock]
    const docks = world.docks.map((d) => d.truckId)
    run(1)
    const [x2, z2, clock2] = [truck.x, truck.z, world.clock]
    const b = capture()
    restore(a, b, 0.25)
    expect(truck.x).toBeCloseTo(x + (x2 - x) * 0.25)
    expect(truck.z).toBeCloseTo(z + (z2 - z) * 0.25)
    expect(world.clock).toBeCloseTo(clock + (clock2 - clock) * 0.25)
    expect(world.docks.map((d) => d.truckId)).toEqual(docks)
  })

  it('goes through midnight by the two minutes there are, where a backend starts its clock again', () => {
    const at = (clock: number) => ({ ...(capture() as object), clock }) as never
    restore(at(1439.5), at(0.5), 0.25)
    expect(world.clock).toBeCloseTo(1439.75)
    restore(at(1439.5), at(0.5), 0.75)
    expect(world.clock).toBeCloseTo(0.25)
  })

  it('writes onto the bays, trucks and forklifts the scene holds, not in their place', () => {
    const held = [...world.docks, ...world.trucks, ...world.forklifts, ...world.chargers]
    const kept = capture()
    run(20)
    restore(kept)
    expect([...world.docks, ...world.trucks, ...world.forklifts, ...world.chargers].every((it, i) => it === held[i])).toBe(true)
  })
})

describe('a what-if for the yard', () => {
  const figure = (answer: ReturnType<typeof project>, key: string) => {
    const s = answer.series.find((x) => x.key === key)!
    return { baseline: s.baseline.at(-1)!, scenario: s.scenario.at(-1)!, first: [s.baseline[0], s.scenario[0]] }
  }
  const ask = (levers: Record<string, number>, site: string | null = null, minutes = 90) => project(capture(), { site, minutes, levers }, 2)

  it('with nothing changed is the same twice', () => {
    const answer = ask({})
    for (const s of answer.series) expect(s.scenario, s.key).toEqual(s.baseline)
    expect(answer.minutes[0]).toBe(0)
    expect(answer.minutes.at(-1)).toBe(90)
  })

  it('and the levers as they stand are nothing changed', () => {
    const answer = ask(Object.fromEntries(leversOf('WH-02').map((l) => [l.key, l.now])), 'WH-02', 60)
    for (const s of answer.series) expect(s.scenario, s.key).toEqual(s.baseline)
  })

  it('goes the way the change points', () => {
    const slow = ask({ handling: 50 })
    expect(figure(slow, 'moved').scenario).toBeLessThan(figure(slow, 'moved').baseline * 0.85)
    const fast = ask({ arrivals: 200 })
    expect(figure(fast, 'moved').scenario).toBeGreaterThan(figure(fast, 'moved').baseline)
    const shut = ask({ bays: 0 }, 'WH-02', 120)
    // The trucks there are finish; nothing follows them.
    expect(figure(shut, 'bays').scenario).toBeLessThan(figure(shut, 'bays').baseline / 4)
    const few = ask({ forklifts: 1 }, 'WH-04', 120)
    expect(figure(few, 'moved').scenario).toBeLessThan(figure(few, 'moved').baseline)
    // Both sides start from the same moment.
    for (const s of few.series.filter((x) => x.key !== 'battery')) expect(s.scenario[0], s.key).toBe(s.baseline[0])
  })

  it('takes more forklifts than there are, and leaves none of them behind', () => {
    const fleet = world.forklifts.length
    const now = leversOf('WH-02').find((l) => l.key === 'forklifts')!
    const before = capture()
    const answer = ask({ forklifts: now.max }, 'WH-02', 60)
    expect(answer.series.find((s) => s.key === 'moved')!.scenario.at(-1)).toBeGreaterThan(0)
    expect(capture()).toEqual(before)
    expect(world.forklifts.length).toBe(fleet)
  })
})
