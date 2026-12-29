import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHONE_CONTROLS_WIDE, PHONE_PEEK, PHONE_TOP, isSideSheet, phoneLift, uiScale } from '../app/layout'
import { ELEVATION, NO_HOLD, cam, deskHold, frameScale, holdAt, holdInHall, panBy, sheetHold, siteInView, type Hold } from './camera'
import { toolsHeight, toolsThatFit } from '../components/ui/toolbar'
import { declutter } from './declutter'

describe('centring a selection where the panels leave room', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('on a desktop puts it left of the right-hand card', () => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    cam.gaz = 0
    cam.scale = 1
    const [dx, dz] = holdAt(deskHold(), 20)
    // At this heading the screen's right is +x on the ground.
    expect(dx).toBeCloseTo(170 / 20)
    expect(dz).toBeCloseTo(0)
  })

  it('on a phone lifts it into the strip above the open sheet, left of the camera controls beside it', () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    cam.az = cam.gaz = 0.7
    // Before the first frame: a link's selection must not be framed for the default scale.
    cam.scale = 1
    const hold = sheetHold()
    expect(frameScale(390, 844)).toBeCloseTo(0.39)
    expect(hold.up).toBeCloseTo(phoneLift(844) / (0.39 * Math.sin(ELEVATION)))
    expect(hold.side).toBeCloseTo(PHONE_CONTROLS_WIDE / 2 / 0.39)

    // The same move as dragging the view up by the lift and left by half the controls: the point goes up the screen, and left.
    cam.x = cam.gx = 0
    cam.z = cam.gz = 0
    cam.zoom = 20
    cam.scale = 0.39
    panBy(-PHONE_CONTROLS_WIDE / 2, -phoneLift(844))
    const [dx, dz] = holdAt(hold, 20)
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
    const [dx, dz] = holdAt(sheetHold(), 20)
    expect(-5975 + dz).toBeGreaterThan(hall.z1)
    cam.gx = 4 + dx
    cam.gz = -5975 + dz
    holdInHall(sheetHold())
    expect(cam.gx).toBeCloseTo(4 + dx)
    expect(cam.gz).toBeCloseTo(-5975 + dz)
    // What is seen above the sheet is still held over the hall.
    cam.gz = -5900 + dz
    holdInHall(sheetHold())
    expect(cam.gz).toBeCloseTo(hall.z1 + dz)
    // With no lift held, the view is held as before.
    cam.gx = 4
    cam.gz = -5975 + dz
    holdInHall(NO_HOLD)
    expect(cam.gz).toBeCloseTo(hall.z1)
    cam.gzoom = 2
    holdInHall(NO_HOLD)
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
    const hold = deskHold()
    const [dx, dz] = holdAt(hold)
    // A bay on the side wall, centred left of the panel: the shift reaches past the wall and is kept.
    cam.gx = hall.x1 + dx
    cam.gz = -5990 + dz
    holdInHall(hold)
    expect(cam.gx).toBeCloseTo(hall.x1 + dx)
    expect(cam.gz).toBeCloseTo(-5990 + dz)
    // Beyond the hall, the point left of the panel stops at its edge.
    cam.gx = 30
    cam.gz = -5900
    holdInHall(hold)
    expect(cam.gx).toBeCloseTo(hall.x1 + dx)
    expect(cam.gz).toBeCloseTo(hall.z1 + dz)
    cam.gx = -30
    cam.gz = -6100
    holdInHall(hold)
    expect(cam.gx).toBeCloseTo(hall.x0 + dx)
    expect(cam.gz).toBeCloseTo(hall.z0 + dz)
  })
})

describe('a goal that is not a number', () => {
  it('is not taken: the last one that was stays, and a camera gone astray starts again from it', async () => {
    const { keepFinite } = await import('./camera')
    Object.assign(cam, { x: 1, z: 2, zoom: 10, az: 0.5, gx: 3, gz: 4, gzoom: 12, gaz: 0.6, hold: { side: 5, up: 6 } })
    keepFinite()
    // Worked out for a window with no size: a hold divided by a scale of 0.
    Object.assign(cam, { gx: NaN, gz: NaN, hold: { side: NaN, up: Infinity } })
    keepFinite()
    expect(cam).toMatchObject({ gx: 3, gz: 4, gzoom: 12, gaz: 0.6, hold: { side: 5, up: 6 }, x: 1, z: 2 })
    cam.x = NaN
    cam.zoom = NaN
    keepFinite()
    expect(cam).toMatchObject({ x: 3, z: 4, zoom: 12, az: 0.6 })
    cam.hold = NO_HOLD
  })
})

describe('which site is in view', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("on a phone with the sheet open over a site's home view, is that site", async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { world } = await import('../domains/warehouse/sim/world')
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
        const [dx, dz] = holdAt(sheetHold(), zoom)
        cam.x = home.x + dx
        cam.z = home.z + dz
        expect(siteInView(sheetHold()), `${id} at ${zoom.toFixed(1)}`).toBe(id)
      }
    }
  })

  it("on a desktop, over a site's home view, is that site, measured left of the card", async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    for (const [w, h] of [
      [1440, 900],
      [760, 900],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      for (const id of SITE_ORDER) {
        const home = siteFrame(SITES[id], [])
        Object.assign(cam, { x: home.x, z: home.z, zoom: home.zoom, az: home.az })
        expect(siteInView(deskHold()), `${id} at ${w}`).toBe(id)
      }
    }
  })

  it('is measured as the camera stands mid-turn, not where it is turning to', async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    const { SITES } = await import('../domains/warehouse/data/sites')
    const [ox, oz] = SITES['WH-02'].origin
    cam.zoom = cam.gzoom = 12
    // A key turned the goal a quarter; the camera has not followed yet.
    cam.az = 0.9
    cam.gaz = 0.9 + Math.PI / 2
    const [dx, dz] = holdAt(sheetHold(), 12, cam.az)
    cam.x = ox + dx
    cam.z = oz + dz
    expect(siteInView(sheetHold())).toBe('WH-02')
  })

  it('is none far from every site', () => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    cam.x = 5000
    cam.z = 5000
    expect(siteInView(NO_HOLD)).toBeNull()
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
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { world } = await import('../domains/warehouse/sim/world')
    const { primeWorld } = await import('../domains/warehouse/sim/simulation')
    primeWorld()
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { chargerGeo, forkliftBodyGeo, forkliftForksGeo } = await import('../domains/warehouse/scene/models')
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

  it('on a phone on its side, keeps every building whole and the trucks at its bays left of the sheet and under the KPI strip, as the lens draws them, filling the room', async () => {
    const { SITES, SITE_ORDER, TRUCK } = await import('../domains/warehouse/data/sites')
    const { world } = await import('../domains/warehouse/sim/world')
    const { primeWorld } = await import('../domains/warehouse/sim/simulation')
    primeWorld()
    const { phoneBox } = await import('./camera')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { SIDE_QUERY, phoneQuery } = await import('../app/layout')
    for (const [w, h] of [
      [667, 375],
      [675, 312],
      [740, 360],
      [844, 390],
      [932, 430],
      [1024, 500],
      [1280, 450],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === phoneQuery() || q === SIDE_QUERY }))
      const box = phoneBox(false)
      for (const id of SITE_ORDER) {
        const s = SITES[id]
        const bays = world.docks.filter((d) => d.siteId === id)
        const f = siteFrame(s, bays, world.chargers.filter((c) => c.siteId === id))
        const px = f.zoom * frameScale(w, h)
        const distance = h / (2 * px * Math.tan((15 * Math.PI) / 360))
        const drawn = (p: number[]) => {
          const [x, z, y] = p
          const near = ((x - f.x) * Math.sin(f.az) + (z - f.z) * Math.cos(f.az)) * Math.cos(ELEVATION) + y * Math.sin(ELEVATION)
          const [sx, sy] = onScreen(f, p, w, h)
          const k = distance / (distance - near)
          return [w / 2 + (sx - w / 2) * k, h / 2 + (sy - h / 2) * k]
        }
        const { c, s: size } = s.bounds
        const points = [-1, 1].flatMap((dx) =>
          [-1, 1].flatMap((dz) => [0, c[1] + size[1] / 2].map((y) => [s.origin[0] + c[0] + (dx * size[0]) / 2, s.origin[1] + c[2] + (dz * size[2]) / 2, y])),
        )
        // Each truck at its bay as drawn (models.ts: 8.8 m long, 2.5 wide), its wheels as well as its roof.
        for (const b of bays)
          for (const end of [-1, 1])
            for (const by of [-1.25, 1.25])
              for (const y of [0, TRUCK.height])
                points.push([b.x + (end * TRUCK.length * Math.sin(b.heading)) / 2 + by * Math.cos(b.heading), b.z + (end * TRUCK.length * Math.cos(b.heading)) / 2 - by * Math.sin(b.heading), y])
        const xs: number[] = []
        const ys: number[] = []
        for (const p of points) {
          const [sx, sy] = drawn(p)
          const where = `${id} at ${w}x${h}: ${p.map((v) => v.toFixed(1))}`
          // Within the frame's own margin (16 px a side) of the room left of the sheet, under the KPI strip.
          expect(sx, where).toBeGreaterThanOrEqual(box.left + 15)
          expect(sx, where).toBeLessThanOrEqual(box.right - 15)
          expect(sy, where).toBeGreaterThanOrEqual(box.top + 15)
          expect(sy, where).toBeLessThanOrEqual(box.bottom - 15)
          xs.push(sx)
          ys.push(sy)
        }
        // Filling the room across or down (the forklifts on their chargers, framed too, may bind it), unless at the
        // desktop's own view of it.
        const fill = Math.max((Math.max(...xs) - Math.min(...xs)) / (box.right - box.left - 32), (Math.max(...ys) - Math.min(...ys)) / (box.bottom - box.top - 32))
        if (f.zoom < s.zoom - 1e-6) expect(fill, `${id} at ${w}x${h}`).toBeGreaterThan(0.85)
      }
    }
  })

  it('leaves room for the site names in the network view', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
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

  it('frames sites larger than their names whole on a phone', async () => {
    const { overviewFrame } = await import('./camera')
    const [w, h] = [390, 844]
    vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
    const site = (x: number) => ({ origin: [x, 0], labelAt: [0, 10, 0], bounds: { c: [0, 5, 0], s: [90, 10, 80] } })
    const sites = [site(0), site(110)]
    const f = overviewFrame(sites)
    for (const { origin } of sites)
      for (const [dx, dz] of [[-45, -40], [45, -40], [45, 40], [-45, 40]]) {
        const [sx, sy] = onScreen(f, [origin[0] + dx, origin[1] + dz, 0], w, h)
        expect(sx).toBeGreaterThanOrEqual(0)
        expect(sx).toBeLessThanOrEqual(w)
        expect(sy).toBeGreaterThanOrEqual(PHONE_TOP)
        expect(sy).toBeLessThanOrEqual(h - PHONE_PEEK)
      }
  })

  it('stays a network view however few sites there are, within the zoom the rig allows', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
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
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { HOME_AZIMUTH, overviewFrame } = await import('./camera')
    const { OVERVIEW, siteFrame } = await import('../domains/warehouse/scene/framing')
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    const s = SITES['WH-01']
    expect(siteFrame(s, [])).toEqual({ x: s.origin[0] + s.focus[0], z: s.origin[1] + s.focus[1], zoom: s.zoom, az: HOME_AZIMUTH + (s.turn ?? 0) })
    // The site cards as the page draws them with the sites' own names (see below).
    const cards = [160.9, 140.4, 175.7, 192.1, 195.1].map((w) => ({ w, h: 55.3 }))
    expect(
      overviewFrame(
        SITE_ORDER.map((id) => SITES[id]),
        false,
        cards,
      ),
    ).toMatchObject({ x: OVERVIEW.x, z: OVERVIEW.z, az: HOME_AZIMUTH })
  })
})

