import { afterEach, describe, expect, it, vi } from 'vitest'
import { whenReady } from './startup'

describe('start-up', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows the view even when start-up fails, and says why', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new SyntaxError("Failed to construct 'EventSource': The URL 'http://[bad/stream' is invalid.")
    await expect(whenReady(Promise.reject(failure), Promise.resolve())).resolves.toBe(false)
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('start-up did not finish'), failure)
  })

  it('waits for everything it was given, and does not let a failed extra wait hold the view back', async () => {
    let release = () => {}
    const fonts = new Promise<void>((resolve) => (release = resolve))
    let mounted = false
    const ready = whenReady(Promise.resolve(), fonts, Promise.reject(new Error('font face'))).then(() => (mounted = true))
    await Promise.resolve()
    expect(mounted).toBe(false)
    release()
    await ready
    expect(mounted).toBe(true)
    await expect(whenReady(Promise.resolve())).resolves.toBe(true)
  })
})
