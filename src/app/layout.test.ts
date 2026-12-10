import { describe, expect, it } from 'vitest'
import { PHONE_QUERY, PHONE_SHEET, PHONE_TOP, isPhoneWidth, phoneLift, uiScale } from './layout'

describe('the two layouts', () => {
  it('scale the desktop layout as before, never below its floor, and leave a phone unscaled', () => {
    expect(uiScale(1440)).toBe(1)
    expect(uiScale(1280)).toBeCloseTo(1280 / 1440)
    expect(uiScale(2880)).toBe(1.5)
    expect(uiScale(864)).toBe(0.6)
    expect(uiScale(600)).toBe(0.6)
    expect(uiScale(599)).toBe(1)
    expect(uiScale(390)).toBe(1)
    expect(uiScale(312)).toBe(1)
  })

  it('call a window a phone below 600 px, where the panels’ `@max-[600px]` query starts', () => {
    expect(isPhoneWidth(599.9)).toBe(true)
    expect(isPhoneWidth(600)).toBe(false)
    expect(PHONE_QUERY).toBe('(max-width: 599.98px)')
  })

  it('lift a selection into the middle of the strip between the top panels and the open sheet', () => {
    for (const height of [675, 844, 932]) {
      const middle = height / 2 - phoneLift(height)
      expect(middle).toBeCloseTo((PHONE_TOP + height * (1 - PHONE_SHEET)) / 2)
      expect(middle).toBeGreaterThan(PHONE_TOP)
      expect(middle).toBeLessThan(height * (1 - PHONE_SHEET))
    }
    // A screen too short for a strip is not pushed the other way.
    expect(phoneLift(200)).toBe(0)
  })
})