describe('turning the view', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    cam.hold = NO_HOLD
  })

  it('turns about the middle of the room the panels leave, where a pick is framed, not the screen', async () => {
    const { rotateBy } = await import('./camera')
    vi.stubGlobal('window', { innerWidth: 760, innerHeight: 900 })
    cam.gzoom = 20
    cam.gaz = 0.4
    cam.gx = 10
    cam.gz = 5
    cam.hold = deskHold()
    const middle = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz]
    }
    const [x, z] = middle()
    rotateBy(Math.PI / 4)
    expect(cam.gaz).toBeCloseTo(0.4 + Math.PI / 4)
    expect(middle()[0]).toBeCloseTo(x)
    expect(middle()[1]).toBeCloseTo(z)
    // With nothing held (a phone, its sheet collapsed), about the screen's middle.
    cam.hold = NO_HOLD
    rotateBy(-Math.PI / 4)
    expect(cam.gx).toBeCloseTo(x + holdAt(deskHold(), 20, 0.4 + Math.PI / 4)[0])
  })

  it('turns at once, as a drag or a twist does, about the same point, the live view and the goal both', async () => {
    const { turnBy } = await import('./camera')
    vi.stubGlobal('window', { innerWidth: 760, innerHeight: 900 })
    // Mid-glide: the live view still on its way to the goal.
    Object.assign(cam, { x: 4, z: -3, az: 0.35, gx: 10, gz: 5, gzoom: 20, gaz: 0.4, hold: deskHold() })
    // The point each holds in the middle of the room, as the rig eases it.
    const held = (x: number, z: number, az: number) => {
      const [dx, dz] = holdAt(cam.hold, cam.gzoom, az)
      return [x - dx, z - dz]
    }
    const live = held(cam.x, cam.z, cam.az)
    const goal = held(cam.gx, cam.gz, cam.gaz)
    turnBy(0.2)
    expect(cam.az).toBeCloseTo(0.55)
    expect(cam.gaz).toBeCloseTo(0.55)
    for (const [a, b] of [
      [held(cam.x, cam.z, cam.az), live],
      [held(cam.gx, cam.gz, cam.gaz), goal],
    ]) {
      expect(a[0]).toBeCloseTo(b[0])
      expect(a[1]).toBeCloseTo(b[1])
    }
  })

  it('is what a right-drag turns the view with: the same point stays in the middle', async () => {
    const { steer } = await import('./interaction')
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 760, innerHeight: 900 }))
    const canvas = new EventTarget() as HTMLElement
    const pointer = (type: string, at: { x: number; y: number; id?: number; button?: number; finger?: boolean }) =>
      Object.assign(new Event(type), { pointerType: at.finger ? 'touch' : 'mouse', pointerId: at.id ?? 1, button: at.button ?? 0, shiftKey: false, clientX: at.x, clientY: at.y })
    const held = () => {
      const [dx, dz] = holdAt(cam.hold, cam.gzoom, cam.gaz)
      return [cam.gx - dx, cam.gz - dz]
    }
    const gestures = {
      // 50 px to the right with the right button held.
      'right-drag': () => {
        canvas.dispatchEvent(pointer('pointerdown', { x: 300, y: 400, button: 2 }))
        window.dispatchEvent(pointer('pointermove', { x: 350, y: 400, button: 2 }))
        window.dispatchEvent(pointer('pointerup', { x: 350, y: 400, button: 2 }))
      },
    }
    const stop = steer(canvas)
    try {
      for (const [name, gesture] of Object.entries(gestures)) {
        Object.assign(cam, { x: 10, z: 5, az: 0.4, gx: 10, gz: 5, gzoom: 20, gaz: 0.4, hold: deskHold(), follow: null, dragging: false })
        const [x, z] = held()
        gesture()
        expect(cam.gaz, name).toBeCloseTo(0.1)
        expect(cam.az, name).toBeCloseTo(0.1)
        expect(held()[0], name).toBeCloseTo(x)
        expect(held()[1], name).toBeCloseTo(z)
        expect(cam.dragging, name).toBe(false)
      }
    } finally {
      stop()
    }
  })

  it('is what the tour turns the view with', async () => {
    // A text check: the turn is one line in a loop that a React effect and the frame clock run.
    const tour = (await import('../hooks/useTour.ts?raw')).default
    expect(tour).toContain('rotateBy(DRIFT * dt)')
    expect(tour).not.toMatch(/cam\.gaz \+=/)
  })
})

describe('zooming the view', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    cam.hold = NO_HOLD
    cam.bounds = null
  })

  it('zooms about the middle of the room the panels leave by the buttons, no further out than a hall lets it', async () => {
    const { zoomBy } = await import('./camera')
    vi.stubGlobal('window', { innerWidth: 760, innerHeight: 900 })
    const held = () => {
      const [dx, dz] = holdAt(cam.hold, cam.gzoom, cam.gaz)
      return [cam.gx - dx, cam.gz - dz]
    }
    const keeps = (gesture: () => void) => {
      const [x, z] = held()
      gesture()
      expect(held()[0]).toBeCloseTo(x)
      expect(held()[1]).toBeCloseTo(z)
    }
    Object.assign(cam, { x: 10, z: 5, az: 0.4, gx: 10, gz: 5, gzoom: 20, gaz: 0.4, hold: deskHold(), follow: null, dragging: false })
    keeps(() => zoomBy(1.3))
    expect(cam.gzoom).toBeCloseTo(26)
    // Inside a hall, zoomed out against its limit: the point stays as the rig holds the view over the hall.
    Object.assign(cam, { gx: 10, gz: 5, gzoom: 20, gaz: 0.4, hold: deskHold(), bounds: { x0: -50, x1: 50, z0: -50, z1: 50, zoomMin: 18 } })
    keeps(() => {
      zoomBy(0.5)
      holdInHall()
    })
    expect(cam.gzoom).toBeCloseTo(18)
  })

  it('zooms to the pointer by the wheel, and keeps the ground between two fingers under them, through either lens', async () => {
    const { steer } = await import('./interaction')
    const { groundAt } = await import('./camera')
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 760, innerHeight: 900 }))
    const canvas = new EventTarget() as HTMLElement
    const finger = (type: string, id: number, x: number, y: number) => Object.assign(new Event(type), { pointerType: 'touch', pointerId: id, button: 0, shiftKey: false, clientX: x, clientY: y })
    const wheel = (x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -300, clientX: x, clientY: y }))
    const close = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      expect(a.x).toBeCloseTo(b.x)
      expect(a.z).toBeCloseTo(b.z)
    }
    const stop = steer(canvas)
    try {
      for (const perspective of [true, false]) {
        const start = { x: 10, z: 5, az: 0.4, zoom: 20, gx: 10, gz: 5, gzoom: 20, gaz: 0.4, hold: deskHold(), follow: null, dragging: false, perspective }
        Object.assign(cam, start)
        close(groundAt(380, 450), cam)
        const under = groundAt(120, 700)
        wheel(120, 700)
        expect(cam.gzoom).toBeGreaterThan(25)
        Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom })
        close(groundAt(120, 700), under)

        // From 100 px apart to 130, 0.3 rad round, and 40 px along.
        Object.assign(cam, start)
        const between = groundAt(350, 400)
        canvas.dispatchEvent(finger('pointerdown', 1, 300, 400))
        canvas.dispatchEvent(finger('pointerdown', 2, 400, 400))
        window.dispatchEvent(finger('pointermove', 1, 325, 400))
        window.dispatchEvent(finger('pointermove', 2, 325 + 130 * Math.cos(0.3), 400 + 130 * Math.sin(0.3)))
        close(groundAt(325 + 65 * Math.cos(0.3), 400 + 65 * Math.sin(0.3)), between)
        expect(cam.zoom).toBeCloseTo(26)
        expect(cam.az).toBeCloseTo(0.1)
        expect([cam.gx, cam.gz, cam.gzoom, cam.gaz]).toEqual([cam.x, cam.z, cam.zoom, cam.az])
        window.dispatchEvent(finger('pointerup', 2, 0, 0))
        window.dispatchEvent(finger('pointerup', 1, 0, 0))

        // What is followed stays in the middle.
        Object.assign(cam, start, { follow: { kind: 'site', id: 'x' }, hold: NO_HOLD })
        wheel(120, 700)
        expect([cam.gx, cam.gz]).toEqual([10, 5])
      }
    } finally {
      stop()
      Object.assign(cam, { follow: null, perspective: true })
    }
  })
})

