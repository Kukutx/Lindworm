import { domAnimation, LazyMotion, MotionConfig } from 'framer-motion'
import { useEffect, useLayoutEffect, useState } from 'react'
import { config, has } from './app/config'
import { TOP_BAR, inPhoneLayout, keepsKey, noRoom, resizeFollower, takesText } from './app/layout'
import { formatView, linkedPick, parseView } from './app/urlState'
import { CameraControls } from './components/ui/CameraControls'
import { Credit } from './components/ui/Credit'
import { DetailPanel } from './components/ui/DetailPanel'
import { KpiCards } from './components/ui/KpiCards'
import { FloorSwitch } from './components/ui/FloorSwitch'
import { InsideBanner } from './components/ui/InsideBanner'
import { MiniMap } from './components/ui/MiniMap'
import { OpsPanel } from './components/ui/OpsPanel'
import { PerfStats } from './components/ui/PerfStats'
import { PhoneSheet } from './components/ui/PhoneSheet'
import { ReplayBar } from './components/ui/ReplayBar'
import { SceneGuard } from './components/ui/SceneGuard'
import { ShortcutsHelp } from './components/ui/ShortcutsHelp'
import { Toasts } from './components/ui/Toasts'
import { TopBar } from './components/ui/TopBar'
import { installBridge } from './embed/bridge'
import { domain } from './domain'
import { useMarkLayout, usePhone, useReframeOnLayout, useSideSheet } from './hooks/usePhone'
import { useTour } from './hooks/useTour'
import { useUiScale } from './hooks/useUiScale'
import { panBy, rotateBy, zoomBy } from './scene/camera'
import { useBack } from './hooks/useBack'
import { Scene } from './scene/Scene'
import { stopReplay, toggleReplay } from './store/replay'
import { floorShown, openView, stripMeasured, useStore, viewWaits } from './store/useStore'

