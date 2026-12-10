import { afterEach, describe, expect, it, vi } from 'vitest'
import { uiScale } from '../app/layout'
import { followScale } from './useUiScale'

describe('the interface scale', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('depends on the pointer where the window is short: a finger needs taller controls', () => {
    // 1920 x 650: the window's width would scale it by 4/3; with a finger's controls its height allows less.
    expect(uiScale(1920, false, 650)).toBeCloseTo(1920 / 1440)
    expect(uiScale(1920, true, 650)).toBeLessThan(1920 / 1440 - 0.05)
  })

  it('is measured again when the pointer changes between a finger and a mouse, as on a 2-in-1, and when the window is resized', () => {
    const resize = new Set<() => void>()
    vi.stubGlobal('window', {
      addEventListener: (type: string, f: () => void) => type === 'resize' && resize.add(f),
      removeEventListener: (_: string, f: () => void) => resize.delete(f),
    })
    const pointer = new Set<() => void>()
    vi.stubGlobal('matchMedia', (text: string) => ({
      matches: false,
      addEventListener: (_: string, f: () => void) => text === '(pointer: coarse)' && pointer.add(f),
      removeEventListener: (_: string, f: () => void) => pointer.delete(f),
    }))
    let measured = 0
    const stop = followScale(() => measured++)
    for (const changed of pointer) changed()
    expect(measured).toBe(1)
    for (const changed of resize) changed()
    expect(measured).toBe(2)
    stop()
    expect(pointer.size + resize.size).toBe(0)
  })
})
