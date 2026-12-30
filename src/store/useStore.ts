import { create } from 'zustand'
import { has, type Theme } from '../app/config'
import { inPhoneLayout, inSideSheet, measureStrip, noRoom } from '../app/layout'
import { getLang, isLang, setLang as applyLang, type Lang } from '../i18n'
import { domain, hasDomain, hasPlace, isSite, onDomain, type Pose, type Ref } from '../domain'
import { HOME_AZIMUTH, INDOOR, NO_HOLD, cam, deskHold, flyTo, hallFrame, holdAt, inRoom, overviewFrame, phoneHold, pillAbove, restHold, siteFrame, type Hold } from '../scene/camera'
import { fontsLoading, plateSizes } from '../scene/plates'
import { indoorSpots, spotKey } from '../scene/spots'
import type { Quality } from '../scene/quality'
import type { ViewState } from '../app/urlState'
import type { Replay } from './replay'

/** One of the operations panel's lists, as the domain names it (`Domain.tabs`). */
export type OpsTab = string
/** Simulation rate: 0 pauses the world, the camera and panels stay live. */
export type SimSpeed = 0 | 1 | 2 | 4
export type Projection = 'perspective' | 'isometric'
export type { Theme }

/** A short message that slides in and leaves by itself. */
export interface Toast {
  id: number
  text: string
  tone: 'red' | 'amber' | 'green' | 'blue'
  /** Stays until dismissed: something the reader must not miss by looking away. */
  sticky?: boolean
}

interface UIState {
  activeSite: string
  overview: boolean
  selection: Ref | null
  hover: Ref | null
  follow: boolean
  tab: OpsTab
  speed: SimSpeed
  mapOpen: boolean
  projection: Projection
  lang: Lang
  theme: Theme
  /** The storey shown of each place whose storeys have been looked through; null for its whole building. */
  floors: Readonly<Record<string, string | null>>
  /** The kinds of things left out of the scene. */
  hidden: readonly string[]
  /** The state the shown list is narrowed to; null for all of it. */
  only: string | null
  /** On a phone, the sheet's own tab for the site, rather than one of the lists. */
  onSite: boolean
  /** The building whose interior is on screen, or null out in the yard. */
  inside: string | null
  /** Curtain drawn across the scene while it changes between yard and interior. */
  veil: boolean
  /** The rendering tier in force: pinned by configuration, or chosen by the governor. */
  tier: Quality
  /** State of the graphics context: fine, lost and being restored, or failed outright. */
  graphics: 'ok' | 'lost' | 'failed'
  /** The keyboard-shortcut card is open. */
  help: boolean
  /** Counts what a search has opened: each time, keyboard focus moves to the card that shows it. */
  cardFocus: number
  /** Unattended tour: the camera visits each site in turn until someone touches the view. */
  tour: boolean
  /** The stretch of the past on screen and where in it the view is; null in the present (`replay.ts`). */
  replay: Replay | null
  /** The what-if card is open, in the place of the detail card. */
  whatIf: boolean
  /** Whether the sun is being looked at (`sunStudy.ts`): its card stands in the detail card's place, and it lights the scene. */
  sunStudy: boolean
  /** Whether it is being looked at where it has been busy (`busy.ts`): its card stands in the detail card's place. */
  busy: boolean
  /** On a phone: the bottom sheet is open rather than collapsed. */
  sheet: boolean
  toasts: Toast[]
  /** Bumped a few times a second so panels re-read the live simulation. */
  tick: number
  select: (ref: Ref | null, fly?: boolean) => void
  setHover: (ref: Ref | null) => void
  goToSite: (id: string) => void
  setActiveSite: (id: string) => void
  goOverview: () => void
  goHome: () => void
  /** Shows a list; `only`, those of it in one state. */
  setTab: (tab: OpsTab, only?: string | null) => void
  /** On a phone: whether the sheet shows the site rather than a list. */
  showSite: (on: boolean) => void
  /** Leaves kinds of things out of the scene (`Domain.hides`), these and no others. */
  hide: (kinds: readonly string[]) => void
  setSpeed: (speed: SimSpeed) => void
  toggleMap: () => void
  toggleProjection: () => void
  setLang: (lang: Lang) => void
  setTheme: (theme: Theme) => void
  setProjection: (projection: Projection) => void
  /** Steps inside a building behind a curtain; `now`, at once (a link opened there). */
  enterSite: (id: string, now?: boolean) => void
  exitSite: () => void
  /** Shows one storey of a place, or the whole building (null). A pick on another one is let go. */
  showFloor: (id: string, floor: string | null) => void
  /** After the scene failed: graphics marked fine again, and out of any building at once, since its hall may be what failed. */
  recoverScene: () => void
  setTour: (tour: boolean) => void
  setWhatIf: (open: boolean) => void
  setSunStudy: (open: boolean) => void
  setBusy: (open: boolean) => void
  setSheet: (open: boolean) => void
  /** The layout changed under the view: it takes the hold the panels ask for now. */
  settleSheet: () => void
  /**
   * The window changed size: what is picked is framed again as centring frames it, at the zoom it
   * has; else the middle of the room the panels leave stays in the middle of the new room, and the
   * network is framed whole again.
   */
  reframe: () => void
  /**
   * The network's plates or the room around them changed (the language, the fonts, the phone's KPI strip): the
   * network, if shown as it was last framed, is framed whole again; a view the reader has moved is left as it is.
   */
  refitNetwork: () => void
  toast: (text: string, tone?: Toast['tone'], sticky?: boolean) => void
  dismissToast: (id: number) => void
  toggleFollow: () => void
  focusSelection: () => void
  bump: () => void
}

