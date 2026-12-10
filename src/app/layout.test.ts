import { afterEach, describe, expect, it, vi } from 'vitest'
import camera from '../components/ui/CameraControls.tsx?raw'
import banner from '../components/ui/InsideBanner.tsx?raw'
import kpis from '../components/ui/KpiCards.tsx?raw'
import ops from '../components/ui/OpsPanel.tsx?raw'
import { KPI_COLUMN_BELOW, PHONE_QUERY, PHONE_SHEET, PHONE_TOP, PHONE_TOP_SHORT, SHORT_BELOW, STRIP_BELOW, inPhoneLayout, isPhoneLayout, mediaQuery, phoneLift, uiScale } from './layout'

describe('the two layouts', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('scale the desktop layout up on a wide window, never down, and leave the phone layout unscaled', () => {
    expect(uiScale(1440, false)).toBe(1)
    expect(uiScale(2880, false)).toBe(1.5)
    expect(uiScale(2160, false)).toBeCloseTo(1.5)
    expect(uiScale(1920, false)).toBeCloseTo(1920 / 1440)
    // Narrower than its design, the desktop keeps its size and restacks instead of shrinking text.
    for (const w of [1366, 1280, 1024, 800, 760]) expect(uiScale(w, false)).toBe(1)
    for (const w of [759, 390, 312]) expect(uiScale(w, false)).toBe(1)
    expect(uiScale(820, true)).toBe(1)
  })

  it('give the phone layout to a narrow window, and to a touch screen up to a tablet held upright', () => {
    // Phones, and half of a 1366 or 1440 px laptop screen, where the desktop's panels would cover the map.
    for (const w of [390, 683, 720, 759.9]) expect(isPhoneLayout(w, false)).toBe(true)
    // From 760 px a window with a mouse keeps the desktop layout, restacked.
    expect(isPhoneLayout(760, false)).toBe(false)
    expect(isPhoneLayout(800, false)).toBe(false)
    // Tablets upright (744, 820, 834) and phones on their side (844, 932) are touch screens.
    for (const w of [744, 820, 834, 844, 932, 1023.9]) expect(isPhoneLayout(w, true)).toBe(true)
    // A tablet on its side and a touch laptop are wide enough for the desktop.
    expect(isPhoneLayout(1024, true)).toBe(false)
    expect(isPhoneLayout(1180, true)).toBe(false)
    // A window too short for the desktop's panels, at any width: a phone on its side, a small embed, a
    // window over docked developer tools. From SHORT_BELOW (about 540 px) the desktop fits.
    expect(SHORT_BELOW).toBe(538)
    for (const w of [800, 1024, 1119.9, 1120, 1280, 1920]) {
      expect(isPhoneLayout(w, false, SHORT_BELOW - 1)).toBe(true)
      expect(isPhoneLayout(w, false, SHORT_BELOW)).toBe(false)
    }
    expect(isPhoneLayout(1280, false, 450)).toBe(true)
    expect(isPhoneLayout(844, true, 390)).toBe(true)
    // A 1366 x 768 or 1920 x 1080 at 150 % laptop, its browser's bars taken off, keeps the desktop.
    expect(isPhoneLayout(1366, false, 625)).toBe(false)
    expect(isPhoneLayout(1280, false, 600)).toBe(false)
    expect(PHONE_QUERY).toBe('(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-height: 537.98px)')
  })

  it('count on the panels where they draw them', () => {
    expect(kpis).toContain(`@max-[${KPI_COLUMN_BELOW}px]:flex-col`)
    expect(banner).toContain('bottom-[157px]')
    expect(banner).toContain(' h-[38px] ')
    expect(ops).toContain('@max-[1360px]:bottom-[157px]')
    expect(camera).toContain('top-[79px]')
  })

  it('follow the media query the styles follow, and the width rule without one', () => {
    // No matchMedia (a test, a server): the width, and the desktop with no window at all.
    vi.stubGlobal('window', undefined)
    expect(inPhoneLayout()).toBe(false)
    vi.stubGlobal('window', { innerWidth: 390 })
    expect(inPhoneLayout()).toBe(true)
    vi.stubGlobal('window', { innerWidth: 1440 })
    expect(inPhoneLayout()).toBe(false)

    // With one, its answer wins over a width that says otherwise (rounded, or following a pinch).
    let phone = true
    let made = 0
    const matchMedia = (text: string) => {
      made++
      return { get matches() { return text === PHONE_QUERY ? phone : false } }
    }
    vi.stubGlobal('window', { innerWidth: 1440 })
    vi.stubGlobal('matchMedia', matchMedia)
    expect(inPhoneLayout()).toBe(true)
    phone = false
    expect(inPhoneLayout()).toBe(false)
    // One list per query and window, kept: not a new one each frame.
    expect(mediaQuery(PHONE_QUERY)).toBe(mediaQuery(PHONE_QUERY))
    expect(made).toBe(1)
  })

  it('lift a selection into the middle of the strip between the top panels and the open sheet', () => {
    for (const height of [675, 844, 932]) {
      const middle = height / 2 - phoneLift(height)
      expect(middle).toBeCloseTo((PHONE_TOP + height * (1 - PHONE_SHEET)) / 2)
      expect(middle).toBeGreaterThan(PHONE_TOP)
      expect(middle).toBeLessThan(height * (1 - PHONE_SHEET))
    }
    // On a short screen the KPI strip makes way while the sheet is open: the strip runs from the top bar.
    for (const height of [360, 390, 430, 548, 600, STRIP_BELOW - 1]) {
      const middle = height / 2 - phoneLift(height)
      expect(middle).toBeCloseTo((PHONE_TOP_SHORT + height * (1 - PHONE_SHEET)) / 2)
    }
    // A screen too short for a strip is not pushed the other way.
    expect(phoneLift(100)).toBe(0)
  })

  it('make the KPI strip give way only where the camera controls would run into it', () => {
    // The controls (146 px) stand 10 px above the open sheet; the strip's foot is at 118 px.
    const controlsTop = (height: number) => height * (1 - PHONE_SHEET) - 10 - 146
    expect(controlsTop(STRIP_BELOW)).toBeGreaterThanOrEqual(118 + 6)
    expect(controlsTop(STRIP_BELOW - 1)).toBeLessThan(118 + 6)
    // A 360 x 640 phone keeps its strip; with the strip gone the controls clear the top bar (56 px) down to SHORT_BELOW.
    expect(STRIP_BELOW).toBeLessThanOrEqual(640)
    expect(controlsTop(SHORT_BELOW)).toBeGreaterThanOrEqual(56 + 6)
  })
})
