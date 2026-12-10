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
    const { useStore } = await import('./useStore')
    const { INDOOR, cam, panelShift, liftAt, sheetLift } = await import('../scene/camera')
    const { world } = await import('../sim/world')
    const { indoorSpots } = await import('../scene/interior/spots')
    const at = () => ({ x: cam.gx, z: cam.gz })
    const near = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      expect(a.x).toBeCloseTo(b.x)
      expect(a.z).toBeCloseTo(b.z)
    }
    return { useStore, INDOOR, cam, panelShift, liftAt, sheetLift, world, indoorSpots, at, near }
  }

  it('on a phone, moves what is in view up above the opened sheet, from wherever it is, and back down', async () => {
    const { useStore, cam, panelShift, at, near } = await setUp(390, 844)
    // The reader has panned somewhere.
    cam.gx += 12
    cam.gz -= 5
    const before = at()
    const [dx, dz] = panelShift(undefined, true)
    useStore.getState().setSheet(true)
    near(at(), { x: before.x + dx, z: before.z + dz })
    useStore.getState().setSheet(true)
    near(at(), { x: before.x + dx, z: before.z + dz })
    useStore.getState().setSheet(false)
    near(at(), before)
  })

  it('collapsing after a pinch or a turn moves the view by the lift it needs then, not the one it had', async () => {
    const { useStore, cam, liftAt, sheetLift, at, near } = await setUp(390, 844)
    useStore.getState().setSheet(true)
    // Zoomed in about the middle: the goal stays, and less ground now fills the lift.
    cam.gzoom *= 2.5
    let before = at()
    let [dx, dz] = liftAt(sheetLift())
    useStore.getState().setSheet(false)
    near(at(), { x: before.x - dx, z: before.z - dz })
    // Turned a quarter while open: the view comes down the screen as it now stands.
    useStore.getState().setSheet(true)
    cam.gaz += Math.PI / 2
    before = at()
    ;[dx, dz] = liftAt(sheetLift())
    useStore.getState().setSheet(false)
    near(at(), { x: before.x - dx, z: before.z - dz })
  })

  it('a window widened to the desktop layout drops the lift; narrowed again with the sheet open, it is lifted again', async () => {
    const { useStore, liftAt, sheetLift, at, near } = await setUp(390, 844)
    const before = at()
    useStore.getState().setSheet(true)
    const [dx, dz] = liftAt(sheetLift())
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 })
    useStore.getState().settleSheet()
    near(at(), before)
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().settleSheet()
    near(at(), { x: before.x + dx, z: before.z + dz })
  })

  it('a pick framed again for the desktop layout holds no lift; back on the phone it is lifted once', async () => {
    const { useStore, world, liftAt, sheetLift, at, near } = await setUp(390, 844)
    useStore.getState().setSheet(true)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 })
    useStore.getState().focusSelection()
    const desk = at()
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    useStore.getState().settleSheet()
    const [dx, dz] = liftAt(sheetLift())
    near(at(), { x: desk.x + dx, z: desk.z + dz })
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

  it('frames the network above the sheet that is open, and drops it when the sheet collapses', async () => {
    const { useStore, cam, liftAt, sheetLift, at, near } = await setUp(390, 844)
    const { overviewFrame } = await import('../scene/camera')
    const { SITES, SITE_ORDER } = await import('../data/sites')
    useStore.getState().setSheet(true)
    useStore.getState().goOverview()
    const frame = overviewFrame(SITE_ORDER.map((id) => SITES[id]))
    expect(cam.gzoom).toBeCloseTo(frame.zoom)
    const [dx, dz] = liftAt(sheetLift())
    near(at(), { x: frame.x + dx, z: frame.z + dz })
    useStore.getState().setSheet(false)
    near(at(), frame)
  })

  it('keeps the site of a pick in the top bar while it is shown above the sheet', async () => {
    const { useStore, cam, world } = await setUp(390, 844)
    const { siteInView } = await import('../scene/camera')
    const { heldLift } = await import('./useStore')
    const { SITE_ORDER } = await import('../data/sites')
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
        expect(siteInView(heldLift()), `${ref.kind} ${ref.id}`).toBe(site)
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
    const { useStore, cam, panelShift, at, near } = await setUp(390, 844)
    useStore.getState().setSheet(true)
    useStore.getState().goToSite('WH-02')
    const { siteFrame } = await import('../scene/camera')
    const { SITES } = await import('../data/sites')
    const { world } = await import('../sim/world')
    const home = siteFrame(
      SITES['WH-02'],
      world.docks.filter((d) => d.siteId === 'WH-02'),
      world.chargers.filter((c) => c.siteId === 'WH-02'),
    )
    expect(cam.gzoom).toBeCloseTo(home.zoom)
    const [dx, dz] = panelShift(undefined, true)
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
    const { useStore, INDOOR, world, indoorSpots, panelShift, at, near } = await setUp(390, 844)
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    const [dx, dz] = panelShift(undefined, true)
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    // The sheet that opens on it does not lift it again; cleared and collapsed, the view goes down.
    useStore.getState().setSheet(true)
    near(at(), { x: INDOOR.x + 10 + dx, z: INDOOR.z - 4 + dz })
    useStore.getState().select(null)
    useStore.getState().setSheet(false)
    near(at(), { x: INDOOR.x + 10, z: INDOOR.z - 4 })
  })

  it('inside a hall on a desktop, a pick and centring go to the pick where the hall says it stands, else to the hall', async () => {
    const { useStore, INDOOR, cam, world, indoorSpots, panelShift, at, near } = await setUp(1440, 900)
    const { framePlaced } = await import('./useStore')
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const [forklift, other] = world.forklifts.filter((f) => f.siteId === 'WH-01')
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    // Picked, it is brought into view clear of the panel, as in the yard.
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    const [dx, dz] = panelShift(undefined, true)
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
    const { useStore, INDOOR, cam, world, indoorSpots, liftAt, sheetLift, at, near } = await setUp(390, 844)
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
    const [dx, dz] = liftAt(sheetLift())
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

  it('a hall framed again for the desktop layout holds no lift, so its bounds are not shifted', async () => {
    const { useStore, world, indoorSpots } = await setUp(390, 844)
    const { heldLift } = await import('./useStore')
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    const forklift = world.forklifts.find((f) => f.siteId === 'WH-01')!
    indoorSpots.set(`forklift:${forklift.id}`, { x: 10, z: -4 })
    useStore.getState().select({ kind: 'forklift', id: forklift.id })
    expect(heldLift()).toBeGreaterThan(0)
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 })
    useStore.getState().focusSelection()
    expect(heldLift()).toBe(0)
  })
})

describe('notices', () => {
  afterEach(() => vi.useRealTimers())

  it('a passing one goes by itself; one that must not be missed stays until dismissed, however many follow', async () => {
    vi.useFakeTimers()
    vi.resetModules()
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
