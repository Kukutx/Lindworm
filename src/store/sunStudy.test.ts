import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { domain, setDomain, type Domain } from '../domain'
import { Shade } from '../twin/shade'
import { cam } from '../scene/camera'
import { countAt, drawMap, lookAt, middle, runSun, setDate, setTrial, settleTrial, tryBuilding, useSun } from './sunStudy'
import { useStore } from './useStore'

// A tower 30 m high, 10 m square, in the middle of nothing, in Bologna.
const shade = new Shade([{ outline: [[-5, -5], [5, -5], [5, 5], [-5, 5]], height: 30 }])
const before = domain()

beforeEach(() => {
  setDomain({ ...before, sun: { at: [44.49, 11.34], north: 0, zone: 'Europe/Rome', shade: () => shade, known: () => true, meet: (from, way, beside) => shade.cast(from, way, Infinity, beside) } } as Domain)
  useStore.getState().setSunStudy(true)
})
afterEach(() => {
  useStore.getState().setSunStudy(false)
  setDomain(before)
})

describe('the sun study', () => {
  it('opens by daylight, with nothing tried and nothing counted', () => {
    const { minutes, trial, point, map } = useSun.getState()
    expect(minutes).toBeGreaterThan(5 * 60)
    expect(minutes).toBeLessThan(21 * 60)
    expect([trial, point, map]).toEqual([null, null, null])
  })
  it('counts on the roof where there is one, and on the ground beside it', () => {
    lookAt([0, 0])
    expect(useSun.getState().point![1]).toBeCloseTo(30.1)
    lookAt([20, 0])
    expect(useSun.getState().point![1]).toBeCloseTo(0.1)
  })
  it('puts a building in the middle of the view, and comes close enough to take hold of it', () => {
    Object.assign(cam, { gx: 100, gz: -50, gzoom: 0.8 })
    const at = middle()
    tryBuilding()
    const { trial } = useSun.getState()
    expect([trial!.x, trial!.z]).toEqual(at)
    expect(cam.gzoom).toBeGreaterThanOrEqual(3)
    expect(middle()[0]).toBeCloseTo(at[0])
    expect(middle()[1]).toBeCloseTo(at[1])
  })
  it('waits where it is not known yet what stands, for the last place asked for', () => {
    let there = false
    setDomain({ ...domain(), sun: { ...domain().sun!, shade: () => (there ? shade : 'soon') } } as Domain)
    useStore.getState().setSunStudy(false)
    useStore.getState().setSunStudy(true)
    lookAt([20, 0])
    expect(useSun.getState()).toMatchObject({ point: null, soon: { point: [20, 0] } })
    // A roof seen from afar is touched: how high it really is is known later.
    countAt([0, 25, 0])
    drawMap([0, 0])
    runSun(1 / 60)
    expect(useSun.getState()).toMatchObject({ point: null, map: null, soon: { point: [0, 0], map: [0, 0] } })
    there = true
    runSun(1 / 60)
    expect(useSun.getState().point![1]).toBeCloseTo(30.1)
    expect(useSun.getState().map).not.toBeNull()
    expect(useSun.getState().soon).toEqual({ point: null, map: null })
    // One that is known is counted where it was touched, a wall at its foot.
    countAt([-6, 0, 0])
    expect(useSun.getState().point).toEqual([-6, 0.1, 0])
  })
  it('waits for a map where a building is by now, not where it was let go of before', () => {
    let there = false
    setDomain({ ...domain(), sun: { ...domain().sun!, shade: () => (there ? shade : 'soon') } } as Domain)
    useStore.getState().setSunStudy(false)
    useStore.getState().setSunStudy(true)
    drawMap([0, 0])
    for (const x of [600, 1200]) {
      setTrial({ x, z: 0, width: 20, depth: 10, height: 20, turn: 0 })
      settleTrial()
    }
    there = true
    runSun(1 / 60)
    expect(useSun.getState().map!.middle).toEqual([1200, 0])
    // With no map asked for, none is drawn for a building either.
    drawMap(null)
    settleTrial()
    expect(useSun.getState()).toMatchObject({ map: null, soon: { map: null } })
  })
  it('takes only a day there is', () => {
    setDate('2026-03-20')
    setDate('soon')
    setDate('2026-13-40')
    expect(useSun.getState().date).toBe('2026-03-20')
  })
  it('works its map out a frame at a time, and lays it round a building put past its middle', () => {
    drawMap([0, 0])
    const first = useSun.getState().map!
    for (let i = 0; i < 2000 && !useSun.getState().map!.done; i++) runSun(1 / 60)
    expect(first.done).toBe(true)
    setTrial({ x: 5, z: 5, width: 20, depth: 10, height: 20, turn: 0 })
    settleTrial()
    expect(useSun.getState().map).toBe(first)
    setTrial({ x: first.size * first.cell, z: 0, width: 20, depth: 10, height: 20, turn: 0 })
    settleTrial()
    expect(useSun.getState().map).not.toBe(first)
  })
  it('plays from before dawn to after dusk and round again', () => {
    setDate('2026-12-21')
    useSun.setState({ playing: true, minutes: 17 * 60 })
    runSun(1)
    // Past dusk, about 16:38, and its half hour.
    expect(useSun.getState().minutes).toBeLessThan(8 * 60)
  })
})