const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, w: 1, h: 1, d: 1 }
const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}
const writeFlag = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? '1' : '0')
  } catch {
    // private mode: the preference just does not persist
  }
}

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem('lindworm.theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // no storage: fall through to the system preference
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

let toastId = 0

/** How tall a pick stands, from the ground, as it is shown now: in the hall, or in the yard. */
function heightOf(ref: Ref) {
  if (useStore.getState().inside) return domain().interior?.size(ref.kind)?.[1] ?? 0
  return domain().poseOf(ref, pose) ? pose.y + pose.h : 0
}

/**
 * The hold the view asks for now (see `Hold`): the desktop's panels; on a phone the sheet if it
 * is `open`, with room for the pick's name pill, or none while it is collapsed; beside a side
 * sheet the room left of it either way, with room for the pill.
 */
function wantHold(open = useStore.getState().sheet): Hold {
  if (!inPhoneLayout()) return deskHold()
  if (!open && !inSideSheet()) return NO_HOLD
  const { selection } = useStore.getState()
  return phoneHold(open, selection ? pillAbove(heightOf(selection)) : 0)
}

/** What a pick asks for: on a phone, the sheet it opens. */
const pickHold = () => wantHold(true)

/** Moves the goal from the hold it has to `want`, so what is in view stays in the middle of the room left. */
function shiftTo(want: Hold) {
  const [ax, az] = holdAt(cam.hold)
  const [bx, bz] = holdAt(want)
  flyTo(cam.gx + bx - ax, cam.gz + bz - az)
  cam.hold = want
}

/** The view waits to be framed for a window that had no size when it was asked for (see `blank`). */
let waiting = false
/** The zoom the last pick asked for while the view waited, if it asked for one. */
let askedZoom: number | undefined

/**
 * Whether the window has no size to frame a view that is asked for (an embed hidden, or collapsed to nothing):
 * what is worked out from its size would be meaningless. The view is then left as it is and waits: once the
 * window has a size again, `reframe` frames it whole for what it shows. Only a new view asked for waits; the
 * view as the reader left it is kept through a hide and a show.
 */
function blank() {
  if (!noRoom()) return false
  waiting = true
  return true
}

/** Whether the view waits to be framed for a window that had no size: what it shows until then says nothing. */
export const viewWaits = () => waiting

/** Takes the hold the view asks for now; a followed pick is framed by the rig. */
function settle() {
  if (noRoom()) return
  if (cam.follow) cam.hold = wantHold()
  else shiftTo(wantHold())
}

/** Flies to a view framed whole: for the collapsed sheet on a phone, beside the panels on a desktop; then takes the hold asked for. */
function flyFramed(x: number, z: number, zoom?: number, az?: number) {
  flyTo(x, z, zoom, az)
  cam.hold = restHold()
  settle()
}

/** Flies so that the point (x, z) stands in the middle of the room the panels leave, by the hold `want` asks for once there. */
function frameAt(x: number, z: number, zoom?: number, az?: number, want: () => Hold = wantHold) {
  if (blank()) {
    askedZoom = zoom
    return
  }
  flyTo(x, z, zoom, az)
  cam.hold = want()
  const [dx, dz] = holdAt(cam.hold)
  cam.gx += dx
  cam.gz += dz
}

/** Where what is picked stands, in the hall or in the yard; none, where it is not to be seen. */
function spotOf(selection: Ref | null, inside: string | null) {
  const spot = !selection ? undefined : inside ? indoorSpots.get(spotKey(selection)) : domain().poseOf(selection, pose) ? { x: pose.x, z: pose.z } : undefined
  return spot && { x: (inside ? INDOOR.x : 0) + spot.x, z: (inside ? INDOOR.z : 0) + spot.z }
}

/** The pick the reader has moved the view right off, to look elsewhere with its card still open; and the window that was in. */
let leftBehind: string | null = null
let lookedAt = ''
/** Notes whether what is picked is in view, a few times a second: once the window has changed it is too late to say. */
export function notePick() {
  const size = `${window.innerWidth}x${window.innerHeight}`
  const { selection, inside, sheet } = useStore.getState()
  if (size === lookedAt) {
    const at = spotOf(selection, inside)
    leftBehind = at && selection && !inRoom(at.x, at.z, sheet, pillAbove(heightOf(selection))) ? spotKey(selection) : null
  }
  lookedAt = size
}

/** The network's view as last framed, and whether the page's fonts were still coming in when its plates were measured. */
let fitted: { x: number; z: number; zoom: number; az: number; early: boolean } | null = null

/** Whether the view is still the network's as last framed: nobody has moved, zoomed or turned it since. */
const asFitted = () => !!fitted && [cam.gx - fitted.x, cam.gz - fitted.z, cam.gzoom - fitted.zoom, cam.gaz - fitted.az].every((d) => Math.abs(d) < 1e-6)

/**
 * The whole network, framed for the room the panels leave: on a phone, above the sheet if it is open; clear of
 * the sites' plates as drawn now (their language, their fonts). At the home heading, or at the one the view has
 * (`turned`) when it is framed again for a change of room or of plates.
 */
function frameNetwork(turned = false) {
  if (blank()) return
  const phone = inPhoneLayout()
  const { sheet, mapOpen } = useStore.getState()
  const open = phone && sheet
  const plates = plateSizes(domain().places, !phone)
  // Asked after measuring: the copies measured may be what starts a font coming (a subset for a language's letters).
  const early = fontsLoading()
  const f = overviewFrame(
    domain().places.map((id) => domain().place(id)),
    open,
    plates,
    mapOpen,
    turned ? cam.gaz : HOME_AZIMUTH,
  )
  flyTo(f.x, f.z, f.zoom, f.az)
  cam.hold = !phone ? deskHold() : phoneHold(open)
  fitted = { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, early }
  // Measured with the fonts still on their way: once they are in, measured and framed again, unless the view has been moved by then.
  if (early) void document.fonts.ready.then(() => {
    if (fitted?.early) useStore.getState().refitNetwork()
  })
}

/**
 * A pick made inside before the hall knew where it stands (a link opened
 * there, or a reload): framed by `framePlaced()` once the hall puts it on the floor,
 * which it does in its first frames. One still unplaced after that (a truck still on
 * the road) is let go, so the view does not jump to it when it turns up much later.
 */
let unplaced: { key: string; frames: number } | null = null
const PLACED_WITHIN = 30

/** Run by the hall each frame: frames the pick that was waiting for its place, once it has one, as centring would. */
export function framePlaced() {
  if (!unplaced) return
  if (!indoorSpots.has(unplaced.key)) {
    if (++unplaced.frames >= PLACED_WITHIN) unplaced = null
    return
  }
  const { selection, inside, focusSelection } = useStore.getState()
  const still = inside && selection && spotKey(selection) === unplaced.key
  unplaced = null
  if (still) focusSelection()
}

/** What is followed inside a hall once the hall has placed it: let go when the hall no longer does. */
let followPlaced: string | null = null

/** What the camera follows from now, none placed by a hall yet. */
function followOnly(ref: Ref | null) {
  cam.follow = ref
  followPlaced = null
}

/**
 * Run by the rig each frame: the goal moves with what is followed, in the yard where the world has it,
 * inside a hall where the hall has it, framed where picks are (clear of the panels, or above the open
 * sheet). Inside, one the hall stops showing (a truck gone out of its door) is let go, so the view does
 * not stay parked while it says it follows.
 */
export function trackFollow() {
  const ref = cam.follow
  if (!ref) {
    followPlaced = null
    return
  }
  const key = spotKey(ref)
  const spot = cam.bounds ? indoorSpots.get(key) : undefined
  if (cam.bounds && !spot) {
    if (followPlaced !== key) return
    followOnly(null)
    useStore.setState({ follow: false })
    return
  }
  // It may have gone to another storey, or to another place's.
  const floor = spot ? null : (domain().storeys?.on(ref) ?? null)
  if (floor !== null && floorShown(domain().siteOf(ref)!) !== floor) useStore.setState(floorsFor(ref))
  if (spot) followPlaced = key
  else if (!domain().poseOf(ref, pose)) return
  const [dx, dz] = holdAt(cam.hold)
  cam.gx = (spot ? INDOOR.x + spot.x : pose.x) + dx
  cam.gz = (spot ? INDOOR.z + spot.z : pose.z) + dz
}

interface View {
  x: number
  z: number
  zoom: number
  az: number
  hold: Hold
  /** Framed whole (a site's home), and not moved since. */
  whole?: boolean
}

/**
 * The panels drawn over a hall that the hall is framed for as they are drawn, as last measured (px of the layout,
 * a phone's own px): the banner that leads out (its site's own), and on a desktop the camera controls' column and
 * the right-hand card.
 */
const drawn: { banner: { id: string; w: number; h: number } | null; tools?: { w: number; h: number }; card?: { w: number; h: number } } = { banner: null }

/**
 * The view as last framed whole (a hall, or a site's home in the yard), to tell whether it has been moved since: the
 * point held in the middle of the room the panels leave, which a phone's sheet opening or closing keeps, the zoom and
 * the heading.
 */
let framedWhole: { x: number; z: number; zoom: number; az: number } | null = null

/** The point the view's goal holds in the middle of the room the panels leave. */
function heldPoint(): [number, number] {
  const [dx, dz] = holdAt(cam.hold)
  return [cam.gx - dx, cam.gz - dz]
}

/** A site's hall, framed whole clear of the panels drawn over it: as last measured, else as large as they are taken to be. */
function frameHall(id: string) {
  return hallFrame(domain().interior!.hall(id), {
    banner: drawn.banner?.id === id ? drawn.banner : undefined,
    tools: drawn.tools,
    card: drawn.card,
  })
}

/** Takes the view as framed now as the one framed whole. */
const markWhole = () => {
  const [x, z] = heldPoint()
  framedWhole = { x, z, zoom: cam.gzoom, az: cam.gaz }
}

/** Whether the view is still as last framed whole: nobody has moved, zoomed or turned it since. */
function asWhole() {
  if (!framedWhole) return false
  const [x, z] = heldPoint()
  return [x - framedWhole.x, z - framedWhole.z, cam.gzoom - framedWhole.zoom, cam.gaz - framedWhole.az].every((d) => Math.abs(d) < 1e-6)
}

/**
 * The point held in the middle of the room the panels leave when the pick was last framed there, to tell whether the
 * view has been moved off it since: a phone turned or a window resized frames the pick again only if not. Turning
 * the view goes about that point, and the sheet opening or closing keeps it, so neither counts as a move.
 */
let framedPick: { x: number; z: number } | null = null

/** Frames a pick at (x, z) as `frameAt` does, and takes that view as the one the pick was framed in. */
function framePick(x: number, z: number, zoom?: number, want: () => Hold = wantHold) {
  frameAt(x, z, zoom, undefined, want)
  const [hx, hz] = heldPoint()
  framedPick = { x: hx, z: hz }
}

/** Whether the view is still where the pick was last framed: nobody has moved it off the pick since. */
function asPicked() {
  if (!framedPick) return false
  const [x, z] = heldPoint()
  return Math.abs(x - framedPick.x) < 1e-6 && Math.abs(z - framedPick.z) < 1e-6
}

/**
 * A panel the hall is framed for was measured anew: the hall shown is framed again for it, unless the view has been
 * moved since it was framed, or a pick or what the camera follows holds it; at once where it has just been drawn
 * with the hall (`fresh`), before anything of it is seen.
 */
function panelChanged(fresh: boolean) {
  const { inside, selection } = useStore.getState()
  if (!inside) return
  if (!asWhole() || selection || cam.follow || blank()) return
  const f = frameHall(inside)
  if (cam.bounds) cam.bounds.zoomMin = Math.min(cam.bounds.zoomMin, f.zoom * 0.6)
  frameAt(f.x, f.z, f.zoom, f.az)
  if (fresh) Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz })
  markWhole()
}

