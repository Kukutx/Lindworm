import { afterEach, describe, expect, it, vi } from 'vitest'
import app from '../App.tsx?raw'
import camera from '../components/ui/CameraControls.tsx?raw'
import detail from '../components/ui/DetailPanel.tsx?raw'
import banner from '../components/ui/InsideBanner.tsx?raw'
import kpis from '../components/ui/KpiCards.tsx?raw'
import minimap from '../components/ui/MiniMap.tsx?raw'
import ops from '../components/ui/OpsPanel.tsx?raw'
import tracker from '../domains/warehouse/panels/ShipmentTracker.tsx?raw'
import topBar from '../components/ui/TopBar.tsx?raw'
import { resolveConfig, type Feature } from './config'
import { PHONE_TOOLS as TOOLBAR_PHONE, TOOL, TOUCH_BUTTON } from '../components/ui/toolbar'
import { CONTROLS_BELOW, DESK_SIZES, KPI_COLUMN_BELOW, OPS_ON_TRACKER_BELOW, PHONE_PEEK, PHONE_SHEET, PHONE_CONTROLS_CARD, PHONE_TOP, PHONE_TOP_SHORT, SIDE_QUERY, SIDE_REST, SIDE_WIDTH_CSS, STRIP_BELOW, STRIP_QUERY, TOP_BAR, TRACKER_UNDER_BELOW, desktopRoom, inPhoneLayout, inSideSheet, isPhoneLayout, keepsKey, isSideSheet, measureStrip, mediaQuery, phoneControls, phoneLift, phoneQuery, phoneSheetCss, phoneTop, phoneTopFoot, noRoom, resizeFollower, sideLift, sideRoomRight, sideWidth, takesText, uiScale } from './layout'