/** Keyboard: 1–9 sites, 0 network, arrows pan, PageUp/PageDown storeys, +/− zoom, Q/E turn, H home, F follow, M map, P lens, I inside, T tour, R replay, W what-if, B busy, S sun, Space pause, Esc clear, ? this list. */
function useShortcuts() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (keepsKey(e.target as Element | null, e.key)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const s = useStore.getState()
      const pan = 90
      switch (e.key) {
        case '?':
          useStore.setState({ help: !s.help })
          break
        case 'Escape':
          // First what covers the card, then the selection; with nothing selected, back out of a building, then of the past.
          if (s.whatIf) s.setWhatIf(false)
          else if (s.sunStudy) s.setSunStudy(false)
          else if (s.busy) s.setBusy(false)
          else if (s.selection) s.select(null)
          else if (s.inside) s.exitSite()
          else if (s.replay) stopReplay()
          else s.select(null)
          break
        case ' ':
          // A backend's clock is not ours to stop; a replay's is.
          if ((domain().runtime.live() || domain().runtime.still?.()) && !s.replay) return
          s.setSpeed(s.speed === 0 ? 1 : 0)
          break
        case 'm':
        case 'M':
          if (has('minimap')) s.toggleMap()
          break
        case 'p':
        case 'P':
          s.toggleProjection()
          break
        case 'i':
        case 'I':
          if (s.inside) s.exitSite()
          else if (!s.overview && has('interior')) s.enterSite(s.activeSite)
          break
        case 't':
        case 'T':
          if (has('tour')) s.setTour(!s.tour)
          break
        case 'r':
        case 'R':
          toggleReplay()
          break
        case 'w':
        case 'W':
          s.setWhatIf(!s.whatIf)
          break
        case 'b':
        case 'B':
          s.setBusy(!s.busy)
          break
        case 's':
        case 'S':
          s.setSunStudy(!s.sunStudy)
          break
        case '0':
          s.goOverview()
          break
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
        case '6':
        case '7':
        case '8':
        case '9':
          // The nth site of this deployment, if it has that many.
          if (domain().places[Number(e.key) - 1]) s.goToSite(domain().places[Number(e.key) - 1])
          break
        case '+':
        case '=':
          zoomBy(1.25)
          break
        case '-':
        case '_':
          zoomBy(0.8)
          break
        case 'q':
        case 'Q':
          rotateBy(-Math.PI / 4)
          break
        case 'e':
        case 'E':
          rotateBy(Math.PI / 4)
          break
        case 'h':
        case 'H':
          s.goHome()
          break
        case 'f':
        case 'F':
          if (s.selection && domain().kinds[s.selection.kind]?.follows) s.toggleFollow()
          break
        case 'PageUp':
        case 'PageDown': {
          if (s.overview || s.inside || !stepFloor(e.key === 'PageUp' ? 1 : -1)) return
          break
        }
        case 'ArrowLeft':
          panBy(pan, 0)
          break
        case 'ArrowRight':
          panBy(-pan, 0)
          break
        case 'ArrowUp':
          panBy(0, pan)
          break
        case 'ArrowDown':
          panBy(0, -pan)
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}

/**
 * Links: opens on whatever view the URL describes, then keeps the URL
 * describing the view, so the address bar can always be copied and shared.
 * Applied before the first paint, so a link into a hall never shows the yard first.
 */
function useViewInUrl() {
  useLayoutEffect(() => {
    const view = parseView(location.search)
    openView(view)

    // A linked selection waits until it can be made; until then the URL is left as it came.
    const pick = linkedPick(view.select ?? null, (ref) => !!window.Lindworm?.select(ref))
    let written = location.search
    return useStore.subscribe((state) => {
      if (pick(state)) return
      const next = formatView({ site: state.activeSite, network: state.overview, select: state.selection ?? undefined, tab: state.tab, lens: state.projection, inside: state.inside ?? undefined, floor: linkedFloor(state.activeSite), hide: state.hidden }, location.search)
      if (next === written) return
      written = next
      history.replaceState(history.state, '', location.pathname + next + location.hash)
    })
  }, [])
}

/** Shows the storey over or under the one shown; over the highest, and under the lowest, the whole building. Says whether there are any. */
function stepFloor(by: 1 | -1) {
  const { activeSite, showFloor } = useStore.getState()
  const floors = domain().storeys?.of(activeSite) ?? []
  if (!floors.length) return false
  const at = floors.findIndex((f) => f.id === floorShown(activeSite))
  const next = at < 0 ? (by > 0 ? 0 : floors.length - 1) : at + by
  showFloor(activeSite, floors[next]?.id ?? null)
  return true
}

/** What a link has to say of the storey shown: nothing, where it is the one its place opens at. */
function linkedFloor(site: string) {
  const { storeys } = domain()
  if (!storeys?.of(site).length) return undefined
  const floor = floorShown(site)
  return floor === storeys.opens(site) ? undefined : (floor ?? 'all')
}

export default function App() {
  const scale = useUiScale()
  const phone = usePhone()
  const side = useSideSheet()
  const [ready, setReady] = useState(false)
  const replaying = useStore((s) => s.replay !== null)
  useShortcuts()
  useTour()
  // The bridge first: opening on a linked selection goes through it.
  useLayoutEffect(() => installBridge(), [])
  useViewInUrl()
  useBack()

  // The panels move with the window: once a resize has settled (a phone turned, a window dragged), and at
  // once where the layout changes (the phone's or the desktop's, the sheet at the foot or the side), what is
  // picked, or what was in view, is framed again for the room they leave; at once too when the window has a
  // size again after a view waited for one (an embed hidden, then shown).
  useReframeOnLayout(phone, side)
  useEffect(() => {
    let timer = 0
    const follow = resizeFollower([window.innerWidth, window.innerHeight])
    const settled = () => {
      const asks = follow([window.innerWidth, window.innerHeight], takesText(document.activeElement), inPhoneLayout(), viewWaits())
      if (asks === 'reframe') useStore.getState().reframe()
      else if (asks === 'settle') useStore.getState().settleSheet()
    }
    // Losing its room, or getting it back for a view that waits, is not waited out.
    const resized = () => {
      clearTimeout(timer)
      if (noRoom() || viewWaits()) settled()
      else timer = window.setTimeout(settled, 200)
    }
    window.addEventListener('resize', resized)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', resized)
    }
  }, [])

  // The layout chosen, for the `phone:` styles (index.css), before any panel measures itself or is painted.
  useMarkLayout(phone)

  // On a phone the KPI strip's labels may wrap (a narrow screen, a longer language): what makes way for the
  // open sheet, and what is lifted above it, go by where its foot really is. Measured with the phone's
  // styles, which are marked before any layout effect runs; again when the sheet moves to the side or back,
  // which changes the strip's width.
  useLayoutEffect(() => {
    const strip = phone ? document.querySelector<HTMLElement>('[data-kpi]') : null
    if (!strip || typeof ResizeObserver === 'undefined') return
    const measure = () => stripMeasured(strip.getBoundingClientRect().bottom)
    const watch = new ResizeObserver(measure)
    watch.observe(strip)
    measure()
    return () => watch.disconnect()
  }, [phone, side, replaying])

  // World-space pills live inside the canvas layer; hand them the same scale, in the same frame.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--ui', String(scale))
  }, [scale])

  const theme = useStore((s) => s.theme)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    // A phone browser's own bar takes the page's colour, in either theme.
    const app = getComputedStyle(document.documentElement).getPropertyValue('--color-app').trim()
    // Both of index.html's tags, whichever the system's own scheme picks.
    if (app) for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', app)
  }, [theme])

  // The rendering tier, for the styles that cost a slow device frames (index.css).
  const tier = useStore((s) => s.tier)
  useEffect(() => {
    document.documentElement.dataset.tier = tier
  }, [tier])

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  const veil = useStore((s) => s.veil)
  const inside = useStore((s) => s.inside)
  // Without the top bar the remaining panels move up into its place.
  const lift = has('topbar') ? 0 : TOP_BAR
  const anything = config.ui !== 'none'
  const { Tracker } = domain()

  return (
    // Panels slide and fade in unless the system asks for less motion.
    <LazyMotion features={domAnimation} strict>
    <MotionConfig reducedMotion="user">
    {/* Clipped, not hidden: focus on something out of view, such as the collapsed sheet's rows, cannot scroll the whole app. */}
    <div className="relative h-full w-full overflow-clip bg-app">
      {/* Its own layer: the scene's labels and pills stay under the panels and menus, whatever their z-index. */}
      <div className="isolate absolute inset-0 transition-opacity duration-700" style={{ opacity: ready ? 1 : 0 }}>
        <SceneGuard>
          <Scene />
        </SceneGuard>
      </div>
      {/* Drawn across the scene while it changes between the yard and a building. */}
      <div className="pointer-events-none absolute inset-0 bg-app transition-opacity duration-200" style={{ opacity: veil ? 1 : 0 }} />
      {/* The interface is laid out for 1440 px and scaled to the window; below
          that width the panels restack through container queries. A phone has
          a layout of its own, unscaled, and only as tall as the page: 100vh is
          measured with the browser's bar hidden, so its foot would sit under the bar. */}
      {anything && (
        <div
          className="@container pointer-events-none absolute left-0 origin-top-left"
          style={phone ? { top: -lift, width: '100%', height: `calc(100% + ${lift}px)` } : { top: -lift, width: `${100 / scale}vw`, height: `calc(${100 / scale}vh + ${lift}px)`, zoom: scale }}
        >
          {has('topbar') && <TopBar />}
          {has('kpi') && !(phone && replaying) && <KpiCards />}
          {has('controls') && <CameraControls />}
          {!phone && has('detail') && <DetailPanel />}
          {!phone && has('minimap') && domain().map && !inside && <MiniMap />}
          {inside ? <InsideBanner /> : <FloorSwitch />}
          {replaying ? <ReplayBar /> : !phone && has('tracker') && Tracker && <Tracker />}
          {!phone && has('operations') && <OpsPanel />}
          {/* The detail card, the operations panel and the tracker, in one sheet. */}
          {phone && <PhoneSheet />}
          <Credit />
          <Toasts />
          <ShortcutsHelp />
          {config.stats && <PerfStats />}
        </div>
      )}
    </div>
    </MotionConfig>
    </LazyMotion>
  )
}
