import { afterEach, describe, expect, it, vi } from 'vitest'

describe('recovering the scene', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('leaves the building it failed in, so trying again does not fail the same way', async () => {
    vi.useFakeTimers()
    // The hall is framed for the window it is shown in.
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    vi.resetModules()
    await import('../testing/warehouse')
    const { useStore } = await import('./useStore')
    useStore.getState().enterSite('WH-05')
    await vi.advanceTimersByTimeAsync(300)
    expect(useStore.getState().inside).toBe('WH-05')

    useStore.setState({ graphics: 'failed' })
    useStore.getState().recoverScene()
    expect(useStore.getState()).toMatchObject({ inside: null, graphics: 'ok', veil: false })
  })

  it('stays where it is when the yard is what failed', async () => {
    // A site's view is framed for the window too.
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 })
    vi.resetModules()
    await import('../testing/warehouse')
    const { useStore } = await import('./useStore')
    useStore.getState().goToSite('WH-03')
    useStore.setState({ graphics: 'failed' })
    useStore.getState().recoverScene()
    expect(useStore.getState()).toMatchObject({ inside: null, activeSite: 'WH-03', graphics: 'ok' })
  })
})

describe('the view and the phone sheet', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const setUp = async (width: number, height: number) => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { innerWidth: width, innerHeight: height })
    vi.resetModules()
    await import('../testing/warehouse')
    const { useStore } = await import('./useStore')
    const { INDOOR, NO_HOLD, cam, deskHold, holdAt, sheetHold } = await import('../scene/camera')
    const { inPhoneLayout } = await import('../app/layout')
    const { world } = await import('../domains/warehouse/sim/world')
    const { indoorSpots } = await import('../scene/spots')
    // As the page opens (App.tsx): on the first site's home view, which allows for the desktop's panels.
    cam.hold = inPhoneLayout() ? NO_HOLD : deskHold()
    const at = () => ({ x: cam.gx, z: cam.gz })
    const near = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      expect(a.x).toBeCloseTo(b.x)
      expect(a.z).toBeCloseTo(b.z)
    }
    // Where the panels move what is framed: above the open sheet (left of the controls beside it), or left of the desktop's card.
    const sheet = () => holdAt(sheetHold())
    const desk = () => holdAt(deskHold())
    return { useStore, INDOOR, cam, holdAt, sheetHold, deskHold, sheet, desk, world, indoorSpots, at, near }
  }

  it('opens a desktop without the right-hand card on its first site framed for the room it has, as a phone is', async () => {
    const { useStore, at, near } = await setUp(1440, 900)
    const { openView } = await import('./useStore')
    const { config } = await import('../app/config')
    const start = at()
    // With the card: the camera's own start, the first site's desktop home, which allows for the card.
    openView({})
    near(at(), start)
    config.features.detail = false
    try {
      openView({})
      const opened = at()
      expect(Math.hypot(opened.x - start.x, opened.z - start.z)).toBeGreaterThan(1)
      // Where its home view frames it.
      useStore.getState().goToSite(useStore.getState().activeSite)
      near(at(), opened)
    } finally {
      config.features.detail = true
    }
  })

  it('on a phone, moves what is in view up above the opened sheet, from wherever it is, and back down', async () => {
    const { useStore, cam, sheet, at, near } = await setUp(390, 844)
    // The reader has panned somewhere.
    cam.gx += 12
    cam.gz -= 5
    const before = at()
    const [dx, dz] = sheet()
    useStore.getState().setSheet(true)
    near(at(), { x: before.x + dx, z: before.z + dz })
    useStore.getState().setSheet(true)
    near(at(), { x: before.x + dx, z: before.z + dz })
    useStore.getState().setSheet(false)
    near(at(), before)
  })

  it('collapsing after a pinch or a turn moves the view by the lift it needs then, not the one it had', async () => {
    const { useStore, cam, sheet, at, near } = await setUp(390, 844)
    useStore.getState().setSheet(true)
    // Zoomed in about the middle: the goal stays, and less ground now fills the lift.
    cam.gzoom *= 2.5
    let before = at()
    let [dx, dz] = sheet()
    useStore.getState().setSheet(false)
    near(at(), { x: before.x - dx, z: before.z - dz })
    // Turned a quarter while open: the view comes down the screen as it now stands.
    useStore.getState().setSheet(true)
    cam.gaz += Math.PI / 2
    before = at()
    ;[dx, dz] = sheet()
    useStore.getState().setSheet(false)
    near(at(), { x: before.x - dx, z: before.z - dz })
  })

  it('a window widened to the desktop layout drops the lift for the card; narrowed again with the sheet open, it is lifted again', async () => {
    const { useStore, sheet, desk, at, near } = await setUp(390, 844)
    const before = at()
    useStore.getState().setSheet(true)
    const [dx, dz] = sheet()
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 })
    useStore.getState().settleSheet()
    const [cx, cz] = desk()
    near(at(), { x: before.x + cx, z: before.z + cz })
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().settleSheet()
    near(at(), { x: before.x + dx, z: before.z + dz })
  })

  it('a pick framed again for the desktop layout holds no lift; back on the phone it is lifted once', async () => {
    const { useStore, cam, world, holdAt, sheet, at, near } = await setUp(390, 844)
    useStore.getState().setSheet(true)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 })
    useStore.getState().focusSelection()
    expect(cam.hold.up).toBe(0)
    const [cx, cz] = holdAt(cam.hold)
    const desk = at()
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().settleSheet()
    const [dx, dz] = sheet()
    near(at(), { x: desk.x - cx + dx, z: desk.z - cz + dz })
  })

  it('steps out of a hall into the yard as it was, down again if the sheet collapsed inside', async () => {
    const { useStore, cam, at, near } = await setUp(390, 844)
    const yard = at()
    useStore.getState().setSheet(true)
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    // Stepping in collapses the sheet (the sheet does that); the hall was framed for it collapsed.
    const hall = at()
    useStore.getState().setSheet(false)
    near(at(), hall)
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    near(at(), yard)
    expect(cam.x).toBeCloseTo(cam.gx)
    // Opened again in the yard, it lifts as anywhere.
    useStore.getState().setSheet(true)
    expect(at().z).not.toBeCloseTo(yard.z)
  })

  it('steps out of a hall with the sheet open and nothing picked straight into the yard it collapses onto', async () => {
    const { useStore, at, near } = await setUp(390, 844)
    const yard = at()
    useStore.getState().setSheet(true)
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    // Opened again inside, then out: the sheet collapses on the way, and the yard is not lifted first.
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    near(at(), yard)
    useStore.getState().setSheet(false)
    near(at(), yard)
  })

  it('frames the whole network for the room the sheet leaves, open or collapsed', async () => {
    const { useStore, cam, at, near } = await setUp(390, 844)
    const { overviewFrame } = await import('../scene/camera')
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const sites = SITE_ORDER.map((id) => SITES[id])
    useStore.getState().setSheet(true)
    useStore.getState().goOverview()
    const open = overviewFrame(sites, true)
    expect(cam.gzoom).toBeCloseTo(open.zoom)
    near(at(), open)
    useStore.getState().setSheet(false)
    const collapsed = overviewFrame(sites, false)
    expect(cam.gzoom).toBeCloseTo(collapsed.zoom)
    near(at(), collapsed)
    // Above the open sheet the network is shown smaller, not cut off.
    expect(open.zoom).toBeLessThan(collapsed.zoom)
  })

  it('keeps the site of a pick in the top bar while it is shown above the sheet', async () => {
    const { useStore, cam, world } = await setUp(390, 844)
    const { siteInView } = await import('../scene/camera')
    const { SITE_ORDER } = await import('../domains/warehouse/data/sites')
    for (const site of SITE_ORDER) {
      useStore.getState().goToSite(site)
      const refs = [
        ...world.docks.filter((d) => d.siteId === site).map((d) => ({ kind: 'dock' as const, id: d.id })),
        ...world.forklifts.filter((f) => f.siteId === site).map((f) => ({ kind: 'forklift' as const, id: f.id })),
      ]
      for (const ref of refs) {
        useStore.getState().select(ref)
        useStore.getState().setSheet(true)
        // Arrived where it was going.
        cam.x = cam.gx
        cam.z = cam.gz
        cam.zoom = cam.gzoom
        cam.az = cam.gaz
        expect(siteInView(cam.hold), `${ref.kind} ${ref.id}`).toBe(site)
        useStore.getState().select(null)
      }
    }
  })

  it('on a desktop, leaves the view where it is', async () => {
    const { useStore, at } = await setUp(1440, 900)
    const before = at()
    useStore.getState().setSheet(true)
    expect(at()).toEqual(before)
  })

  it('frames a site above the sheet that is open, and drops it when the sheet collapses', async () => {
    const { useStore, cam, sheet, at, near } = await setUp(390, 844)
    useStore.getState().setSheet(true)
    useStore.getState().goToSite('WH-02')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const { world } = await import('../domains/warehouse/sim/world')
    const home = siteFrame(
      SITES['WH-02'],
      world.docks.filter((d) => d.siteId === 'WH-02'),
      world.chargers.filter((c) => c.siteId === 'WH-02'),
    )
    expect(cam.gzoom).toBeCloseTo(home.zoom)
    const [dx, dz] = sheet()
    near(at(), { x: home.x + dx, z: home.z + dz })
    useStore.getState().setSheet(false)
    near(at(), home)
  })

  it('does not lift twice when a selection already framed itself above the sheet', async () => {
    const { useStore, world, at, near } = await setUp(390, 844)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    const framed = at()
    useStore.getState().setSheet(true)
    near(at(), framed)
  })

  it('inside a hall on a phone, frames a pick where the hall says it stands, above the sheet', async () => {
    const { useStore, INDOOR, world, indoorSpots, sheet, at, near } = await setUp(390, 844)
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    const [dx, dz] = sheet()
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    // The sheet that opens on it does not lift it again; cleared and collapsed, the view goes down.
    useStore.getState().setSheet(true)
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    useStore.getState().select(null)
    useStore.getState().setSheet(false)
    near(at(), { x: INDOOR.x + 10, z: INDOOR.z - 4 })
  })

  it('inside a hall on a desktop, a pick and centring go to the pick where the hall says it stands, else to the hall', async () => {
    const { useStore, INDOOR, cam, world, indoorSpots, desk, at, near } = await setUp(1440, 900)
    const { framePlaced } = await import('./useStore')
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const [forklift, other] = world.forklifts.filter((f) => f.siteId === 'WH-01')
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    // Picked, it is brought into view clear of the panel, as in the yard.
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    const [dx, dz] = desk()
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    // Moved away by the reader, centring brings it back.
    cam.gx += 5
    useStore.getState().focusSelection()
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    // One the hall has not placed: centring goes to the hall; picking it leaves the view until it is placed.
    indoorSpots.delete(`forklift:${other.id}`)
    useStore.getState().select({ kind: 'forklift', id: other.id })
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    useStore.getState().focusSelection()
    near(at(), { x: INDOOR.x + dx, z: INDOOR.z + 3 + dz })
    // A link's pick, made before the hall placed it, is framed once it is.
    useStore.getState().select({ kind: 'forklift', id: other.id })
    indoorSpots.set(`forklift:${other.id}`, { x: -20, z: 6 })
    framePlaced()
    near(at(), { x: INDOOR.x - 20 + dx, z: INDOOR.z + 6 + dz })
    indoorSpots.clear()
  })

  it('on a phone, a pick made inside before the hall placed it (a link opened there) is framed once it is placed', async () => {
    const { useStore, INDOOR, cam, world, indoorSpots, sheet, at, near } = await setUp(390, 844)
    const { framePlaced } = await import('./useStore')
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const hall = at()
    const [forklift, other] = world.forklifts.filter((f) => f.siteId === 'WH-01')
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    framePlaced()
    near(at(), hall)
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    framePlaced()
    // As centring would, for the sheet as it is: collapsed, then lifted once as it opens.
    near(at(), { x: INDOOR.x + 10, z: INDOOR.z - 4 })
    useStore.getState().setSheet(true)
    const [dx, dz] = sheet()
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    // Only once: moved by the reader after that, the view is left alone.
    cam.gx += 5
    const moved = at()
    framePlaced()
    near(at(), moved)
    // Gone into another hall before it was placed: nothing is framed when it is.
    indoorSpots.clear()
    useStore.getState().select({ kind: 'forklift', id: other.id })
    useStore.getState().enterSite('WH-02')
    await vi.advanceTimersByTimeAsync(300)
    const there = at()
    indoorSpots.set(`forklift:${other.id}`, { x: -20, z: 6 })
    framePlaced()
    near(at(), there)
    indoorSpots.clear()
  })

  it('on a phone, a pick the hall does not place in its first frames (a truck on the road) is let go', async () => {
    const { useStore, INDOOR, world, indoorSpots, at, near } = await setUp(390, 844)
    const { framePlaced } = await import('./useStore')
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const [forklift] = world.forklifts.filter((f) => f.siteId === 'WH-01')
    const key = `forklift:${forklift.id}`
    // Placed in the 30th frame: framed.
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    for (let i = 0; i < 29; i++) framePlaced()
    indoorSpots.set(key, { x: 10, z: -4 })
    framePlaced()
    near(at(), { x: INDOOR.x + 10, z: INDOOR.z - 4 })
    // Not by then: when it turns up, the view stays where the reader has it.
    indoorSpots.clear()
    useStore.getState().select(null)
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    for (let i = 0; i < 30; i++) framePlaced()
    const before = at()
    indoorSpots.set(key, { x: -20, z: 6 })
    framePlaced()
    near(at(), before)
    indoorSpots.clear()
  })

  it('on a desktop, frames a hall clear of its banner as drawn: at once as it is drawn with the hall, easing as it changes, not once the view is moved', async () => {
    const { useStore, cam, world, deskHold, holdAt } = await setUp(1280, 800)
    const { bannerMeasured } = await import('./useStore')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const sideDoors = world.docks.some((d) => d.siteId === 'WH-05' && d.heading !== 0)
    // The goal for the hall framed clear of a banner that wide, with the hold the desktop adds.
    const framed = (w: number) => {
      const f = hallFrame(HALLS.highbay, { sideDoors, banner: { w, h: 38 } })
      const [dx, dz] = holdAt(deskHold(), f.zoom, f.az)
      return [f.x + dx, f.z + dz, f.zoom]
    }
    const goal = () => [cam.gx, cam.gz, cam.gzoom]
    const live = () => [cam.x, cam.z, cam.zoom]
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    expect(framed(620)).not.toEqual(framed(391))
    useStore.getState().enterSite('WH-05')
    await vi.advanceTimersByTimeAsync(300)
    // Drawn with the hall: framed for it at once, before anything of the hall is seen.
    bannerMeasured('WH-05', 620, 38, true)
    near(goal(), framed(620))
    near(live(), goal())
    // Another size (another language): framed again, the view easing there.
    bannerMeasured('WH-05', 391, 38)
    near(goal(), framed(391))
    expect(live()[2]).not.toBeCloseTo(goal()[2], 6)
    // Another site's banner frames nothing; nor does one once the reader has moved the view.
    bannerMeasured('WH-01', 620, 38)
    near(goal(), framed(391))
    cam.gx += 3
    const moved = goal()
    bannerMeasured('WH-05', 620, 38)
    expect(goal()).toEqual(moved)
    // The view framed whole again (the home key) is framed for the banner as last measured.
    useStore.getState().goHome()
    near(goal(), framed(620))
  })

  it("on a desktop, frames a hall for its own site's banner only, and leaves a view a pick or a followed truck holds as it is when the banner changes", async () => {
    const { useStore, cam, world, indoorSpots, deskHold, holdAt } = await setUp(1280, 800)
    const { bannerMeasured, framePlaced } = await import('./useStore')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { shownInHall } = await import('../domains/warehouse/scene/interior/picked')
    const framed = (banner?: { w: number; h: number }) => {
      const f = hallFrame(HALLS.cold, { sideDoors: world.docks.some((d) => d.siteId === 'WH-03' && d.heading !== 0), banner })
      const [dx, dz] = holdAt(deskHold(), f.zoom, f.az)
      return [f.x + dx, f.z + dz, f.zoom]
    }
    const goal = () => [cam.gx, cam.gz, cam.gzoom]
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    const step = async (id: 'WH-03' | 'WH-05') => {
      useStore.getState().enterSite(id)
      await vi.advanceTimersByTimeAsync(300)
    }
    // Another hall's banner, measured there, is not taken for this one's: it is framed as wide as banners are taken to be.
    expect(framed({ w: 620, h: 38 })).not.toEqual(framed())
    // The two widths the name takes in two languages frame it apart.
    expect(framed({ w: 371, h: 38 })).not.toEqual(framed({ w: 336, h: 38 }))
    await step('WH-05')
    bannerMeasured('WH-05', 620, 38, true)
    await step('WH-03')
    near(goal(), framed())
    bannerMeasured('WH-03', 371, 38, true)
    near(goal(), framed({ w: 371, h: 38 }))
    const whole = goal()
    // A pick waiting for the hall to place it (a link opened inside on one): the banner changing then (the fonts
    // coming in) frames nothing, and the pick is framed where the hall places it, at the zoom it had.
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-03')!
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    expect(goal()).toEqual(whole)
    bannerMeasured('WH-03', 336, 38)
    expect(goal()).toEqual(whole)
    indoorSpots.set(`forklift:${forklift.id}`, { x: 6, z: -4 })
    framePlaced()
    const picked = goal()
    expect(picked).not.toEqual(whole)
    expect(picked[2]).toBe(whole[2])
    // Framed, it stays framed (another language).
    bannerMeasured('WH-03', 371, 38)
    expect(goal()).toEqual(picked)
    // A truck at a door followed before the hall has placed it: the view stays and the truck stays followed.
    const truck = world.trucks.find((t) => t.siteId === 'WH-03' && shownInHall({ kind: 'truck', id: t.id }))!
    useStore.getState().goHome()
    useStore.getState().select({ kind: 'truck', id: truck.id })
    useStore.getState().toggleFollow()
    const held = goal()
    bannerMeasured('WH-03', 336, 38)
    expect(goal()).toEqual(held)
    expect(cam.follow).toEqual({ kind: 'truck', id: truck.id })
    expect(useStore.getState().follow).toBe(true)
    // However the camera comes to follow something, a pick with it or not, the view moves with that alone.
    useStore.getState().select(null)
    useStore.getState().goHome()
    const followed = goal()
    cam.follow = { kind: 'truck', id: truck.id }
    bannerMeasured('WH-03', 371, 38)
    expect(goal()).toEqual(followed)
    cam.follow = null
    indoorSpots.clear()
  })

  it('on a desktop, frames a hall clear of the camera controls and the right-hand card as drawn: at once as they are drawn with it, easing as they change', async () => {
    const { useStore, cam, world, deskHold, holdAt } = await setUp(1440, 900)
    const { deskMeasured } = await import('./useStore')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const sideDoors = world.docks.some((d) => d.siteId === 'WH-01' && d.heading !== 0)
    type Size = { w: number; h: number }
    const framed = (tools?: Size, card?: Size) => {
      const f = hallFrame(HALLS.depot, { sideDoors, tools, card })
      const [dx, dz] = holdAt(deskHold(), f.zoom, f.az)
      return [f.x + dx, f.z + dz, f.zoom]
    }
    const goal = () => [cam.gx, cam.gz, cam.gzoom]
    const live = () => [cam.x, cam.z, cam.zoom]
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    const [tools, card, fewer] = [{ w: 37, h: 389 }, { w: 337, h: 485 }, { w: 37, h: 230 }]
    // Until they are measured, each is taken as tall as its room: framed apart from as they are drawn.
    expect(framed(tools, card)).not.toEqual(framed())
    expect(framed(fewer, card)).not.toEqual(framed(tools, card))
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    near(goal(), framed())
    // Drawn with the hall (a link opened inside): framed for them at once.
    deskMeasured('tools', tools.w, tools.h, true)
    deskMeasured('card', card.w, card.h, true)
    near(goal(), framed(tools, card))
    near(live(), goal())
    // Fewer tools drawn (a shorter room): framed again, easing there.
    deskMeasured('tools', fewer.w, fewer.h)
    near(goal(), framed(fewer, card))
    expect(live()).not.toEqual(goal())
    // Measured on the way out and in again, they frame the hall as it is stepped into.
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    near(goal(), framed(fewer, card))
  })

  it('on a phone, frames a hall clear of its banner as drawn, at once as it is drawn with the hall', async () => {
    // On its side, where the banner stands beside the hall, left of the side sheet.
    const { useStore, cam, world, holdAt } = await setUp(844, 390)
    const { bannerMeasured } = await import('./useStore')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const sideDoors = world.docks.some((d) => d.siteId === 'WH-04' && d.heading !== 0)
    const framed = (banner?: { w: number; h: number }) => {
      const f = hallFrame(HALLS.sawtooth, { sideDoors, banner })
      return [f.x, f.z, f.zoom]
    }
    const goal = () => [cam.gx, cam.gz, cam.gzoom]
    // What the view frames: the point held in the middle of the room the panels leave.
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    const drawnAs = { w: 304, h: 52 }
    expect(framed(drawnAs)).not.toEqual(framed())
    useStore.getState().enterSite('WH-04')
    await vi.advanceTimersByTimeAsync(300)
    near(held(), framed())
    bannerMeasured('WH-04', drawnAs.w, drawnAs.h, true)
    near(held(), framed(drawnAs))
    expect([cam.x, cam.z, cam.zoom]).toEqual(goal())
  })

  it("on a phone, frames a hall again for where the KPI strip's foot is measured, unless it has been moved", async () => {
    const { useStore, cam, world, holdAt } = await setUp(844, 390)
    const { bannerMeasured, stripMeasured } = await import('./useStore')
    const { hallFrame } = await import('../domains/warehouse/scene/framing')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { measureStrip } = await import('../app/layout')
    const sideDoors = world.docks.some((d) => d.siteId === 'WH-04' && d.heading !== 0)
    const banner = { w: 304, h: 52 }
    const framed = () => {
      const f = hallFrame(HALLS.sawtooth, { sideDoors, banner })
      return [f.x, f.z, f.zoom]
    }
    const goal = () => [cam.gx, cam.gz, cam.gzoom]
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    try {
      useStore.getState().enterSite('WH-04')
      await vi.advanceTimersByTimeAsync(300)
      bannerMeasured('WH-04', banner.w, banner.h, true)
      const before = goal()
      // Its labels wrapped onto a second line: the strip ends 13 px lower (App measures it).
      stripMeasured(131)
      near(held(), framed())
      expect(goal()).not.toEqual(before)
      // Zoomed in by the reader since: left as it is when the strip's foot moves again, the same point held in
      // the middle of the room left of the side sheet.
      cam.gzoom *= 1.2
      const zoomed = held()
      stripMeasured(118)
      near(held(), zoomed)
    } finally {
      measureStrip(118)
    }
  })

  it('a hall framed again for the desktop layout holds no lift, so its bounds are not shifted by one', async () => {
    const { useStore, cam, deskHold, world, indoorSpots } = await setUp(390, 844)
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    expect(cam.hold.up).toBeGreaterThan(0)
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 })
    useStore.getState().focusSelection()
    expect(cam.hold).toEqual(deskHold())
    indoorSpots.clear()
  })
})