const sameSize = (a: { w: number; h: number } | undefined | null, w: number, h: number) => !!a && Math.abs(a.w - w) < 0.5 && Math.abs(a.h - h) < 0.5

/**
 * Inside a hall, the banner that leads back out as drawn (its width with the site's name in the language shown, and
 * its height, in px of the layout): the hall is framed clear of it, again as it changes (another language, the fonts
 * coming in), as `panelChanged` says.
 */
export function bannerMeasured(id: string, w: number, h: number, fresh = false) {
  if (useStore.getState().inside !== id || !(w > 0 && h > 0)) return
  if (drawn.banner?.id === id && sameSize(drawn.banner, w, h)) return
  drawn.banner = { id, w, h }
  panelChanged(fresh)
}

/**
 * On a desktop, the camera controls' column or the right-hand card as drawn (px of the layout): a hall is framed clear
 * of them, again as they change (fewer tools in a shorter room, another card), as `panelChanged` says.
 */
export function deskMeasured(part: 'tools' | 'card', w: number, h: number, fresh = false) {
  if (inPhoneLayout() || !(w > 0 && h > 0) || sameSize(drawn[part], w, h)) return
  drawn[part] = { w, h }
  panelChanged(fresh)
}

/** Where the yard camera was when a building was entered, to return to on the way out. */
let outdoors: View | null = null

