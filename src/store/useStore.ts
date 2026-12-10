import { create } from 'zustand'
import { has, type Theme } from '../app/config'
import { inPhoneLayout } from '../app/layout'
import { getLang, isLang, setLang as applyLang, type Lang } from '../i18n'
import { SITES, SITE_ORDER, hasSite } from '../data/sites'
import { HOME_AZIMUTH, INDOOR, cam, flyTo, liftAt, overviewFrame, panelShift, sheetLift, siteFrame } from '../scene/camera'
import { HALLS } from '../scene/interior/plan'
import { indoorSpots, spotKey } from '../scene/interior/spots'
import type { Quality } from '../scene/quality'
import { isMoving, poseOf, siteOf, type Pose } from '../sim/view'
import { world } from '../sim/world'
import type { EntityRef, SiteId } from '../types'

export type OpsTab = 'docks' | 'forklifts' | 'trucks' | 'timeline'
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
  activeSite: SiteId
  overview: boolean
  selection: EntityRef | null
  hover: EntityRef | null
  follow: boolean
  tab: OpsTab
  speed: SimSpeed
  mapOpen: boolean
  projection: Projection
  lang: Lang
  theme: Theme
  /** The building whose interior is on screen, or null out in the yard. */
  inside: SiteId | null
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
  /** On a phone: the bottom sheet is open rather than collapsed. */
  sheet: boolean
  toasts: Toast[]
  /** Bumped a few times a second so panels re-read the live simulation. */
  tick: number
  select: (ref: EntityRef | null, fly?: boolean) => void
  setHover: (ref: EntityRef | null) => void
  goToSite: (id: SiteId) => void
  setActiveSite: (id: SiteId) => void
  goOverview: () => void
  goHome: () => void
  setTab: (tab: OpsTab) => void
  setSpeed: (speed: SimSpeed) => void
  toggleMap: () => void
  toggleProjection: () => void
  setLang: (lang: Lang) => void
  setTheme: (theme: Theme) => void
  setProjection: (projection: Projection) => void
  enterSite: (id: SiteId) => void
  exitSite: () => void
  /** After the scene failed: graphics marked fine again, and out of any building at once, since its hall may be what failed. */
  recoverScene: () => void
  setTour: (tour: boolean) => void
  setSheet: (open: boolean) => void
  /** The layout changed under the view: it takes the lift the sheet asks for now (none on a desktop). */
  settleSheet: () => void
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
    const saved = localStorage.getItem('waretrack.theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // no storage: fall through to the system preference
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

let toastId = 0

const onPhone = () => inPhoneLayout()

/**
 * On a phone, the lift above the open sheet that the camera's goal holds (`sheetLift()`
 * when it was put in; 0 for none). It is taken out at the zoom and heading the view
 * has then, so after a pinch or a turn collapsing the sheet still moves what was in
 * view above it to the middle, wherever the reader has panned.
 */
let lift = 0

/** The lift the camera's goal holds, for the rig. */
export const heldLift = () => lift

/** Moves the goal from the lift it holds to the one the sheet asks for now; a followed truck is framed by the rig. */
function settleLift() {
  const want = useStore.getState().sheet ? sheetLift() : 0
  if (!cam.follow) {
    const [ax, az] = liftAt(lift)
    const [bx, bz] = liftAt(want)
    flyTo(cam.gx + bx - ax, cam.gz + bz - az)
  }
  lift = want
}

/** Flies to a view framed for the collapsed sheet, moved up above the sheet if it is open. */
function flyFramed(x: number, z: number, zoom?: number, az?: number) {
  flyTo(x, z, zoom, az)
  lift = 0
  settleLift()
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

/** Where the yard camera was when a building was entered, to return to on the way out. */
let outdoors: { x: number; z: number; zoom: number; az: number; lift: number } | null = null

/** Puts the camera back out in the yard; `bare` when nothing stays picked, so a phone's sheet collapses on the way out. */
function leaveHall(bare = false) {
  cam.bounds = null
  unplaced = null
  if (!outdoors) return
  cam.gx = outdoors.x
  cam.gz = outdoors.z
  cam.gzoom = outdoors.zoom
  cam.gaz = outdoors.az
  lift = outdoors.lift
  outdoors = null
  // The yard comes back with the lift the sheet will have: none if it collapsed inside or collapses now.
  if (bare) {
    const [ax, az] = liftAt(lift)
    cam.gx -= ax
    cam.gz -= az
    lift = 0
  } else settleLift()
  cam.x = cam.gx
  cam.z = cam.gz
  cam.zoom = cam.gzoom
  cam.az = cam.gaz
}
/** Heads for a site's home view, on this screen. */
function flyHome(id: SiteId) {
  const f = siteFrame(
    SITES[id],
    world.docks.filter((d) => d.siteId === id),
    world.chargers.filter((c) => c.siteId === id),
  )
  flyFramed(f.x, f.z, f.zoom, f.az)
}

const same = (a: EntityRef | null, b: EntityRef | null) => a?.kind === b?.kind && a?.id === b?.id

/** Zoom used when the camera closes in on a single object. */
const FOCUS_ZOOM: Record<EntityRef['kind'], number> = { site: 0, truck: 30, forklift: 34, pallet: 36, dock: 30, charger: 36, container: 30 }

export const useStore = create<UIState>((set, get) => ({
  activeSite: 'WH-01',
  overview: false,
  selection: null,
  hover: null,
  follow: false,
  tab: 'docks',
  speed: 1,
  mapOpen: readFlag('waretrack.map'),
  projection: readFlag('waretrack.isometric') ? 'isometric' : 'perspective',
  lang: getLang(),
  theme: initialTheme(),
  inside: null,
  veil: false,
  tier: 'high',
  graphics: 'ok',
  help: false,
  cardFocus: 0,
  tour: false,
  sheet: false,
  toasts: [],
  tick: 0,

  select: (ref, fly = true) => {
    unplaced = null
    if (!ref) {
      cam.follow = null
      set({ selection: null, follow: false })
      return
    }
    if (ref.kind === 'site') {
      get().goToSite(ref.id as SiteId)
      return
    }
    const site = siteOf(ref)
    const inside = get().inside
    if (inside) {
      // Something in this building is looked at from where we stand; anything else means stepping out.
      if (site === inside) {
        set({ selection: ref, follow: false })
        // The pick is brought into view as soon as the hall knows where it stands, as in the yard:
        // clear of the panels, or on a phone above the sheet that opens on it.
        if (fly) {
          const spot = indoorSpots.get(spotKey(ref))
          if (!spot) unplaced = { key: spotKey(ref), frames: 0 }
          else if (onPhone()) {
            lift = sheetLift()
            const [dx, dz] = liftAt(lift)
            flyTo(INDOOR.x + spot.x + dx, INDOOR.z + spot.z + dz)
          } else {
            const [dx, dz] = panelShift(undefined, true)
            flyTo(INDOOR.x + spot.x + dx, INDOOR.z + spot.z + dz)
            lift = 0
          }
        }
        return
      }
      leaveHall()
      set({ inside: null })
    }
    const follow = ref.kind === 'truck' && isMoving(ref)
    cam.follow = follow ? ref : null
    set({ selection: ref, follow, overview: false, ...(site ? { activeSite: site } : {}) })
    if (fly && poseOf(ref, pose)) {
      // Glide over at the current zoom; only move in when the view is far out.
      const zoom = cam.gzoom < 13 ? 19 : undefined
      const [dx, dz] = panelShift(zoom)
      flyTo(pose.x + dx, pose.z + dz, zoom)
      // On a phone that shift is the lift for the sheet the selection opens.
      lift = sheetLift()
    }
  },

  setHover: (ref) => {
    if (!same(get().hover, ref)) set({ hover: ref })
  },

  goToSite: (id) => {
    if (!hasSite(id)) return
    if (get().inside) {
      leaveHall()
      set({ inside: null })
    }
    cam.follow = null
    flyHome(id)
    set({ activeSite: id, overview: false, selection: null, follow: false })
  },

  setActiveSite: (id) => {
    if (get().activeSite !== id) set({ activeSite: id })
  },

  goOverview: () => {
    if (get().inside) {
      leaveHall()
      set({ inside: null })
    }
    cam.follow = null
    const frame = overviewFrame(SITE_ORDER.map((id) => SITES[id]))
    flyFramed(frame.x, frame.z, frame.zoom, frame.az)
    set({ overview: true, selection: null, follow: false })
  },

  goHome: () => get().goToSite(get().activeSite),

  setTab: (tab) => set({ tab }),

  setSpeed: (speed) => set({ speed }),

  toggleMap: () => {
    const mapOpen = !get().mapOpen
    writeFlag('waretrack.map', mapOpen)
    set({ mapOpen })
  },

  toggleFollow: () => {
    const { follow, selection } = get()
    // Indoors the camera stays with the hall.
    if (get().inside) return
    cam.follow = !follow && selection ? selection : null
    set({ follow: !follow })
  },

  toggleProjection: () => get().setProjection(get().projection === 'perspective' ? 'isometric' : 'perspective'),

  setProjection: (projection) => {
    writeFlag('waretrack.isometric', projection === 'isometric')
    set({ projection })
  },

  setTheme: (theme) => {
    try {
      localStorage.setItem('waretrack.theme', theme)
    } catch {
      // private mode: the preference just does not persist
    }
    set({ theme })
  },

  enterSite: (id) => {
    if (!has('interior') || !hasSite(id) || get().inside === id || get().veil) return
    // Draw the curtain, change the set behind it, open again.
    set({ veil: true, tour: false })
    setTimeout(() => {
      if (!get().inside) outdoors = { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, lift }
      const hall = HALLS[SITES[id].style]
      const zoom = Math.min((1440 * 0.6) / hall.width, (900 * 0.74) / hall.depth)
      cam.follow = null
      // The hall is framed for the collapsed sheet, which stepping in collapses.
      lift = 0
      cam.bounds = { x0: INDOOR.x - hall.width / 2, x1: INDOOR.x + hall.width / 2, z0: INDOOR.z - hall.depth / 2, z1: INDOOR.z + hall.depth / 2 + 12, zoomMin: zoom * 0.6 }
      cam.gaz = cam.az = HOME_AZIMUTH
      cam.gzoom = cam.zoom = zoom
      // Nothing is selected on the way in.
      const [dx, dz] = panelShift(zoom, false)
      cam.gx = cam.x = INDOOR.x + dx
      cam.gz = cam.z = INDOOR.z + 3 + dz
      set({ inside: id, activeSite: id, overview: false, selection: null, hover: null, follow: false, veil: false })
    }, 240)
  },

  exitSite: () => {
    if (!get().inside || get().veil) return
    set({ veil: true })
    setTimeout(() => {
      leaveHall(true)
      set({ inside: null, selection: null, hover: null, follow: false, veil: false })
    }, 240)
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

  setSheet: (sheet) => {
    if (get().sheet === sheet) return
    set({ sheet })
    // On a phone what is in view moves up above the opened sheet, and back down after.
    settleLift()
  },

  settleSheet: () => settleLift(),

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
    applyLang(lang)
    // Bumping the heartbeat re-words every panel that follows the world.
    set((s) => ({ lang, tick: s.tick + 1 }))
  },

  focusSelection: () => {
    const { selection, activeSite } = get()
    if (get().inside) {
      if (onPhone()) {
        // The pick where the hall knows it, else the hall, above the sheet if it is open.
        const spot = selection ? indoorSpots.get(spotKey(selection)) : undefined
        if (spot) flyFramed(INDOOR.x + spot.x, INDOOR.z + spot.z)
        else flyFramed(INDOOR.x, INDOOR.z + 3)
        return
      }
      // The pick where the hall knows it, else the hall, clear of the panels.
      const spot = selection ? indoorSpots.get(spotKey(selection)) : undefined
      const [dx, dz] = panelShift(undefined, !!selection)
      flyTo(INDOOR.x + (spot ? spot.x : 0) + dx, INDOOR.z + (spot ? spot.z : 3) + dz)
      lift = 0
      return
    }
    if (selection && poseOf(selection, pose)) {
      const zoom = Math.max(cam.gzoom, FOCUS_ZOOM[selection.kind])
      if (onPhone()) flyFramed(pose.x, pose.z, zoom)
      else {
        const [dx, dz] = panelShift(zoom)
        flyTo(pose.x + dx, pose.z + dz, zoom)
        lift = 0
      }
    }
    else flyHome(activeSite)
  },

  bump: () => set((s) => ({ tick: s.tick + 1 })),
}))

// A truck that drives off the map takes its selection with it.
world.onTruckGone = (id) => {
  const { selection, hover } = useStore.getState()
  if (selection?.kind === 'truck' && selection.id === id) useStore.getState().select(null)
  if (hover?.kind === 'truck' && hover.id === id) useStore.getState().setHover(null)
}

/** Subscribes a component to the simulation heartbeat. */
export const useTick = () => useStore((s) => s.tick)

/** Subscribes a component that has wording but no live data to the language. */
export const useLang = () => useStore((s) => s.lang)