describe('a pick in the room the panels leave', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    cam.perspective = true
  })

  it('stands clear of its sides, its pill under the top panels, as the lens draws it: nearer the viewer, further out', async () => {
    const { inRoom } = await import('./camera')
    const { sideRoomRight, phoneTop } = await import('../app/layout')
    // A phone on its side, the side sheet at the right; the view headed so that a pick's x runs across the screen and
    // its z towards the viewer.
    vi.stubGlobal('window', { innerWidth: 844, innerHeight: 390 })
    Object.assign(cam, { gx: 0, gz: 0, gzoom: 27.6, gaz: 0 })
    const px = 27.6 * frameScale(844, 390)
    /** The ground point the flat lens draws at (sx, sy). */
    const at = (sx: number, sy: number): [number, number] => [(sx - 422) / px, (sy - 195) / (px * Math.sin(ELEVATION))]
    const right = sideRoomRight(844)
    for (const perspective of [false, true]) {
      cam.perspective = perspective
      expect(inRoom(...at(right / 2, 260), true, 40), `${perspective}`).toBe(true)
      // Past the side sheet's edge, or with its pill under the top panels.
      expect(inRoom(...at(right - 10, 260), true, 40), `${perspective}`).toBe(false)
      expect(inRoom(...at(right / 2, phoneTop() + 30), true, 40), `${perspective}`).toBe(false)
    }
    // Low by the left edge: 47 px in through the flat lens, but drawn larger, nearer the viewer, out past the edge
    // through the perspective one (where a truck dragged to the edge of an upright phone stood once it was turned).
    cam.perspective = false
    expect(inRoom(...at(47, 313), true, 0)).toBe(true)
    cam.perspective = true
    expect(inRoom(...at(47, 313), true, 0)).toBe(false)
  })
})

