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

describe('picking inside a hall', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const inHall = async (width: number, height: number) => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { innerWidth: width, innerHeight: height })
    vi.resetModules()
    const { useStore } = await import('./useStore')
    const { cam, panelShift } = await import('../scene/camera')
    const { world } = await import('../sim/world')
    useStore.getState().enterSite('WH-01')
    await vi.advanceTimersByTimeAsync(300)
    // The reader has panned away from the middle of the hall.
    cam.gx += 12
    cam.gz -= 5
    const forklifts = world.forklifts.filter((f) => f.siteId === 'WH-01')
    const pick = (i: number) => useStore.getState().select({ kind: 'forklift', id: forklifts[i].id })
    const at = () => ({ x: cam.gx, z: cam.gz })
    return { useStore, at, pick, shift: panelShift(undefined, true) }
  }

  it('on a phone, moves what is in view up above the sheet, once, and back down when cleared', async () => {
    const { useStore, at, pick, shift } = await inHall(390, 844)
    const before = at()
    pick(0)
    expect(useStore.getState().selection?.kind).toBe('forklift')
    expect(at().x - before.x).toBeCloseTo(shift[0])
    expect(at().z - before.z).toBeCloseTo(shift[1])
    pick(1)
    expect(at().x - before.x).toBeCloseTo(shift[0])
    useStore.getState().select(null)
    expect(at().x).toBeCloseTo(before.x)
    expect(at().z).toBeCloseTo(before.z)
  })

  it('on a desktop, leaves the view where it is', async () => {
    const { at, pick } = await inHall(1440, 900)
    const before = at()
    pick(0)
    expect(at()).toEqual(before)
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
