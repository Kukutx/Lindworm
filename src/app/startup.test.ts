import { afterEach, describe, expect, it, vi } from 'vitest'
import { bootInOrder, whenReady } from './startup'

describe('start-up', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows the view even when start-up fails, and says why', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new SyntaxError("Failed to construct 'EventSource': The URL 'http://[bad/stream' is invalid.")
    await expect(whenReady(Promise.reject(failure), Promise.resolve())).resolves.toBe(false)
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('start-up did not finish'), failure)
  })

  it('starts the world after set-up, also when set-up fails, and passes the failure on', async () => {
    const order: string[] = []
    let measured = () => {}
    const refresh = new Promise<void>((resolve) => (measured = resolve)).then(() => order.push('refresh'))
    const failing = bootInOrder(
      async () => {
        order.push('set up')
        throw new Error('extension blew up')
      },
      refresh,
      () => order.push('world'),
    )
    await Promise.resolve()
    // Not before the measurement it waits for.
    expect(order).toEqual(['set up'])
    measured()
    await expect(failing).rejects.toThrow('extension blew up')
    expect(order).toEqual(['set up', 'refresh', 'world'])

    const started: string[] = []
    await bootInOrder(async () => void started.push('set up'), Promise.reject(new Error('no frames')), () => started.push('world'))
    expect(started).toEqual(['set up', 'world'])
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
