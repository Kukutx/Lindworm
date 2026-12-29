import { afterEach, describe, expect, it, vi } from 'vitest'
import { webgl2Available } from './capability'

/** A document whose canvases offer the given contexts. */
const browser = (contexts: Record<string, object | null>) => ({ createElement: () => ({ getContext: (kind: string) => contexts[kind] ?? null }) }) as unknown as Document

describe('graphics capability', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('needs WebGL2: WebGL1 alone cannot run the scene', () => {
    const loseContext = vi.fn()
    expect(webgl2Available(browser({ webgl2: { getExtension: () => ({ loseContext }) } }))).toBe(true)
    expect(loseContext).toHaveBeenCalled()
    expect(webgl2Available(browser({ webgl: { getExtension: () => null } }))).toBe(false)
    expect(webgl2Available(browser({}))).toBe(false)
    expect(webgl2Available({ createElement: () => { throw new Error('no canvas') } } as unknown as Document)).toBe(false)
  })

  it('leaves the panels without object pictures, rather than failing, where the renderer cannot start', async () => {
    const getContext = vi.fn(() => null)
    const canvas = { style: {}, getContext, addEventListener() {}, removeEventListener() {}, setAttribute() {} }
    vi.stubGlobal('document', { documentElement: {}, createElementNS: () => canvas, createElement: () => canvas })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.resetModules()
    await import('../testing/warehouse')
    const { thumbnail } = await import('./thumbnails')
    expect(thumbnail('dock')).toBeNull()
    expect(thumbnail('charger')).toBeNull()
    expect(thumbnail('truck:waretrack')).toBeNull()
    // Tried once and reported once, not on every card that asks.
    expect(warn).toHaveBeenCalledTimes(1)
    const tries = getContext.mock.calls.length
    thumbnail('forklift')
    expect(getContext.mock.calls.length).toBe(tries)
  })
})