/** What a preset draws. */
const drawn = (search: string) => {
  const { features } = resolveConfig({}, {}, search)
  return (feature: Feature) => features[feature]
}
const compact = drawn('?ui=compact')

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

  it('scale a wide, short window up only as far as its height leaves the panels room', () => {
    // A monitor keeps the scale its width gives.
    expect(uiScale(1920, false, 940)).toBeCloseTo(1920 / 1440)
    expect(uiScale(2560, false, 1300)).toBe(1.5)
    // A strip as wide as a monitor and barely tall enough is scaled less, never below the design size.
    for (const [w, h] of [[2160, 545], [2560, 570], [1920, 560], [2560, desktopRoom(2560)]]) {
      const scale = uiScale(w, false, h)
      expect(scale).toBeGreaterThanOrEqual(1)
      expect(h / scale).toBeGreaterThanOrEqual(desktopRoom(w / scale) - 1e-9)
    }
    expect(uiScale(2160, false, 545)).toBeCloseTo(545 / 428)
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
    // A window too short for the desktop's panels: a phone on its side, a small embed, a window over
    // docked developer tools. Below 1360 px the operations panel stands on the tracker, so the desktop
    // needs about 560 px; wider, it stands at the foot and about 430 px will do.
    for (const w of [800, 1024, 1119.9, 1120, 1280, OPS_ON_TRACKER_BELOW - 0.1]) {
      expect(isPhoneLayout(w, false, 558)).toBe(true)
      expect(isPhoneLayout(w, false, 559)).toBe(false)
    }
    for (const w of [OPS_ON_TRACKER_BELOW, 1440, 1920, 2560]) {
      expect(isPhoneLayout(w, false, 427)).toBe(true)
      expect(isPhoneLayout(w, false, 428)).toBe(false)
    }
    expect(isPhoneLayout(1280, false, 450)).toBe(true)
    expect(isPhoneLayout(844, true, 390)).toBe(true)
    // A 1366 x 768 or 1920 x 1080 at 150 % laptop, its browser's bars taken off, keeps the desktop.
    expect(isPhoneLayout(1366, false, 625)).toBe(false)
    expect(isPhoneLayout(1280, false, 600)).toBe(false)
    expect(phoneQuery()).toBe(
      '(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-width: 1359.98px) and (max-height: 558.98px), (max-height: 427.98px), ' +
        '(pointer: coarse) and (max-width: 1359.98px) and (max-height: 661.98px), (pointer: coarse) and (max-height: 530.98px)',
    )
  })

  it("on a touch screen, count the desktop's controls at a finger's size", () => {
    // The camera controls folded to zoom and More tools, at 31 or 44 px a button (toolbar.ts).
    expect(DESK_SIZES.mouse.column).toBe(TOOL.pad + 3 * TOOL.button + TOOL.rule + 3 * TOOL.gap)
    expect(DESK_SIZES.touch.column).toBe(TOOL.pad + 3 * TOUCH_BUTTON + TOOL.rule + 3 * TOOL.gap)
    // A tablet on its side or a touch laptop: the column of 44 px buttons over an operations panel of 40 px tabs and
    // 44 px rows needs 662 px below 1360 px wide, where the panel stands on the tracker, and 531 px wider.
    for (const w of [1024, 1280, OPS_ON_TRACKER_BELOW - 0.1]) {
      expect(isPhoneLayout(w, true, 661)).toBe(true)
      expect(isPhoneLayout(w, true, 662)).toBe(false)
      // At 1280 x 575 the column ran 25 px into the panel (round 5's code review): now the phone layout.
      expect(isPhoneLayout(w, true, 575)).toBe(true)
      expect(isPhoneLayout(w, false, 575)).toBe(false)
    }
    for (const w of [OPS_ON_TRACKER_BELOW, 1440, 1920]) {
      expect(isPhoneLayout(w, true, 530)).toBe(true)
      expect(isPhoneLayout(w, true, 531)).toBe(false)
    }
    // A 1180 x 820 tablet on its side, a 1366 x 768 2-in-1 with its browser's bars: the desktop.
    expect(isPhoneLayout(1180, true, 820)).toBe(false)
    expect(isPhoneLayout(1366, true, 610)).toBe(false)
    // Where the column stands: its foot 79 px down plus its least, 12 px over the panel at its tallest.
    expect(desktopRoom(1280, undefined, true)).toBe(79 + DESK_SIZES.touch.column + 12 + 157 + DESK_SIZES.touch.ops)
    // A wide, short touch screen is scaled up only as far as the larger panels leave room.
    for (const [w, h] of [[1920, 700], [2560, 800]]) {
      const scale = uiScale(w, true, h)
      expect(h / scale).toBeGreaterThanOrEqual(desktopRoom(w / scale, undefined, true) - 1e-9)
    }
    expect(uiScale(1920, true, 700)).toBeLessThan(uiScale(1920, false, 700))
    // The phone layout's query says the same: a finger's part for each, a mouse's untouched.
    const compactQuery = phoneQuery(compact)
    expect(compactQuery).toBe('(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-height: 208.98px), (pointer: coarse) and (max-height: 222.98px)')
  })

  it('take the touch sizes from the panels that draw them', () => {
    // Text checks: the sizes are Tailwind classes, which only a browser lays out, and the tests have no DOM.
    expect(camera).toContain("touch ? TOUCH_BUTTON : TOOL.button")
    expect(camera).toContain('touch:w-[50px]')
    expect(ops).toContain('touch:h-[40px]')
    expect(ops).toContain('touch:max-h-[176px]')
    expect(banner).toContain('touch:h-[52px]')
    // The phone's controls: the same card as toolbar.ts sizes, long as a column and across as a row.
    expect(PHONE_CONTROLS_CARD.long).toBe(TOOLBAR_PHONE.column)
    expect(PHONE_CONTROLS_CARD.across).toBe(TOOLBAR_PHONE.row)
  })

  it("place the phone's camera controls as PhoneControls does: a column, a row, or none", () => {
    // 312 x 675 (the owner's phone at 125 %): a column beside the open sheet and above the collapsed one.
    const foot = 675 * (1 - PHONE_SHEET) - 10
    expect(phoneControls(312, 675, true)).toEqual({ left: 312 - 8 - 48, right: 312 - 8, top: foot - 146, bottom: foot })
    expect(phoneControls(312, 675, false)).toEqual({ left: 256, right: 304, top: 675 - PHONE_PEEK - 10 - 146, bottom: 675 - PHONE_PEEK - 10 })
    // 360 x 640: 144 px under the strip, short of a column: a row, 146 across, at the foot of the strip.
    expect(phoneControls(360, 640, true)).toEqual({ left: 360 - 8 - 146, right: 352, top: 640 * (1 - PHONE_SHEET) - 10 - 48, bottom: 640 * (1 - PHONE_SHEET) - 10 })
    // Below CONTROLS_BELOW they make way beside the open sheet; not drawn, nowhere.
    expect(phoneControls(390, CONTROLS_BELOW - 1, true)).toBeNull()
    expect(phoneControls(390, 844, false, drawn('?features=-controls'))).toBeNull()
    // Without the top bar the KPI strip stands 58 px higher, and so does the room PhoneControls measures under it:
    // at 360 x 640, from 70 px down to 10 px above the open sheet (271.6 px), room for a column.
    expect(phoneControls(360, 640, true, drawn('?features=-topbar'))).toEqual({ left: 304, right: 352, top: 640 * (1 - PHONE_SHEET) - 10 - 146, bottom: 640 * (1 - PHONE_SHEET) - 10 })
  })

  it('on a phone on its side, hold the sheet at the right from 600 px wide, its share of the screen within 300 to 400 px', () => {
    // Phones on their side (the owner's at 125 %, 740 x 360, 844 x 390, 932 x 430) and wide short windows.
    for (const [w, h] of [[667, 375], [740, 360], [844, 390], [932, 430], [1024, 500], [1280, 450], [701, 700]]) expect(isSideSheet(w, h), `${w}x${h}`).toBe(true)
    // Upright, a square (which the media query takes for upright), and too narrow for the map to keep room beside it
    // (a 320 x 568 phone on its side): at the foot.
    for (const [w, h] of [[312, 675], [390, 844], [700, 700], [568, 320], [599, 300]]) expect(isSideSheet(w, h), `${w}x${h}`).toBe(false)
    expect(SIDE_QUERY).toBe('(orientation: landscape) and (min-width: 600px)')
    expect([sideWidth(600), sideWidth(667), sideWidth(844), sideWidth(1280)]).toEqual([300, 300, 0.44 * 844, 400])
    expect(SIDE_WIDTH_CSS).toBe('clamp(300px, 44%, 400px)')
    // The map keeps at least 45 % of the screen beside it.
    for (const w of [600, 667, 740, 844, 932, 1024, 1280]) expect(sideRoomRight(w), `${w}`).toBeGreaterThanOrEqual(0.45 * w)
    // The camera controls in their column, from 8 px under the top bar: 10 px left of the open sheet; over it collapsed,
    // at the outer edge, where it rests 156 px down (their column and 10), or beside it where that would leave less
    // than its peek of 88 px under them (the owner's 675 x 312 still has room).
    const right = 844 - 8 - sideWidth(844) - 10
    expect(phoneControls(844, 390, true, undefined, true)).toEqual({ left: right - 48, right, top: 64, bottom: 64 + 146 })
    expect(phoneControls(844, 390, false, undefined, true)).toEqual({ left: 844 - 8 - 48, right: 844 - 8, top: 64, bottom: 64 + 146 })
    expect(phoneControls(675, 312, false, undefined, true)?.right).toBe(675 - 8)
    expect(phoneControls(640, 64 + 156 + 88, false, undefined, true)?.right).toBe(640 - 8)
    expect(phoneControls(640, 64 + 156 + 88 - 1, false, undefined, true)?.right).toBe(sideRoomRight(640))
    expect(SIDE_REST).toBe(146 + 10)
    // 58 px higher without the top bar, whose room the panels take; not drawn, or with no room for the column above
    // the foot's 8 px, nowhere.
    expect(phoneControls(844, 390, true, drawn('?features=-topbar'), true)).toEqual({ left: right - 48, right, top: 6, bottom: 6 + 146 })
    expect(phoneControls(844, 390, true, drawn('?features=-controls'), true)).toBeNull()
    expect(phoneControls(640, 64 + 146 + 8 - 1, false, undefined, true)).toBeNull()
    expect(phoneControls(640, 64 + 146 + 8, false, undefined, true)).not.toBeNull()
    // Where the page holds its sheet decides (`inSideSheet`, as the styles do), not the window's shape worked out again.
    expect(phoneControls(844, 390, true, undefined, false)).not.toEqual(phoneControls(844, 390, true, undefined, true))
    // A selection in the middle of the room left of it, under the KPI strip (128 px), lowered only as far as its pill
    // needs to clear the strip, and never off the screen's foot (12 px).
    expect(390 / 2 - sideLift(390)).toBeCloseTo((128 + 390) / 2)
    expect(sideLift(390, 52)).toBe(sideLift(390))
    expect(390 / 2 - sideLift(390, 150) - 150).toBeCloseTo(128)
    expect(390 / 2 - sideLift(390, 300)).toBeCloseTo(390 - 12)
  })

  it('on a phone, take the side sheet from its media query, as the styles do, and the size rule without one', () => {
    let side = true
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    vi.stubGlobal('matchMedia', (q: string) => ({ get matches() { return q === phoneQuery() || (q === SIDE_QUERY && side) } }))
    expect(inSideSheet()).toBe(true)
    side = false
    expect(inSideSheet()).toBe(false)
    // Only in the phone layout: the desktop's card stands there already.
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 450 })
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === SIDE_QUERY }))
    expect(inSideSheet()).toBe(false)
    vi.stubGlobal('matchMedia', undefined)
    vi.stubGlobal('window', { innerWidth: 844, innerHeight: 390 })
    expect(inSideSheet()).toBe(true)
    vi.stubGlobal('window', { innerWidth: 568, innerHeight: 320 })
    expect(inSideSheet()).toBe(false)
  })

  it('on a phone, make the open sheet its share of the window, also where the panels\' layer reaches over it', () => {
    // Without the top bar the panels' layer is 58 px taller than the window; the sheet is a share of the window all
    // the same, which is what the camera fits the network for.
    const sheet = (css: string, layer: number) => {
      const m = /^calc\(([\d.]+) \* \(100% - ([\d.]+)px\) \+ ([\d.-]+)px\)$/.exec(css)
      if (!m) throw new Error(`unexpected sheet height ${css}`)
      return Number(m[1]) * (layer - Number(m[2])) + Number(m[3])
    }
    for (const height of [640, 675, 844]) {
      expect(sheet(phoneSheetCss(), height)).toBeCloseTo(PHONE_SHEET * height)
      expect(sheet(phoneSheetCss(0, drawn('?features=-topbar')), height + TOP_BAR)).toBeCloseTo(PHONE_SHEET * height)
      expect(sheet(phoneSheetCss(0, drawn('?ui=compact')), height + TOP_BAR)).toBeCloseTo(PHONE_SHEET * height)
      expect(sheet(phoneSheetCss(10, drawn('?features=-topbar')), height + TOP_BAR)).toBeCloseTo(PHONE_SHEET * height + 10)
    }
  })

  it("on a phone, start the room under the top from what is drawn there: the KPI strip, the top bar, or neither", () => {
    // The strip's foot at 118 px with its labels on one line, the top bar's at 56; 10 px under the strip, 8 under the rest.
    expect([phoneTopFoot(), phoneTop()]).toEqual([118, 128])
    expect([phoneTopFoot(Infinity, drawn('?features=-kpi')), phoneTop(Infinity, drawn('?features=-kpi'))]).toEqual([56, 64])
    expect([phoneTopFoot(Infinity, compact), phoneTop(Infinity, compact)]).toEqual([0, 8])
    // The strip making way for the open sheet on a short screen leaves the top bar, or nothing.
    expect([phoneTopFoot(STRIP_BELOW - 1), phoneTop(STRIP_BELOW - 1)]).toEqual([56, 64])
    expect(phoneTopFoot(STRIP_BELOW - 1, drawn('?features=-topbar'))).toBe(0)
    // A selection is lifted into the middle of that room.
    expect(675 / 2 - phoneLift(675, 0)).toBeCloseTo((128 + 675 * (1 - PHONE_SHEET)) / 2)
  })

  it('count only the panels a deployment draws', () => {
    // The whole interface: the operations panel under the camera controls, the KPI column over the banner.
    expect(desktopRoom(800)).toBe(79 + 109 + 12 + 202 + 157)
    expect(desktopRoom(OPS_ON_TRACKER_BELOW)).toBe(79 + 109 + 12 + 202 + 26)
    // Without the operations panel the KPI column decides, and without the KPI cards the operations panel.
    const noOps = drawn('?features=-operations')
    expect(desktopRoom(KPI_COLUMN_BELOW - 1, noOps)).toBe(300 + 8 + 38 + 157)
    expect(desktopRoom(KPI_COLUMN_BELOW, noOps)).toBe(146 + 8 + 38 + 157)
    expect(phoneQuery(noOps)).toMatch(/^\(max-width: 759\.98px\), \(pointer: coarse\) and \(max-width: 1023\.98px\), \(max-width: 1119\.98px\) and \(max-height: 502\.98px\), \(max-height: 348\.98px\), \(pointer: coarse\)/)
    // Without either, the tracker: under the camera controls where it reaches under them, and below the
    // top bar with the hall's banner on it anywhere.
    const tracking = drawn('?features=-operations,-kpi')
    expect(desktopRoom(TRACKER_UNDER_BELOW - 1, tracking)).toBe(79 + 109 + 12 + 121 + 26)
    expect(desktopRoom(TRACKER_UNDER_BELOW, tracking)).toBe(64 + 8 + 38 + 157)
    expect(phoneQuery(tracking)).toMatch(/^\(max-width: 759\.98px\), \(pointer: coarse\) and \(max-width: 1023\.98px\), \(max-width: 1312\.98px\) and \(max-height: 346\.98px\), \(max-height: 266\.98px\), \(pointer: coarse\)/)
    // The compact preset (a panel inside another product) has none of them, nor the top bar: a small
    // embed keeps the desktop's card at the side of the scene, and inside a hall its banner below the top.
    expect(desktopRoom(1200, compact)).toBe(64 + 8 + 38 + 157 - TOP_BAR)
    expect(isPhoneLayout(1200, false, 480, compact)).toBe(false)
    expect(isPhoneLayout(1200, false, 480)).toBe(true)
    expect(phoneQuery(compact)).toMatch(/^\(max-width: 759\.98px\), \(pointer: coarse\) and \(max-width: 1023\.98px\), \(max-height: 208\.98px\)/)
    // Without the hall either, only the camera controls and the card's head.
    expect(desktopRoom(1200, drawn('?ui=compact&features=-interior'))).toBe(79 + 109 + 16 - TOP_BAR)
    // Narrow is narrow whatever is drawn.
    expect(isPhoneLayout(700, false, 900, compact)).toBe(true)
  })

  it('count on the panels where they draw them', () => {
    expect(kpis).toContain(`@max-[${KPI_COLUMN_BELOW}px]:flex-col`)
    // The KPI cards' column, which the network view keeps its site cards clear of (camera.ts): 31 px in, 77 px
    // down, three cards 212 by 69 px, 8 apart.
    expect(kpis).toContain('top-[77px] left-[31px]')
    expect(kpis).toContain(`@max-[${KPI_COLUMN_BELOW}px]:gap-[8px]`)
    expect(kpis).toMatch(/ h-\[69px\] w-\[212px\] /)
    // The network map, which it keeps clear of too: 31 px in, its foot 157 px up; open, a 196 px map in 7 px of
    // padding under its 22 px head (210 by 224 px), or a 36 px button; drawn only where the open map fits.
    expect(minimap).toContain('absolute bottom-[157px] left-[31px]')
    expect(minimap).toContain('const W = 196')
    expect(minimap).toContain('const TALLEST = 188')
    expect(minimap).toContain('const FRAME = 22 + 14')
    expect(minimap).toContain('className="card origin-bottom-left p-[7px]"')
    expect(minimap).toContain(' h-[36px] w-[36px] ')
    expect(banner).toContain('bottom-[157px]')
    expect(banner).toContain(' h-[38px] ')
    expect(ops).toContain(`@max-[${OPS_ON_TRACKER_BELOW}px]:bottom-[157px]`)
    expect(ops).toContain(' bottom-[26px] ')
    expect(ops).toContain('max-h-[128px]')
    expect(tracker).toContain('const RIGHT_COLUMN = 410')
    expect(tracker).toMatch(/bottom-\[26px\] left-\[31px\] .*h-\[121px\] w-\[860px\]/)
    expect(topBar).toMatch(/<header className="[^"]* h-16 /)
    // The banner keeps clear of the right-hand column at its height: 31 px in, and 8 px short of the
    // operations panel where it is drawn (430 px wide, 26 px from the edge), else of the camera controls.
    expect(ops).toContain(' right-[26px] bottom-[26px] z-10 w-[430px] ')
    expect(banner).toContain(`has('operations') ? 'max-w-[calc(100%-${31 + 430 + 26 + 8}px)]' : 'max-w-[calc(100%-${31 + 410 + 8}px)]'`)
    // The right-hand column stands where the layout says (DESK_RIGHT), which the hall's view keeps clear of (camera.ts).
    expect(camera).toContain("style={{ top: DESK_RIGHT.top, right: DESK_RIGHT.edge + (has('detail') ? DESK_RIGHT.card + DESK_RIGHT.gap : 0) }}")
    expect(detail).toContain('style={{ top: DESK_RIGHT.top, right: DESK_RIGHT.edge }}')
    expect(detail).toContain('style={{ width: DESK_RIGHT.card }}')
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
      return { get matches() { return text === phoneQuery() ? phone : false } }
    }
    vi.stubGlobal('window', { innerWidth: 1440 })
    vi.stubGlobal('matchMedia', matchMedia)
    expect(inPhoneLayout()).toBe(true)
    phone = false
    expect(inPhoneLayout()).toBe(false)
    // One list per query and window, kept: not a new one each frame.
    expect(mediaQuery(phoneQuery())).toBe(mediaQuery(phoneQuery()))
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
    // A 360 x 640 phone keeps its strip; with the strip gone the controls clear the top bar (56 px)
    // down to CONTROLS_BELOW, and below it they make way too.
    expect(STRIP_BELOW).toBeLessThanOrEqual(640)
    expect(controlsTop(CONTROLS_BELOW)).toBeGreaterThanOrEqual(56 + 6)
    expect(controlsTop(CONTROLS_BELOW - 1)).toBeLessThan(56 + 6)
  })

  it('go by where the KPI strip\'s foot really is, its labels wrapped or not', () => {
    const controlsTop = (height: number) => height * (1 - PHONE_SHEET) - 10 - 146
    // Below about 348 px the English labels wrap onto a second line, and the strip ends at 131 px.
    try {
      expect(measureStrip(131)).toBe(true)
      expect(controlsTop(STRIP_BELOW)).toBeGreaterThanOrEqual(131 + 6)
      expect(controlsTop(STRIP_BELOW - 1)).toBeLessThan(131 + 6)
      expect(STRIP_QUERY).toBe(`(max-height: ${STRIP_BELOW - 0.02}px)`)
      // At 344 x 640 the zoom control ran 5.6 px into "On-time delivery": there the strip now makes way.
      expect(640).toBeLessThan(STRIP_BELOW)
      // The strip a selection is lifted into starts under it.
      expect(phoneTop(700)).toBe(131 + 10)
      expect(700 / 2 - phoneLift(700)).toBeCloseTo((131 + 10 + 700 * (1 - PHONE_SHEET)) / 2)
      expect(measureStrip(131)).toBe(false)
    } finally {
      measureStrip(118)
    }
    expect(STRIP_BELOW).toBeLessThanOrEqual(640)
  })

  it('measure the KPI strip with the phone\'s styles: the layout is marked before the strip is measured', () => {
    // Marked by useMarkLayout, before any layout effect runs (hooks/measureOrder.test.ts). A text check: the tests have
    // no DOM to render App in, and the strip's ResizeObserver measures it again once the styles are in.
    expect(app).toContain('useMarkLayout(phone)')
    expect(app).not.toContain('dataset.layout =')
    expect(app.indexOf('useMarkLayout(phone)')).toBeLessThan(app.indexOf('stripMeasured('))
  })

  it('frame the view again after a resize, but not for a phone keyboard that resizes the page over a field being typed in', () => {
    // A keyboard coming up over the search field, and going down with the field still focused: nothing, then a settle.
    let follow = resizeFollower([390, 844])
    expect(follow([390, 524], true, true)).toBe('none')
    expect(follow([390, 844], true, true)).toBe('settle')
    // Going down because the field lost focus (a tap on the map): a settle too, not a re-frame.
    follow = resizeFollower([390, 844])
    expect(follow([390, 524], true, true)).toBe('none')
    expect(follow([390, 844], false, true)).toBe('settle')
    // Going down in two steps: both settle; after that a change of height is a resize like any other.
    follow = resizeFollower([390, 844])
    follow([390, 524], true, true)
    expect(follow([390, 700], false, true)).toBe('settle')
    expect(follow([390, 844], false, true)).toBe('settle')
    expect(follow([390, 600], false, true)).toBe('reframe')
    expect(follow([390, 844], false, true)).toBe('reframe')
    // A phone turned with the keyboard up: framed again, and what was up is forgotten.
    follow = resizeFollower([390, 844])
    follow([390, 524], true, true)
    expect(follow([844, 390], true, true)).toBe('reframe')
    expect(follow([844, 500], false, true)).toBe('reframe')
    // Nothing typed: a resize like any other; a desktop window too; no change at all, nothing.
    expect(resizeFollower([390, 844])([390, 524], false, true)).toBe('reframe')
    expect(resizeFollower([1440, 900])([1440, 700], true, false)).toBe('reframe')
    expect(resizeFollower([390, 844])([390, 844], false, true)).toBe('none')
    // Shown again after having no size: framed again.
    expect(resizeFollower([0, 0])([390, 844], false, true)).toBe('reframe')
    // A view that waits for room is framed once there is room, even when the size came back as it was (hidden
    // and shown within the wait), or only the height changed while a field has focus; not while there is none.
    expect(resizeFollower([390, 844])([390, 844], false, true, true)).toBe('reframe')
    expect(resizeFollower([390, 844])([390, 524], true, true, true)).toBe('reframe')
    expect(resizeFollower([390, 844])([390, 0], true, true, true)).not.toBe('reframe')
  })

  it('take a window squeezed to a dot or a line for one with no room to frame a view in', () => {
    for (const [w, h] of [
      [0, 0],
      [1, 1],
      [2, 2],
      [300, 1],
      [49, 900],
    ])
      expect(noRoom(w, h), `${w}x${h}`).toBe(true)
    for (const [w, h] of [
      [50, 50],
      [312, 675],
      [1280, 720],
    ])
      expect(noRoom(w, h), `${w}x${h}`).toBe(false)
    // What takes typing: fields and editable text, not buttons.
    const el = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as Element
    expect([el('INPUT'), el('TEXTAREA'), el('DIV', true)].map(takesText)).toEqual([true, true, true])
    expect([el('BUTTON'), el('DIV'), null].map(takesText)).toEqual([false, false, false])
    // A slider is no text field: it keeps the keys that move it, and Esc and the shortcuts still work from it.
    const slider = { tagName: 'INPUT', type: 'range', isContentEditable: false } as unknown as Element
    expect(takesText(slider)).toBe(false)
    expect(['ArrowLeft', 'Home', 'PageUp', 'Escape', 'h', 'w'].map((key) => keepsKey(slider, key))).toEqual([true, true, true, false, false, false])
    expect(keepsKey(el('INPUT'), 'Escape')).toBe(true)
  })

  it('lower a pick on a short strip so that its name pill clears the top bar, but never onto the sheet', () => {
    // A phone on its side at 125 % (675 x 312): the strip above the open sheet runs from the top bar, and a
    // forklift's pill stands some 52 px over where it stands.
    const height = 312
    const sheetTop = height * (1 - PHONE_SHEET)
    const at = (above: number) => height / 2 - phoneLift(height, above)
    expect(at(0) - 52).toBeLessThan(PHONE_TOP_SHORT)
    expect(at(52) - 52).toBeGreaterThanOrEqual(PHONE_TOP_SHORT - 1e-9)
    expect(at(52)).toBeLessThanOrEqual(sheetTop - 12)
    // Where there is no room for both, it stays above the sheet.
    expect(at(200)).toBeCloseTo(sheetTop - 12)
    // A tall screen has the room: the middle of the strip, as before.
    expect(phoneLift(844, 52)).toBe(phoneLift(844))
  })
})