describe('the view on stepping into a hall', () => {
  afterEach(() => vi.unstubAllGlobals())

  const STYLES = { 'WH-01': 'depot', 'WH-02': 'dc', 'WH-03': 'cold', 'WH-04': 'sawtooth', 'WH-05': 'highbay' } as const
  // The banner that leads back out, as the page draws it with each site's name (measured at 1440 x 900 in English, in
  // px of the layout; Chinese draws it 333 to 336 wide), at most as wide as its max-width leaves it.
  const BANNER = { 'WH-01': 334, 'WH-02': 335, 'WH-03': 371, 'WH-04': 388, 'WH-05': 391 } as const

  /** A desktop window, a mouse's or a touch screen's, with the deployment's features. */
  const desk = async (w: number, h: number, touch = false, query = '') => {
    vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' ? touch : undefined, addEventListener() {}, removeEventListener() {} }))
    const { config, resolveConfig } = await import('../app/config')
    Object.assign(config, resolveConfig({}, {}, query))
  }
  afterEach(async () => {
    const { config, resolveConfig } = await import('../app/config')
    Object.assign(config, resolveConfig({}, {}, ''))
  })

  /**
   * The panels as the page draws them over a hall, in px of the 1440 layout: the top bar; the KPI cards (77 px down, 69
   * tall, 212 wide, 31 px in: in a row 10 apart, or a column 8 apart below 1120 px); the tracker (31 px in, 26 px up, 121
   * tall, 860 wide or 62 less than the layout); the operations panel (26 px in from the right, 430 wide, 202 tall or 266
   * on a touch screen, its foot 26 px up, or 157 on the tracker below 1360 px); the banner (31 px in, its foot 157 px
   * up, 38 tall or 52 on a touch screen, at most 495 px less than the layout wide, 449 without the operations panel);
   * and the right-hand column, 79 px down, whose room ends 12 px above the operations panel or the tracker where it
   * reaches under it (below 1313 px), else 16 px from the foot: the card (26 px in, 337 wide, as tall as a site's card
   * draws, 485 px, or its room) and the camera controls 10 px left of it, or at the edge without it (37 px wide or 50
   * on a touch screen; as many of the tools inside a hall as fit in the room, the keyboard's with a mouse only).
   */
  const drawn = async (w: number, h: number, touch: boolean, site: keyof typeof BANNER) => {
    const { has } = await import('../app/config')
    const ui = uiScale(w, touch, h)
    const [L, H] = [w / ui, h / ui]
    const up = has('topbar') ? 0 : 58
    const boxes: [string, number[]][] = []
    if (has('topbar')) boxes.push(['top bar', [0, L, 0, 64]])
    if (has('kpi')) for (let i = 0; i < 3; i++) boxes.push([`KPI card ${i + 1}`, L < 1120 ? [31, 243, 77 + i * 77 - up, 146 + i * 77 - up] : [31 + i * 222, 243 + i * 222, 77 - up, 146 - up]])
    if (has('tracker')) boxes.push(['tracker', [31, 31 + Math.min(860, L - 62), H - 147, H - 26]])
    if (has('operations')) boxes.push(['operations panel', [L - 456, L - 26, H - (L < 1360 ? 157 : 26) - (touch ? 266 : 202), H - (L < 1360 ? 157 : 26)]])
    const banner = { w: Math.min(BANNER[site], L - (has('operations') ? 495 : 449)), h: touch ? 52 : 38 }
    boxes.push(['banner', [31, 31 + banner.w, H - 157 - banner.h, H - 157]])
    const foot = H - Math.max(has('operations') ? (L < 1360 ? 157 : 26) + (touch ? 266 : 202) + 12 : 0, has('tracker') && L < 1313 ? 26 + 121 + 12 : 0, 16)
    const room = foot - (79 - up)
    const card = { w: 337, h: Math.min(485, room) }
    if (has('detail')) boxes.push(['card', [L - 26 - card.w, L - 26, 79 - up, 79 - up + card.h]])
    const groups = [2, 3, 2, (has('tour') ? 1 : 0) + (has('capture') ? 2 : 0), touch ? 0 : 1].filter(Boolean)
    const button = touch ? 44 : 31
    const fit = toolsThatFit(groups, room, button)
    const tools = { w: touch ? 50 : 37, h: toolsHeight(groups, fit, fit < groups.reduce((a, b) => a + b), button) }
    const edge = L - 26 - (has('detail') ? 337 + 10 : 0)
    if (has('controls')) boxes.push(['camera controls', [edge - tools.w, edge, 79 - up, 79 - up + tools.h]])
    return { banner, tools, card, panels: boxes.map(([name, [l, r, t, b]]) => ({ name, box: { left: l * ui, right: r * ui, top: t * ui, bottom: b * ui } })) }
  }

  /** A site's hall, and whether it has doors on its side (a cross-dock's). */
  const hallOf = async (site: keyof typeof STYLES) => {
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { world } = await import('../domains/warehouse/sim/world')
    return { spec: HALLS[STYLES[site]], sideDoors: world.docks.some((d) => d.siteId === site && d.heading !== 0) }
  }

  /**
   * What a real three.js camera, set as the rig sets it, shows of a hall from a view: the floor with its walls, and
   * the racking, each as the outline of its box on screen; through the perspective lens, or the isometric one.
   */
  const shown = async (f: { x: number; z: number; zoom: number; az: number }, site: keyof typeof STYLES, w: number, h: number, perspective = true, hold: Hold = deskHold(w, h)) => {
    const THREE = await import('three')
    const { WALL, rackBlock, rackHeight } = await import('../domains/warehouse/scene/interior/plan')
    const { FOV, INDOOR } = await import('./camera')
    const { spec, sideDoors } = await hallOf(site)
    const [hx, hz] = holdAt(hold, f.zoom, f.az)
    const px = f.zoom * frameScale(w, h)
    // The isometric lens sits as far back as the rig puts it (any distance shows the same picture).
    const distance = perspective ? h / (2 * px * Math.tan((FOV * Math.PI) / 360)) : 420
    const camera = perspective ? new THREE.PerspectiveCamera(FOV, w / h, Math.max(2, distance * 0.2), distance * 5 + 600) : new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 1600)
    if (camera instanceof THREE.OrthographicCamera) camera.zoom = px
    const [lx, lz] = [f.x + hx, f.z + hz]
    camera.position.set(lx + Math.sin(f.az) * Math.cos(ELEVATION) * distance, Math.sin(ELEVATION) * distance, lz + Math.cos(f.az) * Math.cos(ELEVATION) * distance)
    camera.lookAt(lx, 0, lz)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const box = (x0: number, x1: number, z0: number, z1: number, top: number) =>
      outline(
        [x0, x1].flatMap((x) =>
          [z0, z1].flatMap((z) =>
            [0, top].map((y): [number, number] => {
              const v = new THREE.Vector3(INDOOR.x + x, y, INDOOR.z + z).project(camera)
              return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]
            }),
          ),
        ),
      )
    const out = WALL.t / 2 + 0.02
    const racks = rackBlock(spec, sideDoors)
    return [box(-spec.width / 2 - out, spec.width / 2 + out, -spec.depth / 2 - out, spec.depth / 2 + out, WALL.h + WALL.cap), box(racks.x0, racks.x1, racks.z0, racks.z1, rackHeight(spec.levels))]
  }

  /** The convex outline round points on screen. */
  const outline = (points: [number, number][]) => {
    const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
    const half = (list: [number, number][]) => {
      const out: [number, number][] = []
      for (const p of list) {
        while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
        out.push(p)
      }
      return out.slice(0, -1)
    }
    return [...half(sorted), ...half([...sorted].reverse())]
  }

  /** How far apart an outline on screen and a panel are, edge to edge (any point of either, not only corners); below 0 where they overlap. */
  const apart = (shape: [number, number][], b: { left: number; right: number; top: number; bottom: number }) => {
    const turn = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
    const toSegment = (p: number[], a: number[], c: number[]) => {
      const [dx, dy] = [c[0] - a[0], c[1] - a[1]]
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
    }
    const corners: [number, number][] = [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]]
    let least = Infinity
    shape.forEach((a, i) => {
      const c = shape[(i + 1) % shape.length]
      corners.forEach((p, j) => {
        const q = corners[(j + 1) % 4]
        const cross = turn(a, c, p) * turn(a, c, q) <= 0 && turn(p, q, a) * turn(p, q, c) <= 0
        least = Math.min(least, cross ? 0 : Math.min(toSegment(a, p, q), toSegment(c, p, q), toSegment(p, a, c), toSegment(q, a, c)))
      })
    })
    const within = (p: number[]) => shape.every((a, i) => turn(a, shape[(i + 1) % shape.length], p) > 0)
    if (least > 0 && !shape.some(([x, y]) => x > b.left && x < b.right && y > b.top && y < b.bottom) && !corners.some(within)) return least
    // Overlapping: by as much as the least push out either way.
    const xs = shape.map((p) => p[0])
    const ys = shape.map((p) => p[1])
    return -Math.min(Math.max(...xs) - b.left, b.right - Math.min(...xs), Math.max(...ys) - b.top, b.bottom - Math.min(...ys))
  }

  const SIZES = [[1024, 600], [1024, 768], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1600, 700], [1920, 1080], [2560, 1440]] as const
  const FEATURES = ['', '?features=-detail', '?features=-operations', '?features=-detail,-operations', '?ui=compact']

  it('keeps the floor, its walls and its racking 8 px clear of every panel drawn over the room, as a real camera shows them through either lens, and frames a point in the hall', async () => {
    const { inPhoneLayout } = await import('../app/layout')
    const { hallBounds } = await import('../domains/warehouse/scene/interior/plan')
    const { INDOOR } = await import('./camera')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    let checked = 0
    for (const [perspective, touch] of [[true, false], [true, true], [false, false], [false, true]] as const)
      for (const query of FEATURES)
        for (const [w, h] of SIZES) {
          await desk(w, h, touch, query)
          // A touch screen this small has the phone's layout (and the design: below).
          if (inPhoneLayout()) continue
          for (const site of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
            const { banner, tools, card, panels } = await drawn(w, h, touch, site)
            const { spec, sideDoors } = await hallOf(site)
            cam.perspective = perspective
            const f = hallFrame(spec, { sideDoors, banner, tools, card })
            cam.perspective = true
            const shapes = await shown(f, site, w, h, perspective)
            const at = `${site} at ${w} x ${h}${touch ? ' (touch)' : ''} ${query || 'with every panel'}${perspective ? '' : ', isometric'}`
            for (const { name, box } of panels) for (const shape of shapes) expect(apart(shape, box), `${at}: the ${name}`).toBeGreaterThan(8 - 0.05)
            // Within the bounds the view inside is held to (holdInHall), so this is the view drawn.
            const b = hallBounds(spec, sideDoors)
            expect(f.x - INDOOR.x, at).toBeGreaterThanOrEqual(b.x0 - 1e-9)
            expect(f.x - INDOOR.x, at).toBeLessThanOrEqual(b.x1 + 1e-9)
            expect(f.z - INDOOR.z, at).toBeGreaterThanOrEqual(b.z0 - 1e-9)
            expect(f.z - INDOOR.z, at).toBeLessThanOrEqual(b.z1 + 1e-9)
            checked++
          }
        }
    expect(checked).toBeGreaterThan(2 * FEATURES.length * SIZES.length * 5)
  }, 60_000)

  it("holds what is framed within the hall's bounds: each edge a limit on a move that binds just where the framed point would cross it", async () => {
    const { HOME_AZIMUTH, INDOOR, boundsLimits } = await import('./camera')
    const b = { x0: -34, x1: 55, z0: -22, z1: 43 }
    const [az, px] = [HOME_AZIMUTH, 6.5]
    const [sin, cos, sinE] = [Math.sin(az), Math.cos(az), Math.sin(ELEVATION)]
    // Along the screen and back to the ground, worked out here on its own.
    const along = (x: number, z: number) => ({ across: x * cos - z * sin, down: (x * sin + z * cos) * sinE })
    const ground = (across: number, down: number) => ({ x: across * cos + (down / sinE) * sin, z: -across * sin + (down / sinE) * cos })
    let seed = 7
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const alone = [0, 0, 0, 0]
    for (let i = 0; i < 600; i++) {
      const [x, z] = [b.x0 + rand() * (b.x1 - b.x0), b.z0 + rand() * (b.z1 - b.z0)]
      const mid = along(INDOOR.x + x, INDOOR.z + z)
      const move = [(rand() - 0.5) * 900, (rand() - 0.5) * 900]
      // A move takes the framed point the other way.
      const p = ground(mid.across - move[0] / px, mid.down - move[1] / px)
      const [gx, gz] = [p.x - INDOOR.x, p.z - INDOOR.z]
      const within = [gx >= b.x0, gx <= b.x1, gz >= b.z0, gz <= b.z1]
      boundsLimits(b, az, px, mid).forEach(([a, c, most], k) => {
        expect(a * move[0] + c * move[1] <= most, `edge ${['x0', 'x1', 'z0', 'z1'][k]} from (${x}, ${z})`).toBe(within[k])
        if (!within[k] && within.filter(Boolean).length === 3) alone[k]++
      })
    }
    // Each edge was crossed, and it alone, many times over.
    for (const n of alone) expect(n).toBeGreaterThan(10)
  })

  it('keeps the design where it is that clear already, and is no larger than it anywhere', async () => {
    const { HOME_AZIMUTH, INDOOR } = await import('./camera')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    let [kept, keptLarger] = [0, 0]
    for (const query of FEATURES)
      for (const [w, h] of [[1440, 900], [1920, 1080], [2560, 1440]] as const) {
        await desk(w, h, false, query)
        for (const site of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
          const { banner, tools, card, panels } = await drawn(w, h, false, site)
          const { spec, sideDoors } = await hallOf(site)
          const design = { x: INDOOR.x, z: INDOOR.z + 3, zoom: Math.min(864 / spec.width, 666 / spec.depth), az: HOME_AZIMUTH }
          const f = hallFrame(spec, { sideDoors, banner, tools, card })
          expect(f.zoom).toBeLessThanOrEqual(design.zoom + 1e-9)
          const shapes = await shown(design, site, w, h)
          // Clear as the view keeps clear: off each panel grown by 8 px each way (square at its corners). A larger window
          // in a compact deployment shows the design's own size too, and keeps its place where the card is drawn shorter
          // than its room.
          const grown = (b: { left: number; right: number; top: number; bottom: number }) => ({ left: b.left - 8, right: b.right + 8, top: b.top - 8, bottom: b.bottom + 8 })
          if ((w === 1440 || (query === '?ui=compact' && Math.abs(f.zoom - design.zoom) < 1e-9)) && panels.every(({ box }) => shapes.every((s) => apart(s, grown(box)) >= 0))) {
            expect(f, `${site} ${query} at ${w} x ${h}`).toEqual(design)
            kept++
            if (w === 2560) keptLarger++
          }
        }
      }
    expect(kept).toBeGreaterThan(0)
    expect(keptLarger).toBeGreaterThan(0)
  })

  it('shows the floor in no larger a share of the room beside the card on a narrower desktop than designed at 1440 x 900', async () => {
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { HOME_AZIMUTH, INDOOR } = await import('./camera')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    /** How far the floor reaches right of where the view is held, in px, and the room there is to the card: as framed, or as designed. */
    const reach = async (w: number, h: number, style: keyof typeof HALLS, designed = false) => {
      await desk(w, h)
      const spec = HALLS[style]
      const f = designed ? { x: INDOOR.x, z: INDOOR.z + 3, zoom: Math.min(864 / spec.width, 666 / spec.depth), az: HOME_AZIMUTH } : hallFrame(spec)
      const px = f.zoom * frameScale(w, h)
      const across = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => (INDOOR.x + (sx * spec.width) / 2 - f.x) * Math.cos(f.az) - (INDOOR.z + (sz * spec.depth) / 2 - f.z) * Math.sin(f.az)))
      const middle = w / 2 - deskHold().side * frameScale(w, h)
      return { zoom: f.zoom, floor: Math.max(...across) * px, room: w - 410 - middle }
    }
    for (const style of Object.values(STYLES)) {
      const design = await reach(1440, 900, style, true)
      const narrow = await reach(760, 900, style)
      expect(narrow.zoom, style).toBeLessThan(design.zoom * 0.6)
      expect(narrow.floor / narrow.room, style).toBeLessThanOrEqual(design.floor / design.room + 1e-9)
    }
  })

  /**
   * A phone's panels over a hall, the sheet collapsed, in its own px: the screen's edges; the KPI strip (its foot 118
   * px down) or the top bar (56) where drawn; the sheet's peek (88 px); the camera controls (48 by 146 px, 8 px in from
   * the right and 10 above the sheet, in a row 146 by 48 where the room under the strip, 128 px down, or the top bar,
   * 64, is too short for the column; 58 px more room without the top bar, whose room the panels take); and the banner
   * (8 px in, 10 above the sheet, 52 tall, as wide as each site's name draws it in English, at most 72 px less than
   * the screen; until it is `measured`, that widest).
   */
  const PHONE_BANNER = { 'WH-01': 250.7, 'WH-02': 249, 'WH-03': 286.8, 'WH-04': 304, 'WH-05': 307.9 } as const
  /**
   * On its side (wider than tall, 600 px or more): the sheet at the right instead, 44 % of the screen wide (300 to 400
   * px), 8 px in, from 8 px under the top bar to the foot, open or collapsed; the camera controls in their column 10
   * px left of it, level with the KPI strip (64 px down, 6 without the top bar), where the screen leaves 146 px for them
   * above its foot's 8; and the banner at the foot, 8 px in and up, at most to 8 px short of the controls' lane.
   */
  const sideDrawn = async (w: number, h: number, site: keyof typeof STYLES, measured: boolean) => {
    const { has } = await import('../app/config')
    const side = Math.min(400, Math.max(300, 0.44 * w))
    const sheet = w - 8 - side
    const up = has('topbar') ? 0 : 58
    const boxes: [string, number[]][] = [
      ['left edge', [-1e4, 0, -1e4, 1e4]],
      ['right edge', [w, 1e4, -1e4, 1e4]],
      ['top edge', [-1e4, 1e4, -1e4, 0]],
      ['foot', [-1e4, 1e4, h, 1e4]],
      ['sheet', [sheet, w - 8, 64 - up, h]],
    ]
    const top = has('kpi') ? 118 : has('topbar') ? 56 : 0
    if (top) boxes.push([has('kpi') ? 'KPI strip' : 'top bar', [0, w, 0, top]])
    const controls = has('controls') && h - 8 - (64 - up) >= 146
    if (controls) boxes.push(['camera controls', [sheet - 10 - 48, sheet - 10, 64 - up, 64 - up + 146]])
    const most = sheet - 8 - (has('controls') ? 48 + 8 : 0) - 8
    const banner = { w: measured ? Math.min(PHONE_BANNER[site], most) : most, h: 52 }
    boxes.push(['banner', [8, 8 + banner.w, h - 8 - 52, h - 8]])
    // The room between the left edge, what stands at the top, the sheet and the foot, each 8 px off.
    const free = { across: sheet - 16, down: h - 8 - (top + 8) }
    return { banner: measured ? banner : undefined, free, panels: boxes.map(([name, [l, r, t, b]]) => ({ name, box: { left: l, right: r, top: t, bottom: b } })) }
  }
  const phoneDrawn = async (w: number, h: number, site: keyof typeof STYLES, measured: boolean) => {
    const { has } = await import('../app/config')
    if (isSideSheet(w, h)) return sideDrawn(w, h, site, measured)
    const boxes: [string, number[]][] = [
      ['left edge', [-1e4, 0, -1e4, 1e4]],
      ['right edge', [w, 1e4, -1e4, 1e4]],
      ['top edge', [-1e4, 1e4, -1e4, 0]],
      ['foot', [-1e4, 1e4, h, 1e4]],
      ['sheet', [0, w, h - 88, h]],
    ]
    const top = has('kpi') ? 118 : has('topbar') ? 56 : 0
    if (top) boxes.push([has('kpi') ? 'KPI strip' : 'top bar', [0, w, 0, top]])
    const foot = h - 88 - 10
    const room = foot - (has('kpi') ? 128 : 64) + (has('topbar') ? 0 : 58)
    if (has('controls') && room >= 146) boxes.push(['camera controls', [w - 56, w - 8, foot - 146, foot]])
    else if (has('controls') && room >= 48) boxes.push(['camera controls', [w - 8 - 146, w - 8, foot - 48, foot]])
    const banner = { w: measured ? Math.min(PHONE_BANNER[site], w - 72) : w - 72, h: 52 }
    boxes.push(['banner', [8, 8 + banner.w, foot - 52, foot]])
    // The room between the edges, what stands at the top and the sheet, each 8 px off.
    const free = { across: w - 16, down: h - 88 - 8 - (top + 8) }
    return { banner: measured ? banner : undefined, free, panels: boxes.map(([name, [l, r, t, b]]) => ({ name, box: { left: l, right: r, top: t, bottom: b } })) }
  }

  /**
   * How deep the hall reaches into the 8 px a phone's panels keep clear around them, in px: as far as each panel, grown
   * by those 8 px, must shrink on every side for the hall to clear it; 0 where it is clear of them.
   */
  const deepest = (shapes: [number, number][][], panels: { box: { left: number; right: number; top: number; bottom: number } }[]) => {
    let most = 0
    for (const { box } of panels) {
      const grown = { left: box.left - 8, right: box.right + 8, top: box.top - 8, bottom: box.bottom + 8 }
      const clear = (d: number) => grown.right - grown.left <= 2 * d || grown.bottom - grown.top <= 2 * d || shapes.every((s) => apart(s, { left: grown.left + d, right: grown.right - d, top: grown.top + d, bottom: grown.bottom - d }) >= -0.05)
      if (clear(0)) continue
      let [lo, hi] = [0, 400]
      for (let i = 0; i < 16; i++) {
        const d = (lo + hi) / 2
        if (clear(d)) hi = d
        else lo = d
      }
      most = Math.max(most, hi)
    }
    return most
  }

  it("keeps a phone's hall, the sheet collapsed, within the screen and 8 px clear of its panels at its floor or larger, else at the floor with the least of it under them, as a real camera shows it through either lens", async () => {
    const { inPhoneLayout } = await import('../app/layout')
    const { hallBounds } = await import('../domains/warehouse/scene/interior/plan')
    const { phoneHallFloor, sideHold, INDOOR } = await import('./camera')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    let [checked, covered] = [0, 0]
    // The owner's phone, common and the smallest ones, upright and on their side, and short ones on their side (a 360 x
    // 640 phone with the address bar showing: 640 x 280); the banner measured, and before.
    const sizes = [[312, 675], [320, 568], [360, 640], [390, 844], [844, 390], [640, 360], [640, 280], [600, 300], [568, 320], [800, 304], [667, 331], [844, 340], [915, 360]] as const
    for (const perspective of [true, false])
      for (const query of ['', '?features=-kpi', '?features=-kpi,-topbar', '?features=-controls', '?ui=compact'])
        for (const [w, h] of sizes) {
          await desk(w, h, true, query)
          expect(inPhoneLayout()).toBe(true)
          for (const site of Object.keys(STYLES) as (keyof typeof STYLES)[]) for (const measured of [true, false]) {
            const { banner, free, panels } = await phoneDrawn(w, h, site, measured)
            const { spec, sideDoors } = await hallOf(site)
            const look = async (g: { x: number; z: number; zoom: number; az: number }) => {
              cam.perspective = perspective
              // As the phone holds the hall it steps into: in the middle, the sheet collapsed; beside a side sheet, in
              // the middle of the room left of it.
              const shapes = await shown(g, site, w, h, perspective, isSideSheet(w, h) ? sideHold() : NO_HOLD)
              cam.perspective = true
              return shapes
            }
            cam.perspective = perspective
            const f = hallFrame(spec, { sideDoors, banner })
            cam.perspective = true
            const shapes = await look(f)
            const at = `${site} at ${w} x ${h} ${query || 'with every panel'}${perspective ? '' : ', isometric'}${measured ? '' : ', the banner not yet measured'}`
            // Within the screen, 8 px in, always.
            const edges = panels.filter(({ name }) => / edge|foot/.test(name))
            const over = panels.filter((p) => !edges.includes(p))
            const inScreen = (s: [number, number][][]) => edges.every(({ box }) => s.every((shape) => apart(shape, box) > 8 - 0.05))
            expect(inScreen(shapes), at).toBe(true)
            // No larger than the design, and no smaller than the phone's floor.
            const design = Math.min(864 / spec.width, 666 / spec.depth)
            const floor = phoneHallFloor(w, h) * design
            // The floor is a readable hall: the design's 864 px no less than 130 px on this screen.
            expect(phoneHallFloor(w, h) * 864 * frameScale(w, h), at).toBeGreaterThanOrEqual(130 - 1e-6)
            expect(f.zoom, at).toBeLessThanOrEqual(design + 1e-9)
            expect(f.zoom, at).toBeGreaterThanOrEqual(floor - 1e-9)
            const under = deepest(shapes, over)
            // Above the floor, clear of each panel.
            if (f.zoom > floor + 1e-9) expect(under, at).toBeLessThan(0.1)
            if (under < 0.1) {
              // Clear, and smaller than the design only as it must be: with the banner drawn, filling its room across or
              // down where only the strip and the sheet bound it (not a short phone's banner and controls, nor the
              // banner and controls beside a side sheet, which bound it there: the side sheet's own test below).
              const [xs, ys] = [0, 1].map((k) => shapes.flat().map((p) => p[k]))
              const fill = Math.max((Math.max(...xs) - Math.min(...xs)) / free.across, (Math.max(...ys) - Math.min(...ys)) / free.down)
              if (measured && h >= 360 && f.zoom < design - 1e-9 && !isSideSheet(w, h)) expect(fill, at).toBeGreaterThan(0.85)
              // Beside a side sheet, where the banner and the controls bound it too: about as large as they let it be
              // in the middle of its room (no more than 7 % short, measured), 8 % closer showing it off the screen or
              // under one of them.
              if (perspective && measured && f.zoom < design - 1e-9 && isSideSheet(w, h)) {
                const closer = await look({ ...f, zoom: f.zoom * 1.08 })
                expect(!inScreen(closer) || deepest(closer, over) >= 0.1, `${at}: 8 % closer`).toBe(true)
              }
            } else if (perspective && measured) {
              // At the floor and under a panel: no move from there, within the screen and the hall's bounds, leaves less
              // of it under them.
              covered++
              const b = hallBounds(spec, sideDoors)
              for (const px of [1, 3, 12, 36])
                for (let k = 0; k < 8; k++) {
                  const step = px / (f.zoom * frameScale(w, h))
                  const g = { ...f, x: f.x + Math.cos((k * Math.PI) / 4) * step, z: f.z + Math.sin((k * Math.PI) / 4) * step }
                  if (g.x - INDOOR.x < b.x0 || g.x - INDOOR.x > b.x1 || g.z - INDOOR.z < b.z0 || g.z - INDOOR.z > b.z1) continue
                  const there = await look(g)
                  if (inScreen(there)) expect(deepest(there, over), `${at}, moved ${px} px`).toBeGreaterThan(under - 0.5)
                }
            }
            checked++
          }
        }
    expect(checked).toBe(2 * 5 * 13 * 5 * 2)
    expect(covered).toBeGreaterThan(10)
  }, 60_000)

  it("frames a hall beside a phone's side sheet in the middle of the room it leaves, and larger than over a bottom sheet", async () => {
    const { SIDE_QUERY, inPhoneLayout, inSideSheet, phoneTop, sideRoomRight } = await import('../app/layout')
    const { phoneBox, sideHold } = await import('./camera')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    /** A touch screen this size in the phone layout, its sheet at the side or, as before, at the foot. */
    const at = (w: number, h: number, side: boolean) => {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === SIDE_QUERY ? side : q === '(pointer: coarse)' ? true : undefined }))
      expect(inPhoneLayout()).toBe(true)
      expect(inSideSheet()).toBe(side)
    }
    // [width, height, least gain]: phones on their side (the owner's at 125 %, 740 x 360, 844 x 390, 932 x 430) and
    // wide short windows; the room left of the sheet is narrower than a bottom sheet's, and taller (measured against a
    // bottom sheet with its own camera controls, at the right edge over its peek).
    for (const [w, h, gain] of [
      [667, 375, 1.05],
      [740, 360, 1.07],
      [844, 390, 1.04],
      [932, 430, 1.04],
      [1024, 500, 1.1],
      [1280, 450, 1.25],
    ] as const) {
      at(w, h, true)
      // The room: left of the sheet, under the KPI strip, to the foot; the view held in its middle, open or collapsed.
      expect(phoneBox(true)).toEqual({ left: 0, right: sideRoomRight(w), top: phoneTop(), bottom: h })
      expect(phoneBox(false)).toEqual(phoneBox(true))
      const fs = frameScale(w, h)
      expect(w / 2 - sideHold().side * fs).toBeCloseTo(sideRoomRight(w) / 2, 9)
      expect(h / 2 - sideHold().up * fs * Math.sin(ELEVATION)).toBeCloseTo((phoneTop() + h) / 2, 9)
      for (const site of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
        const { spec, sideDoors } = await hallOf(site)
        const banner = { w: PHONE_BANNER[site], h: 52 }
        at(w, h, true)
        const beside = hallFrame(spec, { sideDoors, banner }).zoom
        at(w, h, false)
        const over = hallFrame(spec, { sideDoors, banner }).zoom
        expect(beside / over, `${site} at ${w} x ${h}`).toBeGreaterThanOrEqual(gain)
      }
    }
  })
})