describe('notices', () => {
  afterEach(() => vi.useRealTimers())

  it('a passing one goes by itself; one that must not be missed stays until dismissed, however many follow', async () => {
    vi.useFakeTimers()
    vi.resetModules()
    await import('../testing/warehouse')
    const { useStore } = await import('./useStore')
    const { toast } = useStore.getState()
    toast('The settings file could not be read', 'red', true)
    toast('Screenshot saved', 'green')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(useStore.getState().toasts.map((x) => x.text)).toEqual(['The settings file could not be read'])
    for (const text of ['a', 'b', 'c', 'd']) toast(text)
    expect(useStore.getState().toasts.map((x) => x.text)).toEqual(['The settings file could not be read', 'b', 'c', 'd'])
    const sticky = useStore.getState().toasts[0]
    useStore.getState().dismissToast(sticky.id)
    expect(useStore.getState().toasts.some((x) => x.id === sticky.id)).toBe(false)
  })
})

describe('framing what is picked, or in view, for the room the panels leave', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const setUp = async (width: number, height: number) => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { innerWidth: width, innerHeight: height })
    vi.resetModules()
    await import('../testing/warehouse')
    const { useStore } = await import('./useStore')
    const camera = await import('../scene/camera')
    const framing = await import('../domains/warehouse/scene/framing')
    const { inPhoneLayout } = await import('../app/layout')
    const { world } = await import('../domains/warehouse/sim/world')
    const { indoorSpots } = await import('../scene/spots')
    const { poseOf } = await import('../domains/warehouse/sim/view')
    const { cam, holdAt, deskHold, NO_HOLD } = camera
    cam.hold = inPhoneLayout() ? NO_HOLD : deskHold()
    const at = () => ({ x: cam.gx, z: cam.gz })
    const near = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      expect(a.x).toBeCloseTo(b.x)
      expect(a.z).toBeCloseTo(b.z)
    }
    /** The ground point in the middle of the room the panels leave. */
    const middle = () => {
      const [dx, dz] = holdAt(cam.hold)
      return { x: cam.gx - dx, z: cam.gz - dz }
    }
    /** Where a ground point lands on the window once the camera has arrived, by the rig's axes. */
    const onScreen = (x: number, z: number, y = 0) => {
      const w = window.innerWidth
      const h = window.innerHeight
      const px = cam.gzoom * camera.frameScale(w, h)
      const [sin, cos] = [Math.sin(cam.gaz), Math.cos(cam.gaz)]
      const across = (x - cam.gx) * cos - (z - cam.gz) * sin
      const down = ((x - cam.gx) * sin + (z - cam.gz) * cos) * Math.sin(camera.ELEVATION) - y * Math.cos(camera.ELEVATION)
      return [w / 2 + across * px, h / 2 + down * px]
    }
    const pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }
    const placeOf = (ref: { kind: 'forklift' | 'truck' | 'pallet' | 'dock' | 'container'; id: string }) => (poseOf(ref, pose), { ...pose })
    return { useStore, ...camera, ...framing, world, indoorSpots, at, near, middle, onScreen, placeOf }
  }

  it('a turned phone frames the pick again above the sheet, or beside it on its side, its pill clear of the top panels', async () => {
    const { useStore, world, onScreen, placeOf, pillAbove } = await setUp(390, 844)
    const { sideRoomRight } = await import('../app/layout')
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-02')!
    const ref = { kind: 'forklift' as const, id: forklift.id }
    useStore.getState().select(ref)
    useStore.getState().setSheet(true)
    for (const [w, h] of [
      [844, 390],
      [390, 844],
      [675, 312],
      [312, 675],
      [740, 360],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      const p = placeOf(ref)
      const [sx, sy] = onScreen(p.x, p.z, p.y)
      const at = `${w}x${h}`
      if (w > h) {
        // On its side: in the middle of the room left of the side sheet, its pill under the KPI strip (118 px).
        expect(sy - pillAbove(p.y + p.h), at).toBeGreaterThanOrEqual(118)
        expect(sy, at).toBeLessThanOrEqual(h - 12)
        expect(sx, at).toBeCloseTo(sideRoomRight(w) / 2, 6)
      } else {
        // Between the top bar (56 px) and the open sheet, its pill under the bar, and left of any controls beside it.
        expect(sy - pillAbove(p.y + p.h), at).toBeGreaterThanOrEqual(56)
        expect(sy, at).toBeLessThanOrEqual(h * 0.44)
        expect(sx, at).toBeLessThan(w / 2 + 1)
      }
    }
  })

  it('a turned phone or a resized window keeps the middle of a view the reader moved off the pick while it stays in view, and frames it again once it is centred', async () => {
    const { useStore, cam, world, middle, near, onScreen, placeOf, rotateBy, deskHold, panBy, frameScale } = await setUp(390, 844)
    const { sideRoomRight } = await import('../app/layout')
    /** A drag by (dx, dy) px, as the rig has the view where its goal is. */
    const drag = (dx: number, dy: number) => {
      Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, scale: frameScale(window.innerWidth, window.innerHeight) })
      panBy(dx, dy)
    }
    /** Where the pick stands across the window. */
    const across = () => {
      const p = placeOf(ref)
      return onScreen(p.x, p.z, p.y)[0]
    }
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-02')!
    const ref = { kind: 'forklift' as const, id: forklift.id }
    const turn = (w: number, h: number) => {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
    }
    /** Whether the pick stands in the middle of the room left of the side sheet, on a phone on its side. */
    const framedBeside = () => {
      const p = placeOf(ref)
      return Math.abs(onScreen(p.x, p.z, p.y)[0] - sideRoomRight(window.innerWidth) / 2) < 1e-6
    }
    useStore.getState().select(ref)
    useStore.getState().setSheet(true)
    // Turned about the pick, and the sheet closed and opened again: the view is still on the pick, which drives on.
    rotateBy(Math.PI / 4)
    useStore.getState().setSheet(false)
    useStore.getState().setSheet(true)
    forklift.x += 4
    turn(844, 390)
    expect(framedBeside()).toBe(true)
    // Framed there again as it is turned back, where it has got to by then.
    forklift.x += 2
    turn(390, 844)
    near(middle(), placeOf(ref))
    // Moved off it by the reader: what is in the middle of the room stays there, turned and turned back, the pick in
    // view all along (left of the side sheet on its side).
    drag(-40, 30)
    const moved = middle()
    turn(844, 390)
    near(middle(), moved)
    expect(framedBeside()).toBe(false)
    expect(across()).toBeGreaterThan(24)
    turn(675, 312)
    near(middle(), moved)
    expect(across()).toBeGreaterThan(24)
    turn(390, 844)
    near(middle(), moved)
    // Dragged to the edge of the window, still in sight upright: on its side, which shows more of the ground about the
    // middle, that would leave the pick out of the room, so it is framed again, as before.
    drag(30 - across(), 0)
    expect(across()).toBeCloseTo(30)
    turn(844, 390)
    expect(framedBeside()).toBe(true)
    turn(390, 844)
    // Centred on it again (Centre on this): framed again as it turns, where it has got to.
    drag(-40, 30)
    useStore.getState().focusSelection()
    forklift.z += 3
    turn(844, 390)
    expect(framedBeside()).toBe(true)
    // A desktop window alike: a pick moved off keeps the middle of the room beside the card while it stays in it ...
    turn(1440, 900)
    drag(-120, 40)
    const off = middle()
    turn(1280, 720)
    expect(cam.hold).toEqual(deskHold())
    near(middle(), off)
    // ... and is framed again where the window narrows past it.
    drag(-300, 0)
    const far = middle()
    turn(1440, 900)
    near(middle(), far)
    turn(760, 900)
    near(middle(), placeOf(ref))
  })

  it('a turned phone or a resized window leaves the view where the reader took it, right off the pick', async () => {
    const { useStore, cam, world, middle, near, placeOf, panBy, frameScale } = await setUp(390, 844)
    const { notePick } = await import('./useStore')
    /** Time enough for the view to have been looked at in the window it is in. */
    const wait = () => (notePick(), notePick())
    const drag = (dx: number, dy: number) => {
      Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, scale: frameScale(window.innerWidth, window.innerHeight) })
      panBy(dx, dy)
      wait()
    }
    const turn = (w: number, h: number) => {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      // The view is drawn, and looked at, in the new window before it is framed for it.
      notePick()
      useStore.getState().reframe()
      wait()
    }
    const [one, other] = world.forklifts.filter((f) => f.siteId === 'WH-02').map((f) => ({ kind: 'forklift' as const, id: f.id }))
    useStore.getState().select(one)
    useStore.getState().setSheet(true)
    wait()
    drag(-700, 0)
    const elsewhere = middle()
    for (const [w, h] of [[844, 390], [390, 844], [1440, 900], [1100, 800]] as const) {
      turn(w, h)
      near(middle(), elsewhere)
    }
    // Another picked, or this one gone back to, is framed as ever.
    useStore.getState().select(other)
    turn(1440, 900)
    near(middle(), placeOf(other))
    drag(-1500, 0)
    useStore.getState().focusSelection()
    turn(390, 844)
    near(middle(), placeOf(other))
  })

  it('a turned phone or a resized window frames a pick again after a twist or a zoom, which leave it where it is', async () => {
    const { useStore, cam, world, middle, near, placeOf, turnBy, zoomBy } = await setUp(390, 844)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-02')!
    const ref = { kind: 'forklift' as const, id: forklift.id }
    const turn = (w: number, h: number) => {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
    }
    useStore.getState().select(ref)
    useStore.getState().setSheet(true)
    // A twist above the open sheet, as two fingers make one: drawn 1 % apart as they go round.
    zoomBy(1.01)
    turnBy(0.3)
    forklift.x += 4
    turn(844, 390)
    near(middle(), placeOf(ref))
    // A desktop window: a notch of the wheel, then resized; the zoom it was given is kept.
    turn(1440, 900)
    zoomBy(Math.exp(100 * 0.0011))
    const zoom = cam.gzoom
    forklift.z += 3
    turn(1280, 720)
    near(middle(), placeOf(ref))
    expect(cam.gzoom).toBeCloseTo(zoom)
  })

  it('a turned phone frames a hall it has not moved in whole again for the room it has now, and keeps one it has', async () => {
    const { useStore, cam, world, holdAt, hallFrame } = await setUp(390, 844)
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const sideDoors = world.docks.some((d) => d.siteId === 'WH-02' && d.heading !== 0)
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    useStore.getState().enterSite('WH-02', true)
    for (const [w, h] of [
      [844, 390],
      [390, 844],
      [740, 360],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      const f = hallFrame(HALLS[SITES['WH-02'].style], { sideDoors })
      near(held(), [f.x, f.z, f.zoom])
    }
    // Zoomed in by the reader: kept, the middle of the room as it was.
    cam.gzoom *= 1.3
    const zoomed = cam.gzoom
    vi.stubGlobal('window', { innerWidth: 360, innerHeight: 740 })
    useStore.getState().reframe()
    expect(cam.gzoom).toBe(zoomed)
  })

  it('a turned phone frames a hall or a site\'s home nobody moved whole again for its new room, the sheet open or not', async () => {
    const { useStore, cam, world, holdAt, hallFrame } = await setUp(390, 844)
    const { restHold } = await import('../scene/camera')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    // A home view is framed for the room as the sheet collapsed leaves it: the point it holds there.
    const home = (id: 'WH-01') => {
      const f = siteFrame(SITES[id], world.docks.filter((d) => d.siteId === id), world.chargers.filter((c) => c.siteId === id))
      const [dx, dz] = holdAt(restHold(), f.zoom, f.az)
      return [f.x - dx, f.z - dz, f.zoom]
    }
    const hall = () => {
      const f = hallFrame(HALLS[SITES['WH-02'].style], { sideDoors: world.docks.some((d) => d.siteId === 'WH-02' && d.heading !== 0) })
      return [f.x, f.z, f.zoom]
    }
    // Upright, the sheet opened over the hall (which moves the view up above it), then turned on its side and back.
    useStore.getState().enterSite('WH-02', true)
    useStore.getState().setSheet(true)
    for (const [w, h] of [
      [844, 390],
      [390, 844],
      [740, 360],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      near(held(), hall())
    }
    // Back out in the yard, on a site's home, the same.
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    useStore.getState().goToSite('WH-01')
    useStore.getState().setSheet(true)
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [312, 675],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      near(held(), home('WH-01'))
    }
    // Moved by the reader: the point in the middle of the room kept, at the zoom it had.
    cam.gx += 4
    const [x, z, zoom] = held()
    vi.stubGlobal('window', { innerWidth: 675, innerHeight: 312 })
    useStore.getState().reframe()
    near(held(), [x, z, zoom])
  })

  it("a phone turned inside a hall steps back out onto the site's home framed for the room it has now, from its home or from the network", async () => {
    const { useStore, cam, world, holdAt } = await setUp(390, 844)
    const { restHold } = await import('../scene/camera')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    const home = (id: 'WH-01' | 'WH-02') => {
      const f = siteFrame(SITES[id], world.docks.filter((d) => d.siteId === id), world.chargers.filter((c) => c.siteId === id))
      const [dx, dz] = holdAt(restHold(), f.zoom, f.az)
      return [f.x - dx, f.z - dz, f.zoom]
    }
    const turnInside = async (id: 'WH-01' | 'WH-02') => {
      useStore.getState().enterSite(id, true)
      vi.stubGlobal('window', { innerWidth: 844, innerHeight: 390 })
      useStore.getState().reframe()
      useStore.getState().exitSite()
      await vi.advanceTimersByTimeAsync(300)
    }
    // From the site's home, upright: back out on its home for the phone on its side, not the upright numbers.
    useStore.getState().goToSite('WH-01')
    await turnInside('WH-01')
    near(held(), home('WH-01'))
    // From the network, the same.
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().reframe()
    useStore.getState().goOverview()
    await turnInside('WH-02')
    near(held(), home('WH-02'))
    // A yard the reader moved before stepping in comes back as it was left.
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().reframe()
    cam.gx += 3
    const left = [cam.gx, cam.gz, cam.gzoom]
    useStore.getState().enterSite('WH-02', true)
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    expect(cam.gzoom).toBe(left[2])
  })

  it("a resized desktop window frames a site's home nobody moved whole again for the room beside the card, as Reset view does", async () => {
    const { useStore, cam, world, siteFrame } = await setUp(1440, 900)
    const { SITES } = await import('../domains/warehouse/data/sites')
    useStore.getState().goToSite('WH-03')
    for (const [w, h] of [
      [1100, 800],
      [1920, 1080],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      const f = siteFrame(SITES['WH-03'], world.docks.filter((d) => d.siteId === 'WH-03'), world.chargers.filter((c) => c.siteId === 'WH-03'))
      expect([cam.gx, cam.gz, cam.gzoom].map((v) => +v.toFixed(9)), `${w}x${h}`).toEqual([f.x, f.z, f.zoom].map((v) => +v.toFixed(9)))
    }
  })

  it('a change of lens frames a home nobody moved again for it, on its side as the lens draws it, and leaves a moved one', async () => {
    const { useStore, cam, world, holdAt } = await setUp(844, 390)
    const { restHold } = await import('../scene/camera')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    const home = () => {
      const f = siteFrame(SITES['WH-01'], world.docks.filter((d) => d.siteId === 'WH-01'), world.chargers.filter((c) => c.siteId === 'WH-01'))
      const [dx, dz] = holdAt(restHold(), f.zoom, f.az)
      return [f.x - dx, f.z - dz, f.zoom]
    }
    useStore.getState().goToSite('WH-01')
    const through = held()
    useStore.getState().setProjection('isometric')
    expect(cam.perspective).toBe(false)
    near(held(), home())
    // Without the lens enlarging its front, the view comes closer.
    expect(cam.gzoom).toBeGreaterThan(through[2] + 0.1)
    useStore.getState().setProjection('perspective')
    near(held(), through)
    cam.gx += 3
    const moved = [cam.gx, cam.gz, cam.gzoom]
    useStore.getState().setProjection('isometric')
    expect([cam.gx, cam.gz, cam.gzoom]).toEqual(moved)
  })

  it('opens with the lens the reader chose last for framing, before the 3D view takes it', async () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'lindworm.isometric' ? '1' : null), setItem() {}, removeItem() {} })
    const { cam } = await setUp(844, 390)
    expect(cam.perspective).toBe(false)
  })

  it("frames a site's home nobody moved again under the KPI strip where its labels wrap, and keeps a moved one", async () => {
    const { useStore, cam, world, holdAt } = await setUp(390, 844)
    const { restHold } = await import('../scene/camera')
    const { siteFrame } = await import('../domains/warehouse/scene/framing')
    const { measureStrip } = await import('../app/layout')
    const { stripMeasured } = await import('./useStore')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const held = () => {
      const [dx, dz] = holdAt(cam.hold)
      return [cam.gx - dx, cam.gz - dz, cam.gzoom]
    }
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9))
    const home = () => {
      const f = siteFrame(SITES['WH-01'], world.docks.filter((d) => d.siteId === 'WH-01'), world.chargers.filter((c) => c.siteId === 'WH-01'))
      const [dx, dz] = holdAt(restHold(), f.zoom, f.az)
      return [f.x - dx, f.z - dz, f.zoom]
    }
    try {
      useStore.getState().goToSite('WH-01')
      const before = held()
      stripMeasured(170)
      near(held(), home())
      expect(held()).not.toEqual(before)
      cam.gx += 3
      const moved = cam.gzoom
      stripMeasured(150)
      expect(cam.gzoom).toBe(moved)
    } finally {
      measureStrip(118)
    }
  })

  it('a resized desktop window keeps what was in the middle of the room beside the card there', async () => {
    const { useStore, cam, deskHold, middle, near } = await setUp(1440, 900)
    useStore.getState().goToSite('WH-03')
    cam.gx += 7
    const before = middle()
    for (const [w, h] of [
      [760, 900],
      [1920, 1080],
      [1280, 600],
    ]) {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      expect(cam.hold).toEqual(deskHold())
      near(middle(), before)
    }
  })

  it('a resized window frames a pick inside a hall again where the hall has it, and the network whole again', async () => {
    const { useStore, cam, INDOOR, world, indoorSpots, holdAt, deskHold, overviewFrame, at, near } = await setUp(1440, 900)
    useStore.getState().enterSite('WH-01', true)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    indoorSpots.set(`forklift:${forklift.id}`, { x: 4, z: 2 })
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    // It drives on; nobody moves the view.
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    vi.stubGlobal('window', { innerWidth: 760, innerHeight: 900 })
    useStore.getState().reframe()
    const [dx, dz] = holdAt(deskHold())
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    indoorSpots.clear()

    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    useStore.getState().goOverview()
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 600 })
    useStore.getState().reframe()
    const f = overviewFrame(SITE_ORDER.map((id) => SITES[id]))
    near(at(), f)
    expect(cam.gzoom).toBeCloseTo(f.zoom)
  })

  it('a resized window keeps the middle of a hall view the reader moved off the pick, within the hall, while the pick stays in view', async () => {
    const { useStore, cam, INDOOR, world, indoorSpots, holdInHall, middle, near, panBy, frameScale } = await setUp(1440, 900)
    const resize = (w: number, h: number) => {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
      // As the rig holds the view over the hall.
      holdInHall()
    }
    const drag = (dx: number, dy: number) => {
      Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, scale: frameScale(window.innerWidth, window.innerHeight) })
      panBy(dx, dy)
      holdInHall()
    }
    useStore.getState().enterSite('WH-01', true)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    const key = `forklift:${forklift.id}`
    indoorSpots.set(key, { x: 4, z: 2 })
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    // Dragged off it a little; then it drives on a little.
    drag(-80, 40)
    const moved = middle()
    indoorSpots.set(key, { x: 5, z: 1 })
    for (const [w, h] of [
      [1280, 720],
      [1440, 900],
    ]) {
      resize(w, h)
      near(middle(), moved)
      expect(Math.hypot(middle().x - (INDOOR.x + 5), middle().z - (INDOOR.z + 1))).toBeGreaterThan(1)
    }
    // Dragged far to the side, then the window narrowed past the pick: framed again where the hall has it.
    drag(-420, 0)
    resize(760, 900)
    near(middle(), { x: INDOOR.x + 5, z: INDOOR.z + 1 })
    indoorSpots.clear()
  })

  it('a pick let go of by Stop following or F is framed again where it has got to; one a drag lets go of keeps the middle', async () => {
    const { useStore, cam, world, middle, near, placeOf } = await setUp(390, 844)
    const { trackFollow } = await import('./useStore')
    const { steer } = await import('../scene/interaction')
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-02')!
    const ref = { kind: 'forklift' as const, id: forklift.id }
    const turn = (w: number, h: number) => {
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().reframe()
    }
    useStore.getState().select(ref)
    useStore.getState().setSheet(true)
    useStore.getState().toggleFollow()
    // Followed as it drives, then let go of; it drives on.
    forklift.x += 3
    trackFollow()
    useStore.getState().toggleFollow()
    expect(cam.follow).toBeNull()
    forklift.x += 4
    turn(844, 390)
    near(middle(), placeOf(ref))
    turn(390, 844)
    near(middle(), placeOf(ref))
    // Followed again and let go of by a drag, which ends the follow and pans: what the drag left in the middle stays.
    useStore.getState().toggleFollow()
    forklift.z += 2
    trackFollow()
    Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, dragging: false })
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 390, innerHeight: 844 }))
    const canvas = new EventTarget() as HTMLElement
    const pointer = (type: string, x: number, y: number) =>
      Object.assign(new Event(type), { pointerType: 'mouse', pointerId: 1, button: 0, shiftKey: false, clientX: x, clientY: y })
    const stop = steer(canvas)
    canvas.dispatchEvent(pointer('pointerdown', 200, 300))
    window.dispatchEvent(pointer('pointermove', 240, 270))
    window.dispatchEvent(pointer('pointerup', 240, 270))
    stop()
    expect(cam.follow).toBeNull()
    expect(useStore.getState().follow).toBe(false)
    const moved = middle()
    forklift.x += 4
    turn(844, 390)
    near(middle(), moved)
  })

  it('follows a truck or forklift inside a hall as in the yard, until it is let go or the hall is left', async () => {
    const { useStore, cam, world } = await setUp(1440, 900)
    useStore.getState().enterSite('WH-01', true)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    const ref = { kind: 'forklift' as const, id: forklift.id }
    useStore.getState().select(ref)
    useStore.getState().toggleFollow()
    expect(useStore.getState().follow).toBe(true)
    expect(cam.follow).toEqual(ref)
    useStore.getState().toggleFollow()
    expect(cam.follow).toBeNull()
    useStore.getState().toggleFollow()
    // Another pick in the hall is not followed until asked.
    useStore.getState().select({ kind: 'dock', id: world.docks.find((d) => d.siteId === 'WH-01')!.id })
    expect(cam.follow).toBeNull()
    expect(useStore.getState().follow).toBe(false)
    useStore.getState().select(ref)
    useStore.getState().toggleFollow()
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    expect(cam.follow).toBeNull()
    expect(useStore.getState().follow).toBe(false)
  })

  it('lets go of a truck followed inside a hall once the hall stops showing it, gone out of its door', async () => {
    const { useStore, cam, world, indoorSpots, INDOOR, holdAt, deskHold, at, near } = await setUp(1440, 900)
    const { trackFollow } = await import('./useStore')
    useStore.getState().enterSite('WH-01', true)
    const truck = world.trucks.find((t) => t.siteId === 'WH-01')!
    const key = `truck:${truck.id}`
    indoorSpots.set(key, { x: 6, z: 9 })
    useStore.getState().select({ kind: 'truck', id: truck.id })
    useStore.getState().toggleFollow()
    const [dx, dz] = holdAt(deskHold())
    // Followed where the hall has it, clear of the panels, as it moves.
    trackFollow()
    near(at(), { x: INDOOR.x + 6 + dx, z: INDOOR.z + 9 + dz })
    indoorSpots.set(key, { x: 6, z: 12 })
    trackFollow()
    near(at(), { x: INDOOR.x + 6 + dx, z: INDOOR.z + 12 + dz })
    // Out of its door: the view stays where it was, no longer saying it follows.
    indoorSpots.delete(key)
    trackFollow()
    expect(useStore.getState()).toMatchObject({ follow: false, selection: { kind: 'truck', id: truck.id } })
    expect(cam.follow).toBeNull()
    near(at(), { x: INDOOR.x + 6 + dx, z: INDOOR.z + 12 + dz })
    // One the hall has not placed yet is waited for, not let go.
    useStore.getState().toggleFollow()
    trackFollow()
    expect(useStore.getState().follow).toBe(true)
    // Let go and followed again while the hall has it out of sight: waited for too, whatever it was before.
    indoorSpots.set(key, { x: 6, z: 12 })
    trackFollow()
    useStore.getState().toggleFollow()
    indoorSpots.delete(key)
    useStore.getState().toggleFollow()
    trackFollow()
    expect(useStore.getState().follow).toBe(true)
    indoorSpots.clear()
  })

  it('stepping from one hall straight into another, the way out is the second site', async () => {
    const { useStore, siteFrame, world, at, near } = await setUp(1440, 900)
    const { SITES } = await import('../domains/warehouse/data/sites')
    // As the host page's API or a tool can: from WH-01's yard into its hall, then into WH-04's.
    useStore.getState().enterSite('WH-01', true)
    useStore.getState().enterSite('WH-04', true)
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    const home = siteFrame(
      SITES['WH-04'],
      world.docks.filter((d) => d.siteId === 'WH-04'),
    )
    expect(useStore.getState()).toMatchObject({ inside: null, activeSite: 'WH-04' })
    near(at(), home)
  })

  it('leaves the view as it is while the window has no size, and frames it again once it has', async () => {
    const { useStore, cam, world, overviewFrame, at, near } = await setUp(420, 800)
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    // A phone-sized embed, a pick shown above the open sheet; then its frame collapsed to nothing.
    useStore.getState().select({ kind: 'forklift', id: world.forklifts[0].id })
    useStore.getState().setSheet(true)
    const goal = () => ({ x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, hold: cam.hold })
    const before = goal()
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    useStore.getState().reframe()
    useStore.getState().settleSheet()
    useStore.getState().setSheet(false)
    useStore.getState().setSheet(true)
    expect(goal()).toEqual(before)
    // The network view too.
    vi.stubGlobal('window', { innerWidth: 420, innerHeight: 800 })
    useStore.getState().goOverview()
    const network = goal()
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    useStore.getState().reframe()
    expect(goal()).toEqual(network)
    // Shown again at another size: framed for it.
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().reframe()
    const f = overviewFrame(
      SITE_ORDER.map((id) => SITES[id]),
      true,
    )
    near(at(), f)
    expect(cam.gzoom).toBeCloseTo(f.zoom)
  })

  it('an embed opened with no size shows what its link asks for once it has one: a site, its hall and the way out', async () => {
    const { useStore, cam, siteFrame, hallFrame, holdAt, deskHold, world, at, near } = await setUp(0, 0)
    const { SITES } = await import('../domains/warehouse/data/sites')
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { viewWaits } = await import('./useStore')
    const home = (id: 'WH-02' | 'WH-03') =>
      siteFrame(
        SITES[id],
        world.docks.filter((d) => d.siteId === id),
      )
    // Hidden (display:none, or a 0 x 0 frame): a link to WH-03, or a host's goToSite, then into its hall and out.
    useStore.getState().goToSite('WH-03')
    useStore.getState().enterSite('WH-03', true)
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    expect([cam.gx, cam.gz, cam.gzoom, cam.x, cam.z, cam.zoom].every(Number.isFinite)).toBe(true)
    expect(viewWaits()).toBe(true)
    // Shown: WH-03's home view, at once, nothing glided to from the view it waited with.
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    expect(viewWaits()).toBe(false)
    expect(useStore.getState()).toMatchObject({ activeSite: 'WH-03', inside: null })
    near(at(), home('WH-03'))
    expect(cam.gzoom).toBeCloseTo(home('WH-03').zoom)
    near({ x: cam.x, z: cam.z }, at())

    // Hidden again, a link into WH-02's hall: shown, the hall framed for the desktop; Back to the yard, WH-02's home.
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    useStore.getState().enterSite('WH-02', true)
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    const f = hallFrame(HALLS[SITES['WH-02'].style])
    const [dx, dz] = holdAt(deskHold())
    near(at(), { x: f.x + dx, z: f.z + dz })
    expect(cam.gzoom).toBeCloseTo(f.zoom)
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    near(at(), home('WH-02'))

    // Hidden, WH-03 asked for and its hall stepped into; shown, then out: WH-03's yard, not the one in view before.
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    useStore.getState().goToSite('WH-03')
    useStore.getState().enterSite('WH-03', true)
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    near(at(), home('WH-03'))
  })

  it('keeps the view the reader set through a hide and a show', async () => {
    const { useStore, cam, at, near } = await setUp(1280, 720)
    const { viewWaits } = await import('./useStore')
    useStore.getState().goToSite('WH-01')
    // Panned and zoomed in by the reader.
    cam.gx += 25
    cam.gz += 10
    cam.gzoom = 40
    const before = { ...at(), zoom: cam.gzoom, hold: cam.hold }
    // Collapsed: the resize, the layout flip and the strip's measure all reach the view.
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    useStore.getState().reframe()
    useStore.getState().settleSheet()
    expect(viewWaits()).toBe(false)
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    expect(cam.gzoom).toBe(before.zoom)
    expect(cam.hold).toEqual(before.hold)
    near(at(), before)
  })

  it('a pick asked for while hidden is shown as a pick is: moved in from far out, a moving truck followed', async () => {
    const { useStore, cam, world, holdAt, deskHold, at, near, placeOf } = await setUp(1280, 720)
    useStore.getState().goOverview()
    const far = cam.gzoom
    expect(far).toBeLessThan(13)
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    const dock = world.docks.find((d) => d.siteId === 'WH-02')!
    useStore.getState().select({ kind: 'dock', id: dock.id })
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    // As a pick made in view is: at 19, not as far out as the network was.
    expect(cam.gzoom).toBe(19)
    const p = placeOf({ kind: 'dock', id: dock.id })
    const [dx, dz] = holdAt(deskHold())
    near(at(), { x: p.x + dx, z: p.z + dz })
    near({ x: cam.x, z: cam.z }, at())
    // A truck on the move, picked while hidden: followed, and the view goes straight to it.
    const { isMoving } = await import('../domains/warehouse/sim/view')
    const truck = world.trucks.find((t) => isMoving({ kind: 'truck', id: t.id }))
    expect(truck).toBeTruthy()
    if (truck) {
      useStore.getState().goOverview()
      vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
      useStore.getState().select({ kind: 'truck', id: truck.id })
      expect(cam.follow).toEqual({ kind: 'truck', id: truck.id })
      vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
      useStore.getState().reframe()
      expect(cam.gzoom).toBe(19)
      const t = placeOf({ kind: 'truck', id: truck.id })
      near(at(), { x: t.x + dx, z: t.z + dz })
      near({ x: cam.x, z: cam.z }, at())
    }
  })

  it('takes a window squeezed to a line or a dot for one with no room', async () => {
    const { useStore, cam, siteFrame, at, near } = await setUp(1280, 720)
    const { SITES } = await import('../domains/warehouse/data/sites')
    for (const [w, h] of [
      [1, 1],
      [2, 2],
      [300, 1],
      [40, 800],
    ]) {
      useStore.getState().goToSite('WH-01')
      const before = at()
      vi.stubGlobal('window', { innerWidth: w, innerHeight: h })
      useStore.getState().goToSite('WH-03')
      near(at(), before)
      vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
      useStore.getState().reframe()
      near(at(), siteFrame(SITES['WH-03'], []))
      expect(cam.gzoom).toBeCloseTo(SITES['WH-03'].zoom)
    }
  })

  it('keeps the network clear of the desktop map, framing it again as the map opens or closes', async () => {
    const { useStore, cam, overviewFrame, at, near } = await setUp(1000, 900)
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const sites = SITE_ORDER.map((id) => SITES[id])
    useStore.setState({ mapOpen: false })
    useStore.getState().goOverview()
    near(at(), overviewFrame(sites, false, null, false))
    useStore.getState().toggleMap()
    const open = overviewFrame(sites, false, null, true)
    const closed = overviewFrame(sites, false, null, false)
    expect(Math.hypot(open.x - closed.x, open.z - closed.z)).toBeGreaterThan(1)
    near(at(), open)
    expect(cam.gzoom).toBeCloseTo(open.zoom)
    useStore.getState().toggleMap()
    near(at(), overviewFrame(sites, false, null, false))
  })

  it('home inside a hall is the hall as it was stepped into, keeping the pick', async () => {
    const { useStore, cam, world, HOME_AZIMUTH, hallFrame, holdAt, deskHold, at, near } = await setUp(1440, 900)
    const { HALLS } = await import('../domains/warehouse/scene/interior/plan')
    const { SITES } = await import('../domains/warehouse/data/sites')
    useStore.getState().enterSite('WH-02', true)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-02')!
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    useStore.getState().toggleFollow()
    cam.gx += 9
    cam.gzoom *= 1.7
    cam.gaz += 1.2
    useStore.getState().goHome()
    expect(useStore.getState()).toMatchObject({ inside: 'WH-02', selection: { kind: 'forklift', id: forklift.id }, follow: false })
    expect(cam.follow).toBeNull()
    const f = hallFrame(HALLS[SITES['WH-02'].style])
    expect(cam.gzoom).toBeCloseTo(f.zoom)
    expect(Math.cos(cam.gaz - HOME_AZIMUTH)).toBeCloseTo(1)
    const [dx, dz] = holdAt(deskHold())
    near(at(), { x: f.x + dx, z: f.z + dz })
  })

  it('a link into a hall enters it at once, and its way out is that site, wherever the yard was', async () => {
    const { useStore, cam, siteFrame, at, near } = await setUp(1440, 900)
    const { SITES } = await import('../domains/warehouse/data/sites')
    const { world } = await import('../domains/warehouse/sim/world')
    useStore.getState().enterSite('WH-02', true)
    // No curtain and no wait: the first frame is the hall's.
    expect(useStore.getState()).toMatchObject({ inside: 'WH-02', veil: false })
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    const home = siteFrame(
      SITES['WH-02'],
      world.docks.filter((d) => d.siteId === 'WH-02'),
    )
    near(at(), home)
    expect(cam.gzoom).toBeCloseTo(home.zoom)
    // Stepped into from its own yard, the way out is that yard as it was.
    cam.gx += 6
    const yard = at()
    useStore.getState().enterSite('WH-02')
    await vi.advanceTimersByTimeAsync(300)
    useStore.getState().exitSite()
    await vi.advanceTimersByTimeAsync(300)
    near(at(), yard)
  })

  it('lets the view be held over the apron before side doors too, so a truck there is framed as anywhere', async () => {
    const { useStore, cam, INDOOR, holdAt, deskHold, holdInHall, at, near } = await setUp(760, 900)
    const { HALLS, APRON } = await import('../domains/warehouse/scene/interior/plan')
    const { SITES } = await import('../domains/warehouse/data/sites')
    const spec = HALLS[SITES['WH-04'].style]
    useStore.getState().enterSite('WH-04', true)
    expect(cam.bounds!.x1).toBeCloseTo(INDOOR.x + spec.width / 2 + APRON)
    // A truck at a side door at the start of its reversing, 20.7 m out.
    const truck = { x: INDOOR.x + spec.width / 2 + 20.7, z: INDOOR.z - 4 }
    const [dx, dz] = holdAt(deskHold())
    cam.gx = truck.x + dx
    cam.gz = truck.z + dz
    holdInHall()
    near(at(), { x: truck.x + dx, z: truck.z + dz })
    // A hall without side doors keeps its side wall.
    useStore.getState().enterSite('WH-01', true)
    expect(cam.bounds!.x1).toBeCloseTo(INDOOR.x + HALLS[SITES['WH-01'].style].width / 2)
  })

  it('a pallet or container out in the yard of the hall that is open is flown to out there', async () => {
    const { useStore, world, holdAt, deskHold, at, near, placeOf } = await setUp(1440, 900)
    const pallet = world.pallets.find((p) => p.siteId === 'WH-01')!
    useStore.getState().enterSite('WH-01', true)
    useStore.getState().select({ kind: 'pallet', id: pallet.id })
    expect(useStore.getState()).toMatchObject({ inside: null, selection: { kind: 'pallet', id: pallet.id } })
    const p = placeOf({ kind: 'pallet', id: pallet.id })
    const [dx, dz] = holdAt(deskHold())
    near(at(), { x: p.x + dx, z: p.z + dz })
  })

  it('on a desktop without the right-hand card, centres what is picked', async () => {
    const { useStore, world, deskHold, at, near, placeOf } = await setUp(1440, 900)
    // The modules as set up afresh, so the same settings as the store reads.
    const { config } = await import('../app/config')
    config.features.detail = false
    try {
      expect(deskHold()).toEqual({ side: 0, up: 0 })
      const forklift = world.forklifts.find((f) => f.siteId === 'WH-03')!
      useStore.getState().select({ kind: 'forklift', id: forklift.id })
      near(at(), placeOf({ kind: 'forklift', id: forklift.id }))
    } finally {
      config.features.detail = true
    }
  })

  it("on a desktop without the right-hand card, centres a site's hand-set home view where the card's room had it", async () => {
    const { useStore, siteFrame, holdAt, deskHold, world, at, near } = await setUp(1440, 900)
    const { SITES } = await import('../domains/warehouse/data/sites')
    const { config } = await import('../app/config')
    const docks = world.docks.filter((d) => d.siteId === 'WH-03')
    // As set by hand beside the card: what stands in the middle of the room left of it.
    const set = siteFrame(SITES['WH-03'], docks)
    const [dx, dz] = holdAt(deskHold(), set.zoom, set.az)
    config.features.detail = false
    try {
      useStore.getState().goToSite('WH-03')
      near(at(), { x: set.x - dx, z: set.z - dz })
      expect(siteFrame(SITES['WH-03'], docks)).toMatchObject({ zoom: set.zoom, az: set.az })
    } finally {
      config.features.detail = true
    }
    useStore.getState().goToSite('WH-03')
    near(at(), set)
  })

  it("a truck of the hall's site on the road or at the gate, picked inside, steps out and is flown to and followed", async () => {
    const { useStore, cam, world, holdAt, deskHold, at, near, placeOf } = await setUp(1440, 900)
    const working = world.trucks.find((t) => t.siteId === 'WH-01' && t.phase === 'working')!
    const coming = world.trucks.find((t) => t.siteId === 'WH-01' && t.phase === 'enroute')!
    useStore.getState().enterSite('WH-01', true)
    // At its door: picked in the hall.
    useStore.getState().select({ kind: 'truck', id: working.id })
    expect(useStore.getState()).toMatchObject({ inside: 'WH-01', selection: { kind: 'truck', id: working.id } })
    // On its way: out in the yard, where it is, followed as it drives.
    const ref = { kind: 'truck' as const, id: coming.id }
    useStore.getState().select(ref)
    expect(useStore.getState()).toMatchObject({ inside: null, selection: ref, follow: true })
    expect(cam.follow).toEqual(ref)
    const p = placeOf(ref)
    const [dx, dz] = holdAt(deskHold())
    near(at(), { x: p.x + dx, z: p.z + dz })
    // Reversing onto its door (the last leg in): the hall shows it, so it is picked there.
    const dock = world.docks.find((d) => d.id === coming.dockId)!
    const was = { phase: coming.phase, leg: coming.leg, truckId: dock.truckId }
    try {
      Object.assign(coming, { phase: 'docking', leg: 2 })
      dock.truckId = coming.id
      useStore.getState().select(null)
      useStore.getState().enterSite('WH-01', true)
      useStore.getState().select(ref)
      expect(useStore.getState()).toMatchObject({ inside: 'WH-01', selection: ref })
    } finally {
      Object.assign(coming, { phase: was.phase, leg: was.leg })
      dock.truckId = was.truckId
    }
  })

  it('leaves a network view the reader has moved as it is when the language changes', async () => {
    const { useStore, cam, at, near } = await setUp(1280, 600)
    useStore.getState().goOverview()
    cam.gx += 20
    const moved = at()
    useStore.getState().setLang('zh')
    near(at(), moved)
    // The language it has already: nothing moves either; nor out of the network view.
    useStore.getState().setLang('zh')
    near(at(), moved)
    useStore.getState().goToSite('WH-02')
    const home = at()
    useStore.getState().setLang('en')
    near(at(), home)
  })

  it('a resized window frames a turned network view again at the heading it has; asked for again, at the home heading', async () => {
    const { useStore, cam, overviewFrame, rotateBy, HOME_AZIMUTH, at, near } = await setUp(1440, 900)
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const sites = SITE_ORDER.map((id) => SITES[id])
    useStore.getState().goOverview()
    // As the tour turns it while it shows the network.
    rotateBy(0.3)
    const az = cam.gaz
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    expect(cam.gaz).toBeCloseTo(az)
    const f = overviewFrame(sites, false, null, false, az)
    near(at(), f)
    expect(cam.gzoom).toBeCloseTo(f.zoom)
    useStore.getState().goOverview()
    expect(cam.gaz).toBeCloseTo(HOME_AZIMUTH)
  })

  it('a language switched while hidden leaves the network to the show, at the heading it has', async () => {
    const { useStore, cam, overviewFrame, rotateBy, at, near } = await setUp(1280, 720)
    const { viewWaits } = await import('./useStore')
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const sites = SITE_ORDER.map((id) => SITES[id])
    useStore.getState().goOverview()
    rotateBy(0.3)
    const az = cam.gaz
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    useStore.getState().setLang('zh')
    expect(viewWaits()).toBe(false)
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    useStore.getState().reframe()
    expect(cam.gaz).toBeCloseTo(az)
    near(at(), overviewFrame(sites, false, null, false, az))
    useStore.getState().setLang('en')
  })

  it("on a phone, frames the network again for where the KPI strip's foot is measured", async () => {
    const { useStore, cam, overviewFrame, at, near } = await setUp(312, 675)
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const { measureStrip } = await import('../app/layout')
    const { stripMeasured } = await import('./useStore')
    const sites = SITE_ORDER.map((id) => SITES[id])
    useStore.getState().goOverview()
    useStore.getState().setSheet(true)
    const before = at()
    try {
      // Its labels wrapped onto a second line: the strip ends 13 px lower (App measures it).
      stripMeasured(131)
      const f = overviewFrame(sites, true, null, false)
      near(at(), f)
      expect(Math.hypot(f.x - before.x, f.z - before.z)).toBeGreaterThan(0.5)
      // Zoomed in by the reader since: left as it is when the strip's foot moves again.
      cam.gzoom *= 1.3
      const zoomed = at()
      stripMeasured(118)
      near(at(), zoomed)
      // Out of the network view: nothing to fit.
      useStore.getState().goToSite('WH-01')
      const home = at()
      measureStrip(118)
      useStore.getState().refitNetwork()
      near(at(), home)
    } finally {
      measureStrip(118)
    }
  })
})