/** A site's home view, on this screen, framed for the collapsed sheet on a phone. */
function homeOf(id: string): View {
  const f = siteFrame(domain().place(id), (lens) => domain().framing?.(id, lens) ?? [], !!domain().storeys?.of(id).length)
  return { ...f, hold: restHold(), whole: true }
}

/** Puts the camera back out in the yard; `bare` when nothing stays picked, so a phone's sheet collapses on the way out. */
function leaveHall(bare = false) {
  cam.bounds = null
  framedWhole = null
  followOnly(null)
  unplaced = null
  // Stepped in while the window had no size: the way out is the site's home, once there is a size for it. A home
  // nobody had moved is framed again for the window as it is now (a phone turned inside, a window resized).
  const kept = outdoors && [outdoors.x, outdoors.z, outdoors.zoom].every(Number.isFinite) ? outdoors : null
  const back = kept && (!kept.whole || blank()) ? kept : blank() ? null : homeOf(useStore.getState().activeSite)
  outdoors = null
  if (!back) return
  cam.gx = back.x
  cam.gz = back.z
  cam.gzoom = back.zoom
  cam.gaz = back.az
  cam.hold = back.hold
  // The yard comes back with the hold the sheet will have: none if it collapsed inside or collapses now.
  if (bare) shiftTo(restHold())
  else settle()
  if (back.whole) markWhole()
  cam.x = cam.gx
  cam.z = cam.gz
  cam.zoom = cam.gzoom
  cam.az = cam.gaz
}
/** Heads for a site's home view, on this screen. */
function flyHome(id: string) {
  if (blank()) return
  const f = homeOf(id)
  flyFramed(f.x, f.z, f.zoom, f.az)
  markWhole()
}

