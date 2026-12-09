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
    vi.resetModules()
    const { useStore } = await import('./useStore')
    useStore.getState().goToSite('WH-03')
    useStore.setState({ graphics: 'failed' })
    useStore.getState().recoverScene()
    expect(useStore.getState()).toMatchObject({ inside: null, activeSite: 'WH-03', graphics: 'ok' })
  })
})