describe('the least move that clears the panels', () => {
  const room = { left: -1000, right: 1000, top: -1000, bottom: 1000 }

  it("clears a panel that a shape's side crosses though none of its corners lie under it, by the least move", async () => {
    const { clearMove } = await import('./camera')
    // A side from (0, 100) to (100, 0) runs through the panel's corner at (40, 40).
    const move = clearMove([[[0, 100], [100, 0]]], room, [{ left: 40, right: 100, top: 40, bottom: 100 }], [])!
    expect(move[0]).toBeCloseTo(-10, 6)
    expect(move[1]).toBeCloseTo(-10, 6)
  })

  it('keeps to the limits it is given, and finds none where nothing clears', async () => {
    const { clearMove } = await import('./camera')
    const panel = { left: 40, right: 100, top: 40, bottom: 100 }
    // No move to the left: down the screen's top instead.
    const move = clearMove([[[0, 100], [100, 0]]], room, [panel], [[-1, 0, 0]])!
    expect(move[0]).toBeCloseTo(0, 6)
    expect(move[1]).toBeCloseTo(-20, 6)
    expect(clearMove([[[0, 0], [10, 10]]], { left: 0, right: 20, top: 0, bottom: 20 }, [{ left: -50, right: 50, top: -50, bottom: 50 }], [])).toBeNull()
  })

  it('finds the least move where two panels meet, nearer than any clear point the nearest of their sides offers alone', async () => {
    const { clearMove } = await import('./camera')
    // A point under two crossed panels: each side 30 px away runs under the other panel, the nearest point clear
    // on a side alone is 44 px off, and the corners where they meet are 42.4 px off.
    const move = clearMove([[[0, 0]]], room, [{ left: -30, right: 30, top: -200, bottom: 200 }, { left: -44, right: 200, top: -30, bottom: 30 }], [])!
    expect(Math.abs(move[0])).toBeCloseTo(30, 6)
    expect(Math.abs(move[1])).toBeCloseTo(30, 6)
  })
})