const same = (a: Ref | null, b: Ref | null) => a?.kind === b?.kind && a?.id === b?.id

/** The storey shown of a place: the one chosen, else the one it opens at; null for the whole building, as the network shows them all. */
export function floorShown(site: string): string | null {
  const { overview, floors } = useStore.getState()
  if (overview) return null
  return Object.hasOwn(floors, site) ? floors[site] : (domain().storeys?.opens(site) ?? null)
}
/** The same as React state. */
export const useFloorShown = (site: string) => useStore(() => floorShown(site))

/** What shows the storey a pick is on, where another one is shown. */
function floorsFor(ref: Ref): Partial<UIState> {
  const site = domain().siteOf(ref)
  const floor = domain().storeys?.on(ref) ?? null
  if (site === undefined || floor === null) return {}
  const { floors } = useStore.getState()
  return floors[site] === floor ? {} : { floors: { ...floors, [site]: floor } }
}

/** Zoom used when the camera closes in on a single object. */
const focusZoom = (ref: Ref) => domain().zoomOf?.(ref) ?? domain().kinds[ref.kind]?.focusZoom ?? 30

export const useStore = create<UIState>((set, get) => ({
  activeSite: hasDomain() ? domain().places[0] : '',
  overview: false,
  selection: null,
  hover: null,
  follow: false,
  tab: '',
  speed: 1,
  mapOpen: readFlag('lindworm.map'),
  projection: readFlag('lindworm.isometric') ? 'isometric' : 'perspective',
  lang: getLang(),
  theme: initialTheme(),
  floors: {},
  hidden: [],
  only: null,
  onSite: false,
  inside: null,
  veil: false,
  tier: 'high',
  graphics: 'ok',
  help: false,
  cardFocus: 0,
  tour: false,
  replay: null,
  whatIf: false,
  sunStudy: false,
  busy: false,
  sheet: false,
  toasts: [],
  tick: 0,

  select: (ref, fly = true) => {
    unplaced = null
    framedPick = null
    if (!ref) {
      followOnly(null)
      set({ selection: null, follow: false })
      return
    }
    if (isSite(ref)) {
      get().goToSite(ref.id)
      return
    }
    const site = domain().siteOf(ref)
    const inside = get().inside
    if (inside) {
      // Something the hall shows is picked without leaving it; anything else (another site's, a pallet
      // or container out in this yard, or a truck of this site on the road or at the gate) means stepping out to it.
      if (site === inside && domain().interior?.shows(ref)) {
        followOnly(null)
        set({ selection: ref, follow: false, whatIf: false, sunStudy: false, busy: false })
        // The pick is brought into view as soon as the hall knows where it stands, as in the yard:
        // clear of the panels, or on a phone above the sheet that opens on it.
        if (fly) {
          const spot = indoorSpots.get(spotKey(ref))
          if (!spot) unplaced = { key: spotKey(ref), frames: 0 }
          else framePick(INDOOR.x + spot.x, INDOOR.z + spot.z, undefined, pickHold)
        }
        return
      }
      leaveHall()
      set({ inside: null })
    }
    const follow = !!domain().kinds[ref.kind]?.follows && domain().isMoving(ref)
    followOnly(follow ? ref : null)
    // What is picked is drawn, though its kind was left out.
    const hidden = get().hidden.includes(ref.kind) ? { hidden: get().hidden.filter((kind) => kind !== ref.kind) } : {}
    set({ selection: ref, follow, overview: false, whatIf: false, sunStudy: false, busy: false, ...hidden, ...floorsFor(ref), ...(site ? { activeSite: site } : {}) })
    if (fly && domain().poseOf(ref, pose)) {
      // Glide over at the current zoom, clear of the panels or above the sheet the pick opens; only move in when the view is far out.
      const near = focusZoom(ref)
      framePick(pose.x, pose.z, cam.gzoom < Math.min(13, near * 0.68) ? Math.min(19, near) : undefined, pickHold)
    }
  },

  setHover: (ref) => {
    if (!same(get().hover, ref)) set({ hover: ref })
  },

  goToSite: (id) => {
    if (!hasPlace(id)) return
    if (get().inside) {
      leaveHall()
      set({ inside: null })
    }
    followOnly(null)
    // Nothing picked any more: a phone's open sheet then holds the view without room for a pill.
    set({ activeSite: id, overview: false, selection: null, follow: false })
    flyHome(id)
  },

  setActiveSite: (id) => {
    if (get().activeSite !== id) set({ activeSite: id })
  },

  goOverview: () => {
    if (get().inside) {
      leaveHall()
      set({ inside: null })
    }
    followOnly(null)
    set({ overview: true, selection: null, follow: false })
    frameNetwork()
  },

  goHome: () => {
    const { inside } = get()
    if (!inside) return get().goToSite(get().activeSite)
    // Inside, the hall as it was stepped into, the pick kept.
    followOnly(null)
    set({ follow: false })
    const f = frameHall(inside)
    frameAt(f.x, f.z, f.zoom, f.az)
    markWhole()
  },

  setTab: (tab, only = null) => set({ tab, only, onSite: false }),
  showSite: (onSite) => set({ onSite }),

  hide: (kinds) => {
    const { selection } = get()
    const hidden = [...new Set(kinds)].filter((kind) => domain().hides?.includes(kind))
    set({ hidden, hover: null, ...(selection && hidden.includes(selection.kind) ? { selection: null, follow: false } : {}) })
    if (cam.follow && hidden.includes(cam.follow.kind)) followOnly(null)
  },

  setSpeed: (speed) => set({ speed }),

  toggleMap: () => {
    const mapOpen = !get().mapOpen
    writeFlag('lindworm.map', mapOpen)
    set({ mapOpen })
    // The network's cards make room for the desktop's map, and take back what it leaves.
    if (get().overview && !cam.follow && !inPhoneLayout()) frameNetwork(true)
  },

  toggleFollow: () => {
    const { follow, selection } = get()
    // The rig follows it where the world has it, or inside a hall where the hall has it.
    followOnly(!follow && selection ? selection : null)
    // Let go, the view is still on it, where it has got to: framed there, as a pick is, until it is moved off it
    // (a drag that lets go pans it next).
    if (follow && selection) {
      const [x, z] = heldPoint()
      framedPick = { x, z }
    }
    set({ follow: !follow })
  },

  toggleProjection: () => get().setProjection(get().projection === 'perspective' ? 'isometric' : 'perspective'),

  setProjection: (projection) => {
    writeFlag('lindworm.isometric', projection === 'isometric')
    // Framing reads the lens at once, before the rig takes it; a view nobody moved is framed again for it.
    cam.perspective = projection === 'perspective'
    set({ projection })
    if (!noRoom() && !cam.follow && !get().selection) {
      if (get().overview) get().refitNetwork()
      else if (asWhole()) get().reframe()
    }
  },

  setTheme: (theme) => {
    try {
      localStorage.setItem('lindworm.theme', theme)
    } catch {
      // private mode: the preference just does not persist
    }
    set({ theme })
  },

  enterSite: (id, now = false) => {
    if (!has('interior') || !hasPlace(id) || !domain().interior?.has(id) || get().inside === id || get().veil) return
    const go = () => {
      const { inside, activeSite, overview } = get()
      // A yard that waits to be framed is not the yard as it was.
      const stale = waiting
      const none = blank()
      // The way back: the yard as it was if it was this site's, else this site's home, outside the door it is left
      // by; from another site's hall, this site's home too, once the window has a size to frame it for.
      outdoors = !stale && !inside && activeSite === id && !overview ? { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, hold: cam.hold, whole: asWhole() } : none ? null : homeOf(id)
      const f = frameHall(id)
      const b = domain().interior!.hall(id).bounds
      followOnly(null)
      cam.bounds = { x0: INDOOR.x + b.x0, x1: INDOOR.x + b.x1, z0: INDOOR.z + b.z0, z1: INDOOR.z + b.z1, zoomMin: f.zoom * 0.6 }
      cam.gaz = cam.az = f.az
      cam.gzoom = cam.zoom = f.zoom
      // The hall is framed for the collapsed sheet, which stepping in collapses; nothing is selected on the way in.
      cam.hold = restHold()
      const [dx, dz] = holdAt(cam.hold)
      cam.gx = cam.x = f.x + dx
      cam.gz = cam.z = f.z + dz
      markWhole()
      set({ inside: id, activeSite: id, overview: false, selection: null, hover: null, follow: false, veil: false, sunStudy: false, busy: false })
    }
    if (now) {
      set({ tour: false })
      return go()
    }
    // Draw the curtain, change the set behind it, open again.
    set({ veil: true, tour: false })
    setTimeout(go, 240)
  },

  exitSite: () => {
    if (!get().inside || get().veil) return
    set({ veil: true })
    setTimeout(() => {
      leaveHall(true)
      set({ inside: null, selection: null, hover: null, follow: false, veil: false })
    }, 240)
  },

  showFloor: (id, floor) => {
    const { of, on } = domain().storeys ?? {}
    if (!hasPlace(id) || !of?.(id).length || (floor !== null && !of(id).some((f) => f.id === floor))) return
    const { selection, floors, overview } = get()
    if (selection && domain().siteOf(selection) === id && floor !== null && on!(selection) !== floor) get().select(null)
    // The network shows whole buildings: one storey is a view of its place.
    const home = overview || get().activeSite !== id || (!cam.follow && !get().selection && asWhole())
    set({ floors: { ...floors, [id]: floor }, overview: false })
    // Framed for itself, unless the reader has a view of their own.
    if (home) get().goToSite(id)
  },

  recoverScene: () => {
    if (get().inside) {
      leaveHall(true)
      set({ inside: null, selection: null, hover: null, follow: false })
    }
    set({ graphics: 'ok', veil: false })
  },

  setTour: (tour) => {
    if (tour && !has('tour')) return
    if (get().tour !== tour) set({ tour })
  },

  setWhatIf: (whatIf) => {
    if (whatIf && (!has('whatIf') || !domain().projector || get().replay)) return
    if (get().whatIf === whatIf) return
    // The card takes the place of the pick's.
    if (whatIf) get().select(null)
    set({ whatIf, sunStudy: false, busy: false })
    if (whatIf && inPhoneLayout()) get().setSheet(true)
  },

  setSunStudy: (sunStudy) => {
    if (sunStudy && (!has('sun') || !domain().sun || get().inside)) return
    if (get().sunStudy === sunStudy) return
    if (sunStudy) get().select(null)
    set({ sunStudy, whatIf: false, busy: false })
    if (sunStudy && inPhoneLayout()) get().setSheet(true)
  },

  setBusy: (busy) => {
    if (busy && (!has('busy') || !has('replay') || !domain().recording.tracks || get().inside)) return
    if (get().busy === busy) return
    if (busy) get().select(null)
    set({ busy, whatIf: false, sunStudy: false })
    if (busy && inPhoneLayout()) get().setSheet(true)
  },

  setSheet: (sheet) => {
    if (get().sheet === sheet) return
    set({ sheet })
    // On a phone what is in view moves up above the opened sheet, and back down after; the
    // network is framed again whole for the room it leaves.
    if (get().overview && !cam.follow) frameNetwork(true)
    else settle()
  },

  settleSheet: () => settle(),

  refitNetwork: () => {
    // A window with no size is framed again, as it is drawn then, once it has one (`reframe`).
    if (noRoom()) return
    if (get().overview && !get().inside && !cam.follow && asFitted()) frameNetwork(true)
  },

  reframe: () => {
    if (noRoom()) return
    const { selection, inside, overview, activeSite } = get()
    // A view that waited for the window to have a size is framed whole for what it shows, at once: none of
    // it has been seen; a pick at the zoom it asked for. Else what is picked, or what was in view, is framed
    // again for the room left: a pick nobody has moved the view off since it was framed, clear of the panels as they
    // now stand; a hall or a site's home still as it was framed whole, whatever the sheet did since, whole again for
    // the room it has now (a phone turned, which also moves its sheet between the foot and the side); a view the
    // reader moved, off a pick too, keeps the point in the middle of the room. Kept or framed whole, a view that would
    // leave the pick out of the room it has now (a phone turned shows more of the ground about that point) frames it, unless
    // the reader had left it behind before.
    const whole = waiting
    const zoom = whole ? askedZoom : undefined
    waiting = false
    askedZoom = undefined
    // A hall framed smaller for a smaller window may be zoomed out as far again.
    if (inside && cam.bounds) cam.bounds.zoomMin = Math.min(cam.bounds.zoomMin, frameHall(inside).zoom * 0.6)
    const at = spotOf(selection, inside)
    if (cam.follow) {
      settle()
      if (zoom !== undefined) cam.gzoom = zoom
      // Where the rig would take it: what is followed, at once.
      if (whole) trackFollow()
    } else if (overview) frameNetwork(!whole)
    else if (at && (whole || asPicked())) framePick(at.x, at.z, zoom)
    else {
      if (!whole && !asWhole()) settle()
      else if (inside) {
        const f = frameHall(inside)
        frameAt(f.x, f.z, f.zoom, f.az)
        markWhole()
      } else flyHome(activeSite)
      if (at && selection && leftBehind !== spotKey(selection) && !inRoom(at.x, at.z, get().sheet, pillAbove(heightOf(selection)))) framePick(at.x, at.z)
    }
    if (whole) Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz })
  },

  toast: (text, tone = 'red', sticky = false) => {
    const id = ++toastId
    // Saying the same thing twice in a row adds nothing; the last few passing ones are kept, and every sticky one.
    set((s) => {
      const others = s.toasts.filter((x) => x.text !== text)
      const passing = others.filter((x) => !x.sticky).slice(-2)
      return { toasts: [...others.filter((x) => x.sticky), ...passing, { id, text, tone, ...(sticky ? { sticky } : {}) }] }
    })
    if (!sticky) setTimeout(() => get().dismissToast(id), 4200)
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),

  setLang: (lang) => {
    if (!isLang(lang)) return
    const changed = lang !== get().lang
    applyLang(lang)
    // Bumping the heartbeat re-words every panel that follows the world.
    set((s) => ({ lang, tick: s.tick + 1 }))
    // The sites' cards are as wide as their words in the language now.
    if (changed) get().refitNetwork()
  },

  focusSelection: () => {
    const { selection, activeSite, inside } = get()
    if (inside) {
      // The pick where the hall knows it, else the hall, in the middle of the room the panels leave.
      const spot = selection ? indoorSpots.get(spotKey(selection)) : undefined
      if (spot) framePick(INDOOR.x + spot.x, INDOOR.z + spot.z)
      else frameAt(INDOOR.x, INDOOR.z + 3)
      return
    }
    if (selection && domain().poseOf(selection, pose)) framePick(pose.x, pose.z, Math.max(cam.gzoom, focusZoom(selection)))
    else flyHome(activeSite)
  },

  bump: () => set((s) => ({ tick: s.tick + 1 })),
}))