describe('the network measured with the fonts it is drawn in', () => {
  afterEach(() => {
    vi.doUnmock('../scene/plates')
    vi.unstubAllGlobals()
  })

  it('is framed again once the fonts are in, if they were still coming when it was measured and nobody has moved it since', async () => {
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 600 })
    let arrive = () => {}
    const fonts = { status: 'loading', ready: new Promise<void>((resolve) => (arrive = resolve)) }
    vi.stubGlobal('document', { fonts, documentElement: {} })
    // The site cards as a fallback font draws them, then as the page's own font does.
    const own = [160.9, 140.4, 175.7, 192.1, 195.1].map((w) => ({ w, h: 55.3 }))
    const wider = own.map((p) => ({ ...p, w: p.w * 1.5 }))
    let sizes = own
    vi.resetModules()
    vi.doMock('../scene/plates', async (original) => ({ ...(await original<typeof import('../scene/plates')>()), plateSizes: () => sizes }))
    await import('../testing/warehouse')
    const { useStore, viewWaits } = await import('./useStore')
    const { cam, overviewFrame, deskHold } = await import('../scene/camera')
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const sites = SITE_ORDER.map((id) => SITES[id])
    cam.hold = deskHold()
    const near = (f: { x: number; z: number; zoom: number }) => {
      expect(cam.gx).toBeCloseTo(f.x)
      expect(cam.gz).toBeCloseTo(f.z)
      expect(cam.gzoom).toBeCloseTo(f.zoom)
    }
    useStore.getState().goOverview()
    near(overviewFrame(sites, false, own))
    sizes = wider
    fonts.status = 'loaded'
    arrive()
    await Promise.resolve()
    await Promise.resolve()
    const framed = overviewFrame(sites, false, wider)
    expect(Math.hypot(framed.x - overviewFrame(sites, false, own).x, framed.zoom - overviewFrame(sites, false, own).zoom)).toBeGreaterThan(0.1)
    near(framed)

    // Moved by the reader before they came: left as it is.
    sizes = own
    fonts.status = 'loading'
    fonts.ready = new Promise<void>((resolve) => (arrive = resolve))
    useStore.getState().goToSite('WH-01')
    useStore.getState().goOverview()
    cam.gx += 5
    const moved = { x: cam.gx, z: cam.gz, zoom: cam.gzoom }
    sizes = wider
    fonts.status = 'loaded'
    arrive()
    await Promise.resolve()
    await Promise.resolve()
    near(moved)

    // Hidden when they come: left to the show, which frames it as it is drawn then.
    sizes = own
    fonts.status = 'loading'
    fonts.ready = new Promise<void>((resolve) => (arrive = resolve))
    useStore.getState().goToSite('WH-01')
    useStore.getState().goOverview()
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })
    sizes = wider
    fonts.status = 'loaded'
    arrive()
    await Promise.resolve()
    await Promise.resolve()
    expect(viewWaits()).toBe(false)
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 600 })
    useStore.getState().reframe()
    near(framed)
  })

  // The cards as one language's words draw them, and as another's, longer.
  const own = [160.9, 140.4, 175.7, 192.1, 195.1].map((w) => ({ w, h: 55.3 }))
  const wider = own.map((p) => ({ ...p, w: p.w * 1.5 }))
  const desk = async (plateSizes: () => typeof own) => {
    vi.resetModules()
    vi.doMock('../scene/plates', async (original) => ({ ...(await original<typeof import('../scene/plates')>()), plateSizes }))
    await import('../testing/warehouse')
    const { useStore } = await import('./useStore')
    const { cam, overviewFrame, deskHold } = await import('../scene/camera')
    const { SITES, SITE_ORDER } = await import('../domains/warehouse/data/sites')
    const sites = SITE_ORDER.map((id) => SITES[id])
    cam.hold = deskHold()
    const near = (f: { x: number; z: number; zoom: number }) => {
      expect(cam.gx).toBeCloseTo(f.x)
      expect(cam.gz).toBeCloseTo(f.z)
      expect(cam.gzoom).toBeCloseTo(f.zoom)
    }
    return { useStore, cam, near, frame: (sizes: typeof own) => overviewFrame(sites, false, sizes) }
  }

  it('is framed again once the fonts are in when measuring it is what started them coming', async () => {
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 600 })
    let arrive = () => {}
    const fonts = { status: 'loaded', ready: Promise.resolve() }
    vi.stubGlobal('document', { fonts, documentElement: {} })
    let sizes = own
    // Laying out the copies in a language's letters starts that subset of the font coming.
    const { useStore, near, frame } = await desk(() => {
      fonts.status = 'loading'
      fonts.ready = new Promise<void>((resolve) => (arrive = resolve))
      return sizes
    })
    useStore.getState().goOverview()
    near(frame(own))
    sizes = wider
    fonts.status = 'loaded'
    arrive()
    await Promise.resolve()
    await Promise.resolve()
    expect(Math.hypot(frame(wider).x - frame(own).x, frame(wider).zoom - frame(own).zoom)).toBeGreaterThan(0.1)
    near(frame(wider))
  })

  it('is framed again in the words of a new language only while nobody has moved it', async () => {
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 600 })
    vi.stubGlobal('document', { fonts: { status: 'loaded', ready: Promise.resolve() }, documentElement: {} })
    // The language as the store's own copy of the module has it, loaded with it.
    let lang = () => 'en'
    const { useStore, cam, near, frame } = await desk(() => (lang() === 'zh' ? wider : own))
    lang = (await import('../i18n')).getLang
    useStore.getState().setLang('en')
    useStore.getState().goOverview()
    near(frame(own))
    useStore.getState().setLang('zh')
    near(frame(wider))
    // Panned by the reader: the words change, the view stays.
    cam.gx += 5
    const moved = { x: cam.gx, z: cam.gz, zoom: cam.gzoom }
    useStore.getState().setLang('en')
    near(moved)
    // Asked for again, it is framed for the words it has.
    useStore.getState().goOverview()
    near(frame(own))
  })
})
