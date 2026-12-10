import { afterEach, describe, expect, it } from 'vitest'
import type { Pose } from '../../sim/view'
import { pickedSize, placePicked, showsThrough } from './picked'
import { indoorSpots } from './spots'

const out = (): Pose => ({ x: NaN, y: NaN, z: NaN, heading: NaN, w: 0, h: 0, d: 0 })

describe('a pick marked inside the hall', () => {
  afterEach(() => indoorSpots.clear())

  it('is not placed until the hall says where it stands', () => {
    expect(placePicked({ kind: 'forklift', id: 'FL-01' }, out())).toBe(false)
    indoorSpots.set('forklift:FL-01', { x: 1, z: 2, heading: 0 })
    expect(placePicked({ kind: 'forklift', id: 'FL-01' }, out())).toBe(true)
    indoorSpots.delete('forklift:FL-01')
    expect(placePicked({ kind: 'forklift', id: 'FL-01' }, out())).toBe(false)
  })

  it('is not marked for what the hall does not show', () => {
    indoorSpots.set('pallet:P-1', { x: 0, z: 0 })
    expect(pickedSize('pallet')).toBeNull()
    expect(placePicked({ kind: 'pallet', id: 'P-1' }, out())).toBe(false)
  })

  it('frames a forklift round its body, ahead of where it stands, as the yard does', () => {
    indoorSpots.set('forklift:FL-02', { x: 10, z: -4, heading: Math.PI / 2 })
    const at = out()
    placePicked({ kind: 'forklift', id: 'FL-02' }, at)
    expect(at.x).toBeCloseTo(10.45)
    expect(at.z).toBeCloseTo(-4)
    expect(at.y).toBe(0)
    expect(at.heading).toBeCloseTo(Math.PI / 2)
    expect([at.w, at.h, at.d]).toEqual(pickedSize('forklift'))
  })

  it('turns a door frame and a truck with the wall they stand at', () => {
    indoorSpots.set('dock:WH-01-D2', { x: 30, z: 5, heading: Math.PI / 2 })
    indoorSpots.set('truck:TRK-1', { x: 37, z: 5, heading: Math.PI / 2 })
    const door = out()
    const truck = out()
    placePicked({ kind: 'dock', id: 'WH-01-D2' }, door)
    placePicked({ kind: 'truck', id: 'TRK-1' }, truck)
    expect([door.x, door.z, door.heading]).toEqual([30, 5, Math.PI / 2])
    expect([truck.x, truck.z, truck.heading]).toEqual([37, 5, Math.PI / 2])
  })

  it('stands a charger upright where its post is, facing nowhere in particular', () => {
    indoorSpots.set('charger:CH-1', { x: -20, z: 3 })
    const at = out()
    expect(placePicked({ kind: 'charger', id: 'CH-1' }, at)).toBe(true)
    expect([at.x, at.z, at.heading]).toEqual([-20, 3, 0])
  })

  it('shows through the racks only for what works among them: forklifts, not docks, trucks or chargers by the walls', () => {
    expect(showsThrough('forklift')).toBe(true)
    for (const kind of ['dock', 'truck', 'charger', 'pallet'] as const) expect(showsThrough(kind)).toBe(false)
  })
})