// Framing reads the lens chosen before the rig takes it (CameraRig), as the first view is framed.
cam.perspective = useStore.getState().projection === 'perspective'

/** Starts the view on the first place there is, with nothing picked: as a domain becomes the one shown, and once its places are settled. */
export function openFirst() {
  const { places, place, tabs } = domain()
  useStore.setState({ activeSite: places[0] ?? '', tab: tabs(places)[0]?.key ?? '', selection: null, hover: null, follow: false, floors: {}, hidden: [], only: null, inside: null, whatIf: false, sunStudy: false, busy: false })
  if (!places.length) return
  const home = place(places[0])
  // Opens a touch wide, and settles in.
  Object.assign(cam, { gx: home.origin[0] + home.focus[0], gz: home.origin[1] + home.focus[1], gzoom: home.zoom, gaz: HOME_AZIMUTH + (home.turn ?? 0) })
  Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom * 0.84, az: cam.gaz })
}

// Another domain: its first place, and what leaves its world takes its pick with it.
onDomain((next) => {
  openFirst()
  next.onGone((ref) => {
    if (domain() !== next) return
    const { selection, hover } = useStore.getState()
    if (same(selection, ref)) useStore.getState().select(null)
    if (same(hover, ref)) useStore.getState().setHover(null)
  })
})

