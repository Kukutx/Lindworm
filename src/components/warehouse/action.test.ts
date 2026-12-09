import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CommandResult } from '../../protocol/contract'
import { mounted, perform } from './action'

describe('operator action button', () => {
  afterEach(() => vi.restoreAllMocks())

  it('counts as mounted again after StrictMode runs its effect, cleanup and effect', () => {
    const alive = { current: false }
    const cleanup = mounted(alive)
    cleanup()
    expect(alive.current).toBe(false)
    mounted(alive)
    expect(alive.current).toBe(true)
  })

  it('says why a command was refused', async () => {
    const say = vi.fn()
    await perform(() => Promise.resolve<CommandResult>({ ok: false, reason: 'forbidden' }), say)
    expect(say).toHaveBeenCalledWith('You are not allowed to do that here')
    say.mockClear()
    await perform(() => Promise.resolve<CommandResult>({ ok: true }), say)
    expect(say).not.toHaveBeenCalled()
  })

  it('settles and says so when sending fails, whether it rejects or throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const say = vi.fn()
    await expect(perform(() => Promise.reject(new Error('boom')), say)).resolves.toBeUndefined()
    await expect(
      perform(() => {
        throw new Error('sync')
      }, say),
    ).resolves.toBeUndefined()
    expect(say).toHaveBeenCalledTimes(2)
    expect(say).toHaveBeenCalledWith('That did not work — please try again')
  })
})
