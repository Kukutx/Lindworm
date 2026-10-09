import { useEffect, useState } from 'react'
import { CameraControls } from './components/ui/CameraControls'
import { DetailPanel } from './components/ui/DetailPanel'
import { KpiCards } from './components/ui/KpiCards'
import { MiniMap } from './components/ui/MiniMap'
import { OpsPanel } from './components/ui/OpsPanel'
import { ShipmentTracker } from './components/ui/ShipmentTracker'
import { Toasts } from './components/ui/Toasts'
import { TopBar } from './components/ui/TopBar'
import { SITE_ORDER } from './data/sites'
import { useUiScale } from './hooks/useUiScale'
import { panBy, rotateBy, zoomBy } from './scene/camera'
import { WarehouseScene } from './scene/WarehouseScene'
import { worldSource } from './sim/source'
import { useStore } from './store/useStore'

/** Keyboard: 1–5 sites, 0 network, arrows pan, +/− zoom, Q/E turn, H home, F follow, M map, P lens, Space pause, Esc clear. */
function useShortcuts() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const s = useStore.getState()
      const pan = 90
      switch (e.key) {
        case 'Escape':
          s.select(null)
          break
        case ' ':
          // A backend's clock is not ours to stop.
          if (worldSource().live) return
          s.setSpeed(s.speed === 0 ? 1 : 0)
          break
        case 'm':
        case 'M':
          s.toggleMap()
          break
        case 'p':
        case 'P':
          s.toggleProjection()
          break
        case '0':
          s.goOverview()
          break
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
          s.goToSite(SITE_ORDER[Number(e.key) - 1])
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
          if (s.selection?.kind === 'truck' || s.selection?.kind === 'forklift') s.toggleFollow()
          break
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

export default function App() {
  const scale = useUiScale()
  const [ready, setReady] = useState(false)
  useShortcuts()

  // World-space pills live inside the canvas layer; hand them the same scale.
  useEffect(() => {
    document.documentElement.style.setProperty('--ui', String(scale))
  }, [scale])

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eef1fa]">
      <div className="absolute inset-0 transition-opacity duration-700" style={{ opacity: ready ? 1 : 0 }}>
        <WarehouseScene />
      </div>
      {/* The interface is laid out for 1440 px and scaled to the window; below
          that width the panels restack through container queries. */}
      <div className="@container pointer-events-none absolute top-0 left-0 origin-top-left" style={{ width: `${100 / scale}vw`, height: `${100 / scale}vh`, zoom: scale }}>
        <TopBar />
        <KpiCards />
        <CameraControls />
        <DetailPanel />
        <MiniMap />
        <ShipmentTracker />
        <OpsPanel />
        <Toasts />
      </div>
    </div>
  )
}