/**
 * Opens on the view a link describes (`parseView`), before the first paint, so a link into a hall never shows the
 * yard first. Without a site or the network asked for, the first site: the camera starts on its desktop home,
 * which allows for the desktop's right-hand card; a phone, or a desktop without the card, frames it its own way.
 */
export function openView(view: ViewState) {
  const s = useStore.getState()
  cam.hold = restHold()
  if (view.lang) s.setLang(view.lang)
  if (view.theme) s.setTheme(view.theme)
  if (view.lens) s.setProjection(view.lens)
  if (view.tab) s.setTab(view.tab)
  if (view.hide) s.hide(view.hide)
  if (view.network) s.goOverview()
  else if (view.site) s.goToSite(view.site)
  else if (inPhoneLayout() || !has('detail') || (s.activeSite && domain().place(s.activeSite).fits)) s.goToSite(s.activeSite)
  if (view.floor !== undefined) s.showFloor(useStore.getState().activeSite, view.floor === 'all' ? null : view.floor)
  // A view worked out for the room there is starts there, a touch wide, as one set by hand does.
  if (!view.network && s.activeSite && domain().place(useStore.getState().activeSite).fits && !blank()) Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom * 0.84, az: cam.gaz })
  if (view.inside) s.enterSite(view.inside, true)
  if (view.tour) s.setTour(true)
}

/**
 * On a phone, where the KPI strip's foot is as drawn (its labels may wrap): what makes way for the open sheet and
 * what is lifted above it go by it. The network is framed again for the room under the strip, and a hall as for its
 * other panels (`panelChanged`); elsewhere the view takes the lift it now asks for.
 */
export function stripMeasured(foot: number) {
  if (!measureStrip(foot)) return
  const s = useStore.getState()
  if (s.overview) s.refitNetwork()
  else {
    if (s.inside) panelChanged(false)
    s.settleSheet()
    // A site's home nobody moved is framed again under the strip as it now stands.
    if (!s.inside && !s.selection && !cam.follow && asWhole()) flyHome(s.activeSite)
  }
  // The strip's own query is read again on the next beat.
  s.bump()
}

/** Subscribes a component to the simulation heartbeat. */
export const useTick = () => useStore((s) => s.tick)

/** Subscribes a component that has wording but no live data to the language. */
export const useLang = () => useStore((s) => s.lang)
