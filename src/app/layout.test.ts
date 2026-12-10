import { afterEach, describe, expect, it, vi } from 'vitest'
import app from '../App.tsx?raw'
import camera from '../components/ui/CameraControls.tsx?raw'
import banner from '../components/ui/InsideBanner.tsx?raw'
import kpis from '../components/ui/KpiCards.tsx?raw'
import minimap from '../components/ui/MiniMap.tsx?raw'
import ops from '../components/ui/OpsPanel.tsx?raw'
import tracker from '../components/ui/ShipmentTracker.tsx?raw'
import topBar from '../components/ui/TopBar.tsx?raw'
import { resolveConfig, type Feature } from './config'
import { CONTROLS_BELOW, KPI_COLUMN_BELOW, OPS_ON_TRACKER_BELOW, PHONE_SHEET, PHONE_TOP, PHONE_TOP_SHORT, STRIP_BELOW, STRIP_QUERY, TOP_BAR, TRACKER_UNDER_BELOW, desktopRoom, inPhoneLayout, isPhoneLayout, measureStrip, mediaQuery, phoneLift, phoneQuery, phoneTop, noRoom, resizeFollower, takesText, uiScale } from './layout'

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
    expect(phoneQuery()).toBe('(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-width: 1359.98px) and (max-height: 558.98px), (max-height: 427.98px)')
  })

  it('count only the panels a deployment draws', () => {
    // The whole interface: the operations panel under the camera controls, the KPI column over the banner.
    expect(desktopRoom(800)).toBe(79 + 109 + 12 + 202 + 157)
    expect(desktopRoom(OPS_ON_TRACKER_BELOW)).toBe(79 + 109 + 12 + 202 + 26)
    // Without the operations panel the KPI column decides, and without the KPI cards the operations panel.
    const noOps = drawn('?features=-operations')
    expect(desktopRoom(KPI_COLUMN_BELOW - 1, noOps)).toBe(300 + 8 + 38 + 157)
    expect(desktopRoom(KPI_COLUMN_BELOW, noOps)).toBe(146 + 8 + 38 + 157)
    expect(phoneQuery(noOps)).toBe('(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-width: 1119.98px) and (max-height: 502.98px), (max-height: 348.98px)')
    // Without either, the tracker: under the camera controls where it reaches under them, and below the
    // top bar with the hall's banner on it anywhere.
    const tracking = drawn('?features=-operations,-kpi')
    expect(desktopRoom(TRACKER_UNDER_BELOW - 1, tracking)).toBe(79 + 109 + 12 + 121 + 26)
    expect(desktopRoom(TRACKER_UNDER_BELOW, tracking)).toBe(64 + 8 + 38 + 157)
    expect(phoneQuery(tracking)).toBe('(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-width: 1312.98px) and (max-height: 346.98px), (max-height: 266.98px)')
    // The compact preset (a panel inside another product) has none of them, nor the top bar: a small
    // embed keeps the desktop's card at the side of the scene, and inside a hall its banner below the top.
    expect(desktopRoom(1200, compact)).toBe(64 + 8 + 38 + 157 - TOP_BAR)
    expect(isPhoneLayout(1200, false, 480, compact)).toBe(false)
    expect(isPhoneLayout(1200, false, 480)).toBe(true)
    expect(phoneQuery(compact)).toBe('(max-width: 759.98px), (pointer: coarse) and (max-width: 1023.98px), (max-height: 208.98px)')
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
    expect(minimap).toContain('const CARD = H + 22 + 14')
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
    // Layout effects run in the order they are declared (App.tsx).
    expect(app.indexOf('dataset.layout =')).toBeGreaterThan(0)
    expect(app.indexOf('dataset.layout =')).toBeLessThan(app.indexOf('measureStrip('))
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
