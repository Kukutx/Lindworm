import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHONE_PEEK, PHONE_TOP, phoneLift } from '../app/layout'
import { ELEVATION, cam, frameScale, holdInHall, liftAt, panBy, panelShift, sheetLift, siteInView } from './camera'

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

describe('the view inside a hall', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    cam.bounds = null
  })
  const hall = { x0: -20, x1: 20, z0: -6015, z1: -5973, zoomMin: 10 }

  it('on a phone keeps a pick at the front wall above the open sheet, and holds the plain view in the hall', () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    cam.az = cam.gaz = 0.7
    cam.gzoom = 20
    cam.bounds = { ...hall }
    // A bay on the front wall, lifted above the sheet: the lift reaches past the hall's edge and is kept.
    const [dx, dz] = panelShift(20, true)
    expect(-5975 + dz).toBeGreaterThan(hall.z1)
    cam.gx = 4 + dx
    cam.gz = -5975 + dz
    holdInHall(sheetLift())
    expect(cam.gx).toBeCloseTo(4 + dx)
    expect(cam.gz).toBeCloseTo(-5975 + dz)
    // What is seen above the sheet is still held over the hall.
    cam.gz = -5900 + dz
    holdInHall(sheetLift())
    expect(cam.gz).toBeCloseTo(hall.z1 + dz)
    // With no lift held, the view is held as before.
    cam.gz = -5975 + dz
    holdInHall(0)
    expect(cam.gz).toBeCloseTo(hall.z1)
    cam.gzoom = 2
    holdInHall(0)
    expect(cam.gzoom).toBe(hall.zoomMin)
  })

  it('on a desktop holds the point left of the right-hand panel in the hall, so a pick by a wall is framed there', () => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    cam.gaz = 0.7
    cam.gzoom = 20
    // Still easing towards that zoom: the hold follows the goal, so the goal does not creep meanwhile.
    cam.zoom = 5
    cam.scale = 1
    cam.bounds = { ...hall }
    expect(sheetLift()).toBe(0)
    const [dx, dz] = panelShift()
    // A bay on the side wall, centred left of the panel: the shift reaches past the wall and is kept.
    cam.gx = hall.x1 + dx
    cam.gz = -5990 + dz
    holdInHall(sheetLift())
    expect(cam.gx).toBeCloseTo(hall.x1 + dx)
    expect(cam.gz).toBeCloseTo(-5990 + dz)
    // Beyond the hall, the point left of the panel stops at its edge.
    cam.gx = 30
    cam.gz = -5900
    holdInHall(sheetLift())
    expect(cam.gx).toBeCloseTo(hall.x1 + dx)
    expect(cam.gz).toBeCloseTo(hall.z1 + dz)
    cam.gx = -30
    cam.gz = -6100
    holdInHall(sheetLift())
    expect(cam.gx).toBeCloseTo(hall.x0 + dx)
    expect(cam.gz).toBeCloseTo(hall.z0 + dz)
  })
})

describe('which site is in view', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("on a phone with the sheet open over a site's home view, is that site", async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    const { SITES, SITE_ORDER } = await import('../data/sites')
    const { siteFrame } = await import('./camera')
    const { world } = await import('../sim/world')
    for (const id of SITE_ORDER) {
      const home = siteFrame(
        SITES[id],
        world.docks.filter((d) => d.siteId === id),
        world.chargers.filter((c) => c.siteId === id),
      )
      // Its home view, and a pick there at the zoom a pick moves in to.
      for (const zoom of [home.zoom, 19]) {
        cam.az = cam.gaz = home.az
        cam.zoom = cam.gzoom = zoom
        const [dx, dz] = liftAt(sheetLift(), zoom)
        cam.x = home.x + dx
        cam.z = home.z + dz
        expect(siteInView(sheetLift()), `${id} at ${zoom.toFixed(1)}`).toBe(id)
      }
    }
  })

  it('is measured as the camera stands mid-turn, not where it is turning to', async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    const { SITES } = await import('../data/sites')
    const [ox, oz] = SITES['WH-02'].origin
    cam.zoom = cam.gzoom = 12
    // A key turned the goal a quarter; the camera has not followed yet.
    cam.az = 0.9
    cam.gaz = 0.9 + Math.PI / 2
    const [dx, dz] = liftAt(sheetLift(), 12, cam.az)
    cam.x = ox + dx
    cam.z = oz + dz
    expect(siteInView(sheetLift())).toBe('WH-02')
  })

  it('is none far from every site', () => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    cam.x = 5000
    cam.z = 5000
    expect(siteInView(0)).toBeNull()
  })
})