describe('the pointer, as React state', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('react')
    vi.resetModules()
  })

  it.each([
    ['useFinePointer', '(any-pointer: fine)'],
    ['useTouchScreen', '(pointer: coarse)'],
  ] as const)('%s follows %s as it changes, and stops when the component goes', async (hook, query) => {
    // A 2-in-1 whose keyboard comes off: the query's answer changes, and its list says so.
    let matches = true
    const listeners = new Map<string, Set<() => void>>()
    vi.stubGlobal('matchMedia', (text: string) => ({
      get matches() {
        return text === query && matches
      },
      addEventListener: (_: string, f: () => void) => listeners.set(text, (listeners.get(text) ?? new Set()).add(f)),
      removeEventListener: (_: string, f: () => void) => listeners.get(text)?.delete(f),
    }))
    // What the hook hands React: how to subscribe, and how to read.
    let subscribe: (changed: () => void) => () => void = () => () => {}
    let read = () => false
    vi.resetModules()
    vi.doMock('react', async (importOriginal) => ({
      ...(await importOriginal<typeof import('react')>()),
      useSyncExternalStore: (s: typeof subscribe, get: typeof read) => {
        subscribe = s
        read = get
        return get()
      },
    }))
    const layout = await import('./layout')
    expect(layout[hook]()).toBe(true)
    const changed = vi.fn()
    const stop = subscribe(changed)
    expect(listeners.get(query)?.size).toBe(1)
    matches = false
    for (const f of listeners.get(query)!) f()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(read()).toBe(false)
    stop()
    expect(listeners.get(query)?.size).toBe(0)
  })
})
