import { create } from 'zustand'
import { getLang, setLang as applyLang, type Lang } from '../i18n'
import { SITES } from '../data/sites'
import { HOME_AZIMUTH, OVERVIEW, cam, flyTo, overviewZoom, panelShift } from '../scene/camera'
import { isMoving, poseOf, siteOf, type Pose } from '../sim/view'
import { world } from '../sim/world'
import type { EntityRef, SiteId } from '../types'

export type OpsTab = 'docks' | 'forklifts' | 'trucks'
/** Simulation rate: 0 pauses the world, the camera and panels stay live. */
export type SimSpeed = 0 | 1 | 2 | 4
export type Projection = 'perspective' | 'isometric'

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
    const follow = ref.kind === 'truck' && isMoving(ref)
    cam.follow = follow ? ref : null
    set({ selection: ref, follow, overview: false, ...(site ? { activeSite: site } : {}) })
    if (fly && poseOf(ref, pose)) {
      // Glide over at the current zoom; only move in when the view is far out.
      const zoom = cam.gzoom < 13 ? 19 : undefined
      const [dx, dz] = panelShift(zoom)
      flyTo(pose.x + dx, pose.z + dz, zoom)
    }
  },

  setHover: (ref) => {
    if (!same(get().hover, ref)) set({ hover: ref })
  },

  goToSite: (id) => {
    const s = SITES[id]
    cam.follow = null
    flyTo(s.origin[0] + s.focus[0], s.origin[1] + s.focus[1], s.zoom, HOME_AZIMUTH + (s.turn ?? 0))
    set({ activeSite: id, overview: false, selection: null, follow: false })
  },

  setActiveSite: (id) => {
    if (get().activeSite !== id) set({ activeSite: id })
  },

  goOverview: () => {
    cam.follow = null
    flyTo(OVERVIEW.x, OVERVIEW.z, overviewZoom(), HOME_AZIMUTH)
    set({ overview: true, selection: null, follow: false })
  },

  goHome: () => get().goToSite(get().activeSite),

  setTab: (tab) => set({ tab }),

  setSpeed: (speed) => set({ speed }),

  toggleMap: () => {
    const mapOpen = !get().mapOpen
    try {
      localStorage.setItem('waretrack.map', mapOpen ? '1' : '0')
    } catch {
      // private mode: the preference just does not persist
    }
    set({ mapOpen })
  },

  toggleFollow: () => {
    const { follow, selection } = get()
    cam.follow = !follow && selection ? selection : null
    set({ follow: !follow })
  },

  toggleProjection: () => {
    const projection: Projection = get().projection === 'perspective' ? 'isometric' : 'perspective'
    try {
      localStorage.setItem('waretrack.isometric', projection === 'isometric' ? '1' : '0')
    } catch {
      // private mode: the preference just does not persist
    }
    set({ projection })
  },

  setLang: (lang) => {
    applyLang(lang)
    // Bumping the heartbeat re-words every panel that follows the world.
    set((s) => ({ lang, tick: s.tick + 1 }))
  },

  focusSelection: () => {
    const { selection, activeSite } = get()
    if (selection && poseOf(selection, pose)) {
      const zoom = Math.max(cam.gzoom, FOCUS_ZOOM[selection.kind])
      const [dx, dz] = panelShift(zoom)
      flyTo(pose.x + dx, pose.z + dz, zoom)
    }
    else {
      const s = SITES[activeSite]
      flyTo(s.origin[0] + s.focus[0], s.origin[1] + s.focus[1], s.zoom, HOME_AZIMUTH + (s.turn ?? 0))
    }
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