describe('home and network views on a phone', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Where a ground point (x, z, height) lands on screen for a view, by the rig's axes.
  const onScreen = (f: { x: number; z: number; zoom: number; az: number }, [x, z, y]: number[], w: number, h: number) => {
    const px = f.zoom * frameScale(w, h)
    const [sin, cos] = [Math.sin(f.az), Math.cos(f.az)]
    const across = (x - f.x) * cos - (z - f.z) * sin
    const down = ((x - f.x) * sin + (z - f.z) * cos) * Math.sin(ELEVATION) - y * Math.cos(ELEVATION)
    return [w / 2 + across * px, h / 2 + down * px]
  }

  it('keeps every building, the trucks at its bays and the forklifts on their chargers between the top panels and the sheet', async () => {
    const { SITES, SITE_ORDER } = await import('../data/sites')
    const { world } = await import('../sim/world')
    const { primeWorld } = await import('../sim/simulation')
    primeWorld()
    const { siteFrame } = await import('./camera')
    const { chargerGeo, forkliftBodyGeo, forkliftForksGeo } = await import('./models')
    const bounds = (g: { computeBoundingBox(): void; boundingBox: import('three').Box3 | null }) => (g.computeBoundingBox(), g.boundingBox!)
    const lift = bounds(forkliftBodyGeo()).clone().union(bounds(forkliftForksGeo()))
    const post = bounds(chargerGeo())
    for (const [w, h] of [
      [360, 740],
      [390, 844],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      for (const id of SITE_ORDER) {
        const s = SITES[id]
        const bays = world.docks.filter((d) => d.siteId === id)
        const chargers = world.chargers.filter((c) => c.siteId === id)
        const f = siteFrame(s, bays, chargers)
        // Never closer than the desktop's own view of it.
        expect(f.zoom).toBeLessThanOrEqual(s.zoom + 1e-9)
        const { c, s: size } = s.bounds
        const corners = [-1, 1].flatMap((dx) => [-1, 1].map((dz) => [s.origin[0] + c[0] + (dx * size[0]) / 2, s.origin[1] + c[2] + (dz * size[2]) / 2, 0]))
        // Each forklift as drawn, at the place it rests (heading 0), and each charger.
        const forklifts = world.forklifts
          .filter((f) => f.siteId === id)
          .flatMap((f) => [lift.min.x, lift.max.x].flatMap((dx) => [lift.min.z, lift.max.z].map((dz) => [f.homeX + dx, f.homeZ + dz, lift.max.y])))
          .concat(chargers.flatMap((ch) => [post.min.x, post.max.x].flatMap((dx) => [post.min.z, post.max.z].map((dz) => [ch.x + dx, ch.z + dz, post.max.y]))))
        for (const p of [...corners, ...bays.map((b) => [b.x, b.z, 0]), ...forklifts]) {
          const [sx, sy] = onScreen(f, p, w, h)
          const where = `${id} at ${w}: ${p.map((v) => v.toFixed(1))}`
          // Within the frame's own margin (16 px a side), so what it models is what is drawn.
          expect(sx, where).toBeGreaterThanOrEqual(15)
          expect(sx, where).toBeLessThanOrEqual(w - 15)
          expect(sy, where).toBeGreaterThanOrEqual(PHONE_TOP + 15)
          expect(sy, where).toBeLessThanOrEqual(h - PHONE_PEEK - 15)
        }
      }
    }
  })

  it('leaves room for the site names in the network view', async () => {
    const { SITES, SITE_ORDER } = await import('../data/sites')
    const { overviewFrame } = await import('./camera')
    const [w, h] = [390, 844]
    vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
    const f = overviewFrame(SITE_ORDER.map((id) => SITES[id]))
    const ys: number[] = []
    for (const id of SITE_ORDER) {
      const s = SITES[id]
      const [sx, sy] = onScreen(f, [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]], w, h)
      ys.push(sy)
      // A name about 200 px wide, standing above its anchor.
      expect(sx).toBeGreaterThanOrEqual(100 - 1e-6)
      expect(sx).toBeLessThanOrEqual(w - 100 + 1e-6)
      expect(sy).toBeGreaterThanOrEqual(PHONE_TOP + 40)
      expect(sy).toBeLessThanOrEqual(h - PHONE_PEEK)
    }
    // Their middle mid-strip, a little low for the names above them; not mid-screen, half behind the top panels.
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo((PHONE_TOP + h - PHONE_PEEK) / 2 + 20, 3)
  })

  it('stays a network view however few sites there are, within the zoom the rig allows', async () => {
    const { SITES, SITE_ORDER } = await import('../data/sites')
    const { OVERVIEW_LEAVE, ZOOM_MIN, overviewFrame } = await import('./camera')
    for (const [w, h] of [[390, 844], [599, 900], [560, 320]]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      for (const ids of [[SITE_ORDER[0]], [SITE_ORDER[1], SITE_ORDER[4]], SITE_ORDER]) {
        const { zoom } = overviewFrame(ids.map((id) => SITES[id]))
        expect(zoom).toBeLessThan(OVERVIEW_LEAVE)
        expect(zoom).toBeGreaterThanOrEqual(ZOOM_MIN - 1e-9)
      }
    }
  })

  it('keeps the desktop views as they were set', async () => {
    const { SITES, SITE_ORDER } = await import('../data/sites')
    const { HOME_AZIMUTH, OVERVIEW, overviewFrame, siteFrame } = await import('./camera')
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    const s = SITES['WH-01']
    expect(siteFrame(s, [])).toEqual({ x: s.origin[0] + s.focus[0], z: s.origin[1] + s.focus[1], zoom: s.zoom, az: HOME_AZIMUTH + (s.turn ?? 0) })
    expect(overviewFrame(SITE_ORDER.map((id) => SITES[id]))).toMatchObject({ x: OVERVIEW.x, z: OVERVIEW.z, az: HOME_AZIMUTH })
  })
})
