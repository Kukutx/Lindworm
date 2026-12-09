import { afterEach, describe, expect, it, vi } from 'vitest'
import { phoneLift } from '../app/layout'
import { ELEVATION, cam, frameScale, panBy, panelShift } from './camera'

describe('centring a selection where the panels leave room', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('on a desktop puts it left of the right-hand card, selected or not, as before', () => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    cam.gaz = 0
    cam.scale = 1
    const [dx, dz] = panelShift(20)
    // At this heading the screen's right is +x on the ground.
    expect(dx).toBeCloseTo(170 / 20)
    expect(dz).toBeCloseTo(0)
    expect(panelShift(20, false)).toEqual([dx, dz])
  })

  it('on a phone lifts it into the strip above the open sheet, and leaves it centred with nothing selected', () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    cam.az = cam.gaz = 0.7
    // Before the first frame: a link's selection must not be framed for the default scale.
    cam.scale = 1
    const [dx, dz] = panelShift(20)
    expect(frameScale(390, 844)).toBeCloseTo(0.39)
    expect(Math.hypot(dx, dz)).toBeCloseTo(phoneLift(844) / (20 * 0.39 * Math.sin(ELEVATION)))
    expect(panelShift(20, false)).toEqual([0, 0])

    // The same move as dragging the view up by the lift: the point goes up the screen.
    cam.x = cam.gx = 0
    cam.z = cam.gz = 0
    cam.zoom = 20
    cam.scale = 0.39
    panBy(0, -phoneLift(844))
    expect(cam.gx).toBeCloseTo(dx)
    expect(cam.gz).toBeCloseTo(dz)
  })
})