describe('the network view beside the panels', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Where a ground point (x, z, height) lands on screen for a view, by the rig's axes.
  const onScreen = (f: { x: number; z: number; zoom: number; az: number }, [x, z, y]: number[], w: number, h: number) => {
    const px = f.zoom * frameScale(w, h)
    const [sin, cos] = [Math.sin(f.az), Math.cos(f.az)]
    const across = (x - f.x) * cos - (z - f.z) * sin
    const down = ((x - f.x) * sin + (z - f.z) * cos) * Math.sin(ELEVATION) - y * Math.cos(ELEVATION)
    return [w / 2 + across * px, h / 2 + down * px]
  }

  // The same through the perspective lens the view opens with: a point nearer the viewer than the middle shows larger.
  const throughLens = (f: { x: number; z: number; zoom: number; az: number }, [x, z, y]: number[], w: number, h: number) => {
    const px = f.zoom * frameScale(w, h)
    const distance = h / (2 * px * Math.tan((15 * Math.PI) / 360))
    const near = ((x - f.x) * Math.sin(f.az) + (z - f.z) * Math.cos(f.az)) * Math.cos(ELEVATION) + y * Math.sin(ELEVATION)
    const [sx, sy] = onScreen(f, [x, z, y], w, h)
    const k = distance / (distance - near)
    return [w / 2 + (sx - w / 2) * k, h / 2 + (sy - h / 2) * k]
  }

  // The site cards as the page draws them (measured at 1440 x 900 with Inter loaded, in px of the 1440 layout):
  // with the sites' own names, and with long customer names a deployment's config gives them.
  const CARDS = {
    own: [160.9, 140.4, 175.7, 192.1, 195.1].map((w) => ({ w, h: 55.3 })),
    long: [275.3, 250.3, 334.8, 261.4, 236.7].map((w) => ({ w, h: 55.3 })),
  }
  // The desktop's panels as the page draws them, in px of the 1440 layout: the top bar; the KPI cards (77 px
  // down, 69 tall, 212 wide, from 31 px in: in a row 10 apart, or a column 8 apart below 1120 px); the camera
  // controls and the card from 410 px from the right edge, 79 px down; the tracker (31 px in, 26 px up, 121
  // tall); the operations panel (26 px in from the right, 430 wide, up to 202 tall, its foot 26 px up, or
  // 157 px on the tracker below 1360 px); the network map (31 px in, its foot 157 px up), open 210 by 224 px,
  // or its 36 px button, drawn where the open map fits under the KPI cards.
  const panelsOf = (w: number, h: number, ui: number, mapOpen = false) => {
    const L = w / ui
    const H = h / ui
    const kpi = L < 1120 ? [0, 1, 2].map((i) => [31, 243, 77 + i * 77, 146 + i * 77]) : [0, 1, 2].map((i) => [31 + i * 222, 243 + i * 222, 77, 146])
    const opsFoot = L < 1360 ? 157 : 26
    const named: [string, number[]][] = [
      ['top bar', [0, L, 0, 64]],
      ...kpi.map((k, i): [string, number[]] => [`KPI card ${i + 1}`, k]),
      ['camera controls and card', [L - 410, L, 79, H - 147]],
      ['tracker', [31, 31 + Math.min(860, L - 62), H - 147, H - 26]],
      ['operations panel', [L - 456, L - 26, H - opsFoot - 202, H - opsFoot]],
    ]
    if (H - 157 - 224 >= (L < 1120 ? 300 : 146) + 8) named.push(mapOpen ? ['open map', [31, 241, H - 381, H - 157]] : ['map button', [31, 67, H - 193, H - 157]])
    return named.map(([name, [l, r, t, b]]) => ({ name, left: l * ui, right: r * ui, top: t * ui, bottom: b * ui }))
  }

  it('on a desktop keeps every site card clear of the panels, as wide as it is drawn, and the view as set where they fit', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    const { OVERVIEW } = await import('../domains/warehouse/scene/framing')
    const sites = SITE_ORDER.map((id) => SITES[id])
    for (const [w, h, names, mapOpen = false] of [
      [1000, 900, 'own'],
      [1100, 700, 'own'],
      [1280, 600, 'own'],
      [1280, 720, 'own'],
      [1440, 900, 'own'],
      [1920, 1080, 'own'],
      [1000, 900, 'long'],
      [1280, 720, 'long'],
      [1440, 900, 'long'],
      // With the network map open (M).
      [1000, 900, 'own', true],
      [1100, 900, 'own', true],
      [1280, 720, 'own', true],
      [1440, 900, 'own', true],
      [1440, 900, 'long', true],
    ] as const) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      const plates = CARDS[names]
      const f = overviewFrame(sites, false, plates, mapOpen)
      const ui = uiScale(w, false, h)
      // Each card 8 px over its anchor as the perspective lens shows it, lifted clear of those below it as drawn.
      const cards = sites.map((s, i) => {
        const [sx, sy] = throughLens(f, [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]], w, h)
        const [cw, ch] = [plates[i].w * ui, plates[i].h * ui]
        return { id: s.id, left: sx - cw / 2, right: sx + cw / 2, top: sy - 8 * ui - ch, bottom: sy - 8 * ui }
      })
      const lifts = declutter(cards)
      for (const [i, c] of cards.entries()) {
        const where = `${c.id} (${names} names${mapOpen ? ', map open' : ''}) at ${w}x${h}`
        const card = { left: c.left, right: c.right, top: c.top - lifts[i], bottom: c.bottom + 8 * ui }
        expect(card.left, where).toBeGreaterThanOrEqual(0)
        expect(card.right, where).toBeLessThanOrEqual(w)
        for (const p of panelsOf(w, h, ui, mapOpen)) {
          const over = Math.min(card.right, p.right) - Math.max(card.left, p.left) > 0.05 && Math.min(card.bottom, p.bottom) - Math.max(card.top, p.top) > 0.05
          expect(over, `${where}: under the ${p.name}`).toBe(false)
        }
      }
    }
    // Where they fit, the view as set.
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    expect(overviewFrame(sites, false, CARDS.own)).toMatchObject({ x: OVERVIEW.x, z: OVERVIEW.z, zoom: (900 * 0.74) / 250 })
  })

  it("on a touch screen's desktop, keeps every site card clear of its larger controls and operations panel", async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    const { DESK_SIZES, phoneQuery } = await import('../app/layout')
    const sites = SITE_ORDER.map((id) => SITES[id])
    // A finger the main pointer; the window wide and tall enough for the desktop layout.
    vi.stubGlobal('matchMedia', (text: string) => ({ matches: text === '(pointer: coarse)' ? true : text === phoneQuery() ? false : false, addEventListener() {}, removeEventListener() {} }))
    // Where the cards come to stand beside the column or over the panel's head.
    for (const [w, h] of [
      [1100, 700],
      [1180, 800],
      [1280, 800],
      [1440, 760],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      const f = overviewFrame(sites, false, CARDS.own)
      const ui = uiScale(w, true, h)
      const cards = sites.map((s, i) => {
        const [sx, sy] = throughLens(f, [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]], w, h)
        const [cw, ch] = [CARDS.own[i].w * ui, CARDS.own[i].h * ui]
        return { id: s.id, left: sx - cw / 2, right: sx + cw / 2, top: sy - 8 * ui - ch, bottom: sy - 8 * ui }
      })
      const lifts = declutter(cards)
      const L = w / ui
      const opsFoot = L < 1360 ? 157 : 26
      // The operations panel at its tallest on a touch screen, and the 50 px camera column, 423 px from the right.
      const ops = { left: (L - 456) * ui, right: w, top: h - (opsFoot + DESK_SIZES.touch.ops) * ui, bottom: h }
      const column = { left: (L - 423) * ui, right: w, top: 0, bottom: h }
      for (const [i, c] of cards.entries()) {
        const card = { left: c.left, right: c.right, top: c.top - lifts[i], bottom: c.bottom + 8 * ui }
        for (const [name, p] of [['operations panel', ops], ['camera column', column]] as const) {
          const over = Math.min(card.right, p.right) - Math.max(card.left, p.left) > 0.05 && Math.min(card.bottom, p.bottom) - Math.max(card.top, p.top) > 0.05
          expect(over, `${c.id} at ${w}x${h}: under the ${name}`).toBe(false)
        }
      }
    }
  })

  it('without the card, frames the site cards in the room it would take, clear of the camera controls at the edge', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    const { config, resolveConfig } = await import('../app/config')
    const sites = SITE_ORDER.map((id) => SITES[id])
    const was = { ...config.features }
    try {
      Object.assign(config.features, resolveConfig({}, {}, '?features=-detail').features)
      for (const [w, h] of [
        [760, 900],
        [1280, 720],
        [1440, 900],
      ]) {
        vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
        const f = overviewFrame(sites, false, CARDS.own)
        const ui = uiScale(w, false, h)
        const cards = sites.map((s, i) => {
          const [sx, sy] = throughLens(f, [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]], w, h)
          const [cw, ch] = [CARDS.own[i].w * ui, CARDS.own[i].h * ui]
          return { id: s.id, left: sx - cw / 2, right: sx + cw / 2, top: sy - 8 * ui - ch, bottom: sy - 8 * ui }
        })
        const lifts = declutter(cards)
        const placed = cards.map((c, i) => ({ ...c, top: c.top - lifts[i], bottom: c.bottom + 8 * ui }))
        // The camera controls, 37 px wide and 26 px in from the right edge (CameraControls), and the panels beside them.
        const panels = panelsOf(w, h, ui).filter((p) => p.name !== 'camera controls and card')
        panels.push({ name: 'camera controls', left: w - (26 + 37) * ui, right: w - 26 * ui, top: 79 * ui, bottom: h })
        for (const c of placed) {
          expect(c.right, `${c.id} at ${w}x${h}`).toBeLessThanOrEqual(w)
          for (const p of panels) {
            const over = Math.min(c.right, p.right) - Math.max(c.left, p.left) > 0.05 && Math.min(c.bottom, p.bottom) - Math.max(c.top, p.top) > 0.05
            expect(over, `${c.id} at ${w}x${h}: under the ${p.name}`).toBe(false)
          }
        }
        // On a narrow window, where the cards need it, into the room the card would have taken.
        if (w === 760) expect(Math.max(...placed.map((c) => c.right))).toBeGreaterThan(w - 410)
      }
    } finally {
      Object.assign(config.features, was)
    }
  })

  it('finds the least move that clears the panels, and the least left over them where none does', async () => {
    const { leastMove } = await import('./camera')
    const room = { left: 0, right: 1000, top: 0, bottom: 800 }
    // A column of cards in the top left corner, as the KPI column stands there.
    const column = { left: 0, right: 250, top: 0, bottom: 300 }
    const box = { left: 100, right: 300, top: 200, bottom: 260 }
    // Clear of it 100 px down, or 150 px across: down.
    expect(leastMove([box], room, [column])).toEqual({ x: 0, y: 100, over: 0 })
    // Clear already: no move.
    expect(leastMove([{ ...box, left: 400, right: 600 }], room, [column])).toEqual({ x: 0, y: 0, over: 0 })
    // Two boxes, one blocked below by the room's foot: the move is across.
    const low = { left: 100, right: 300, top: 700, bottom: 790 }
    expect(leastMove([box, low], room, [column])).toEqual({ x: 150, y: 0, over: 0 })
    // A box that cannot clear it: as far from it as the room allows, 20 px across and 10 down, 230 x 190 px left over it.
    const wide = { left: 0, right: 980, top: 100, bottom: 790 }
    expect(leastMove([wide], room, [column])).toEqual({ x: 20, y: 10, over: 230 * 190 })
  })

  // The sites' name pills as a phone draws them (measured at 390 x 844, touch padding): their own names, and long ones.
  const PILLS = {
    own: [137.4, 138.3, 169.8, 184.2, 187].map((w) => ({ w, h: 30 })),
    long: [258.4, 236.3, 312.2, 247.2, 224.2].map((w) => ({ w, h: 30 })),
  }

  /**
   * The name pills as a phone draws them for a view: each 7 px over its anchor through the lens, centred, lifted
   * clear of those below it as Overlays does, and how far each runs under what stands at the top (the KPI strip,
   * its foot at 118 px, or the top bar where it makes way), under the sheet, off the screen's sides and under the
   * camera controls, in px.
   */
  const pillsAt = async (f: { x: number; z: number; zoom: number; az: number }, w: number, h: number, open: boolean, plates = PILLS.own) => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { PHONE_SHEET, phoneControls, phoneTopFoot } = await import('../app/layout')
    const boxes = SITE_ORDER.map((id, i) => {
      const s = SITES[id]
      const [sx, sy] = throughLens(f, [s.origin[0] + s.labelAt[0], s.origin[1] + s.labelAt[2], s.labelAt[1]], w, h)
      return { left: sx - plates[i].w / 2, right: sx + plates[i].w / 2, top: sy - 7 - plates[i].h, bottom: sy - 7 }
    })
    const lifts = declutter(boxes)
    const top = phoneTopFoot(open ? h : Infinity)
    const sheet = open ? h * (1 - PHONE_SHEET) : h - PHONE_PEEK
    const controls = phoneControls(w, h, open)
    return boxes.map((b, i) => {
      const pill = { ...b, top: b.top - lifts[i], bottom: b.bottom - lifts[i] }
      const under = (p: { left: number; right: number; top: number; bottom: number } | null) =>
        !p ? 0 : Math.min(Math.max(0, Math.min(pill.right, p.right) - Math.max(pill.left, p.left)), Math.max(0, Math.min(pill.bottom, p.bottom) - Math.max(pill.top, p.top)))
      return { id: SITE_ORDER[i], pill, top: top - pill.top, sheet: pill.bottom - sheet, sides: Math.max(-pill.left, pill.right - w), controls: under(controls) }
    })
  }

  it('on a phone, open or collapsed, keeps every name pill as drawn, lifted clear of the others, under the KPI strip, above the sheet and off the camera controls', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    // [width, height, open, px a pill may run under a panel]: five 30 px pills stacked (they all overlap across
    // on a narrow screen) need 174 px; above the open sheet at 360 x 640 there are 164, and the 10 px left over
    // are shared between the top and the foot, the names still whole.
    for (const [w, h, open, most] of [
      [312, 675, false, 0],
      [312, 675, true, 0],
      [360, 640, false, 0],
      [360, 640, true, 5.5],
      [360, 740, true, 0],
      [390, 844, false, 0],
      [390, 844, true, 0],
    ] as const) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      const f = overviewFrame(
        SITE_ORDER.map((id) => SITES[id]),
        open,
        PILLS.own,
      )
      for (const p of await pillsAt(f, w, h, open)) {
        const where = `${p.id} at ${w}x${h}${open ? ', sheet open' : ''}`
        expect(p.top, `${where}: under the KPI strip`).toBeLessThanOrEqual(most + 1e-6)
        expect(p.sheet, `${where}: under the sheet`).toBeLessThanOrEqual(most + 1e-6)
        expect(p.sides, `${where}: off the screen`).toBeLessThanOrEqual(1e-6)
        expect(p.controls, `${where}: under the camera controls`).toBeLessThanOrEqual(most + 1e-6)
      }
    }
  })

  it("on a phone on its side, open or collapsed, keeps every name pill left of the side sheet, under the KPI strip and off the camera controls, and each site's buildings above the screen's foot", async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    const { SIDE_QUERY, phoneQuery, sideWidth } = await import('../app/layout')
    // [width, height, px a name may run under the strip, px of the buildings' front that may run off the foot]: the
    // owner's 675 x 312 leaves 194 px under the strip, too few for the five names even at the rig's farthest zoom,
    // where they share what is left over and the lowest site runs off the foot; at 740 x 360 the view starts within
    // 6 % of that zoom (1.59 against 1.5), and even there the names and WH-05's front do not fit together: its front
    // runs 6 px off the foot. The names come first.
    for (const [w, h, under, off] of [
      [667, 375, 0, -8],
      [675, 312, 6, 40],
      [740, 360, 0, 8],
      [844, 390, 0, -8],
      [932, 430, 0, -8],
      [1280, 450, 0, -8],
    ])
      for (const open of [false, true]) {
        vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
        vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === phoneQuery() || q === SIDE_QUERY }))
        const f = overviewFrame(
          SITE_ORDER.map((id) => SITES[id]),
          open,
          PILLS.own,
        )
        for (const { id, pill, controls } of await pillsAt(f, w, h, open)) {
          const where = `${id} at ${w}x${h}${open ? ', sheet open' : ''}`
          expect(pill.top, `${where}: under the KPI strip`).toBeGreaterThanOrEqual(118 - under - 1e-6)
          expect(pill.bottom, `${where}: off the foot`).toBeLessThanOrEqual(h + under + 1e-6)
          expect(pill.left, `${where}: off the left`).toBeGreaterThanOrEqual(-1e-6)
          expect(pill.right, `${where}: under the sheet`).toBeLessThanOrEqual(w - 8 - sideWidth(w) + 1e-6)
          expect(controls, `${where}: under the camera controls`).toBeLessThanOrEqual(1e-6)
          // Its buildings' front, as the lens draws it, 8 px above the screen's foot (nothing else stands there).
          const { c, s } = SITES[id].bounds
          const [ox, oz] = SITES[id].origin
          const corners = [-1, 1].flatMap((dx) => [-1, 1].map((dz) => [ox + c[0] + (dx * s[0]) / 2, oz + c[2] + (dz * s[2]) / 2, 0]))
          expect(Math.max(...corners.map((p) => throughLens(f, p, w, h)[1])), `${where}: its buildings above the foot`).toBeLessThanOrEqual(h + off + 1e-6)
        }
      }
  })

  it('on a phone on its side, frames the network the same with the sheet open or collapsed, so opening it moves nothing', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    const { SIDE_QUERY, phoneQuery } = await import('../app/layout')
    for (const [w, h] of [
      [667, 375],
      [675, 312],
      [844, 390],
      [1280, 450],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === phoneQuery() || q === SIDE_QUERY }))
      const [collapsed, open] = [false, true].map((o) => overviewFrame(SITE_ORDER.map((id) => SITES[id]), o, PILLS.own))
      expect(open, `${w}x${h}`).toEqual(collapsed)
    }
  })

  it('on a phone without the KPI strip, or without the top bar too, frames the network in the room they leave', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame } = await import('./camera')
    const { config, resolveConfig } = await import('../app/config')
    const was = { ...config.features }
    try {
      // What stands at the top: the top bar (its foot at 56 px), or nothing.
      for (const [search, foot] of [
        ['?features=-kpi', 56],
        ['?ui=compact', 0],
      ] as const) {
        Object.assign(config.features, resolveConfig({}, {}, search).features)
        for (const [w, h] of [
          [312, 675],
          [360, 640],
        ]) {
          vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
          const pills = await pillsAt(overviewFrame(SITE_ORDER.map((id) => SITES[id]), true, PILLS.own), w, h, true)
          const where = `${search} at ${w}x${h}`
          for (const p of pills) {
            expect(p.pill.top, `${p.id} ${where}: under the top`).toBeGreaterThanOrEqual(foot + 4 - 0.05)
            expect(p.sheet, `${p.id} ${where}: under the sheet`).toBeLessThanOrEqual(0.05)
            expect(p.controls, `${p.id} ${where}: under the camera controls`).toBeLessThanOrEqual(0.05)
          }
          // Up into the room the strip, its foot at 118 px, would have taken.
          expect(Math.min(...pills.map((p) => p.pill.top)), where).toBeLessThan(118)
        }
      }
    } finally {
      Object.assign(config.features, was)
    }
  })

  it('on a phone, keeps pills capped at three fifths of the screen whole, and lets longer ones run off rather than shrink the network away', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame, ZOOM_MIN } = await import('./camera')
    const sites = SITE_ORDER.map((id) => SITES[id])
    for (const [w, h] of [
      [312, 675],
      [390, 844],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      // Long names, their pills capped by the page at three fifths of its width, the name cut short.
      const capped = PILLS.long.map((p) => ({ ...p, w: Math.min(p.w, 0.6 * w) }))
      for (const open of [false, true]) {
        const f = overviewFrame(sites, open, capped)
        for (const p of await pillsAt(f, w, h, open, capped)) {
          const where = `${p.id} at ${w}x${h}${open ? ', sheet open' : ''}`
          expect(Math.max(p.top, p.sheet, p.sides, p.controls), where).toBeLessThanOrEqual(1e-6)
        }
      }
      // As long as drawn, wider than fits: the network no smaller than two thirds of its own names' view.
      const own = overviewFrame(sites, false, PILLS.own)
      const long = overviewFrame(sites, false, PILLS.long)
      expect(long.zoom).toBeGreaterThanOrEqual(Math.max(ZOOM_MIN, (2 / 3) * own.zoom * 0.9))
    }
  })

  it('on a phone, does not take names as wide as the screen so far out that the network is too small to read', async () => {
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { overviewFrame, ZOOM_MIN } = await import('./camera')
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    const sites = SITE_ORDER.map((id) => SITES[id])
    const own = overviewFrame(sites, false, PILLS.own)
    const long = overviewFrame(sites, false, PILLS.long)
    // Out a little further for them, not to the least zoom there is.
    expect(long.zoom).toBeLessThan(own.zoom)
    expect(long.zoom).toBeGreaterThan(ZOOM_MIN * 1.5)
  })
})
