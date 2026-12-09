import { create } from 'zustand'
import { has, type Theme } from '../app/config'
import { isPhoneWidth } from '../app/layout'
import { getLang, isLang, setLang as applyLang, type Lang } from '../i18n'
import { SITES, SITE_ORDER, hasSite } from '../data/sites'
import { HOME_AZIMUTH, INDOOR, cam, flyTo, overviewFrame, panelShift, siteFrame } from '../scene/camera'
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

const onPhone = () => isPhoneWidth(window.innerWidth)

/**
 * On a phone, how far the camera's goal stands moved up the screen because the
 * sheet is open over the lower half, so that collapsing it moves the view back
 * down by as much, wherever the reader has panned since.
 */
let sheetLift: [number, number] = [0, 0]

/** The lift an open sheet asks for, at the goal's zoom and heading; none collapsed or on a desktop. */
const liftFor = (open: boolean): [number, number] => (open && onPhone() ? panelShift(undefined, true) : [0, 0])

/** Flies to a view framed for the collapsed sheet, moved up above the sheet if it is open. */
function flyFramed(x: number, z: number, zoom?: number, az?: number) {
  flyTo(x, z, zoom, az)
  sheetLift = liftFor(useStore.getState().sheet)
  cam.gx += sheetLift[0]
  cam.gz += sheetLift[1]
}

/** Where the yard camera was when a building was entered, to return to on the way out. */
let outdoors: { x: number; z: number; zoom: number; az: number; lift: [number, number] } | null = null

/** Puts the camera back out in the yard. */
function leaveHall() {
  cam.bounds = null
  if (!outdoors) return
  cam.gx = cam.x = outdoors.x
  cam.gz = cam.z = outdoors.z
  cam.gzoom = cam.zoom = outdoors.zoom
  cam.gaz = cam.az = outdoors.az
  sheetLift = outdoors.lift
  outdoors = null
}
/** Heads for a site's home view, on this screen. */
function flyHome(id: SiteId) {
  const f = siteFrame(SITES[id], world.docks.filter((d) => d.siteId === id))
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
  tour: false,
  sheet: false,
  toasts: [],
  tick: 0,

  select: (ref, fly = true) => {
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
        // On a phone the pick is brought into view above the sheet that opens on it, where the hall
        // knows where it stands; otherwise the sheet's own lift keeps what is in view above it.
        const spot = fly && onPhone() ? indoorSpots.get(spotKey(ref)) : undefined
        if (spot) {
          sheetLift = liftFor(true)
          flyTo(INDOOR.x + spot.x + sheetLift[0], INDOOR.z + spot.z + sheetLift[1])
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
      sheetLift = onPhone() ? [dx, dz] : [0, 0]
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
      if (!get().inside) outdoors = { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz, lift: sheetLift }
      const hall = HALLS[SITES[id].style]
      const zoom = Math.min((1440 * 0.6) / hall.width, (900 * 0.74) / hall.depth)
      cam.follow = null
      // The hall is framed for the collapsed sheet, which stepping in collapses.
      sheetLift = [0, 0]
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
      leaveHall()
      set({ inside: null, selection: null, hover: null, follow: false, veil: false })
    }, 240)
  },

  recoverScene: () => {
    if (get().inside) {
      leaveHall()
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
    // On a phone what is in view moves up above the opened sheet, and back down after, from
    // wherever the reader has panned; a followed truck is framed by the rig itself.
    const want = liftFor(sheet)
    if (!cam.follow) flyTo(cam.gx + want[0] - sheetLift[0], cam.gz + want[1] - sheetLift[1])
    sheetLift = want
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
      const [dx, dz] = panelShift(undefined, !!selection)
      flyTo(INDOOR.x + dx, INDOOR.z + 3 + dz)
      return
    }
    if (selection && poseOf(selection, pose)) {
      const zoom = Math.max(cam.gzoom, FOCUS_ZOOM[selection.kind])
      if (onPhone()) flyFramed(pose.x, pose.z, zoom)
      else {
        const [dx, dz] = panelShift(zoom)
        flyTo(pose.x + dx, pose.z + dz, zoom)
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
