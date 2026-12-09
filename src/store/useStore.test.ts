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
    const { INDOOR, cam, panelShift } = await import('../scene/camera')
    const { world } = await import('../sim/world')
    const { indoorSpots } = await import('../scene/interior/spots')
    const at = () => ({ x: cam.gx, z: cam.gz })
    const near = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      expect(a.x).toBeCloseTo(b.x)
      expect(a.z).toBeCloseTo(b.z)
    }
    return { useStore, INDOOR, cam, panelShift, world, indoorSpots, at, near }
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
    const home = siteFrame(SITES['WH-02'], world.docks.filter((d) => d.siteId === 'WH-02'))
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
