import { Map as MapIcon, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { domain, type MiniMapSpec } from '../../domain'
import { t } from '../../i18n'
import { cam, flyTo } from '../../scene/camera'
import { useLang, useStore } from '../../store/useStore'
import { AnimatePresence, motion } from './motion'

const W = 196
/** The most the map is drawn high, whatever the shape of the world it shows. */
const TALLEST = 188
// Where the map stands, above the tracker, and what its open card adds to the map: its head and the padding.
const FOOT = 157
const FRAME = 22 + 14

/**
 * Whether the open map fits between the KPI cards (or the top bar) and its place
 * above the tracker. On a short window it would cover them, so it is not offered.
 * Null until measured, which is before the first paint: the map is then drawn
 * where it fits without an entrance, and never drawn where it does not only to animate away.
 */
function useFits(anchor: RefObject<HTMLDivElement | null>, high: number) {
  const [fits, setFits] = useState<boolean | null>(null)
  useLayoutEffect(() => {
    const root = anchor.current?.parentElement
    if (!root) return
    const kpi = root.querySelector<HTMLElement>('[data-kpi]')
    const measure = () => setFits(root.clientHeight - FOOT - FRAME - high >= (kpi ? kpi.offsetTop + kpi.offsetHeight : 64) + 8)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(root)
    if (kpi) watch.observe(kpi)
    return () => watch.disconnect()
  }, [anchor, high])
  return fits
}

/**
 * Strategy-game minimap: every site, whatever is on the move, and the
 * frame the camera is looking at. Click or drag on it to fly there.
 */
export function MiniMap() {
  const { map } = domain()
  return map ? <Map map={map} /> : null
}

function Map({ map }: { map: MiniMapSpec }) {
  const { Ground } = map
  const view = map.useView()
  /** Metres to a mark's own unit: drawn as large on the screen whatever the world's size. */
  const unit = view.w / 304
  const high = Math.min(TALLEST, Math.round((W * view.d) / view.w))
  useLang()
  const open = useStore((s) => s.mapOpen)
  const toggle = useStore((s) => s.toggleMap)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  // A mark in the colour the lists give it: on the dark theme lightened to show (fillOn).
  const dark = useStore((s) => s.theme) === 'dark'
  const svg = useRef<SVGSVGElement>(null)
  const frame = useRef<SVGPolygonElement>(null)
  const dots = useRef<(SVGCircleElement | null)[]>([])
  const anchor = useRef<HTMLDivElement>(null)
  const fits = useFits(anchor, high)

  // The camera frame and truck dots move every animation frame, outside React.
  useEffect(() => {
    if (!open || !fits) return
    let id = 0
    const draw = () => {
      id = requestAnimationFrame(draw)
      const c = cam.corners
      const pts = [0, 1, 2, 3].map((k) => `${c[k * 2].toFixed(1)},${c[k * 2 + 1].toFixed(1)}`)
      frame.current?.setAttribute('points', pts.join(' '))
      dots.current.forEach((dot, i) => {
        if (!dot) return
        const at = map.mark(i, dark)
        dot.setAttribute('visibility', at ? 'visible' : 'hidden')
        if (!at) return
        dot.setAttribute('cx', at.x.toFixed(1))
        dot.setAttribute('cy', at.z.toFixed(1))
        dot.setAttribute('fill', at.fill)
      })
    }
    draw()
    return () => cancelAnimationFrame(id)
  }, [open, fits, dark, map])

  const jump = (e: React.PointerEvent) => {
    const el = svg.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = view.x + ((e.clientX - r.left) / r.width) * view.w
    const z = view.z + ((e.clientY - r.top) / r.height) * view.d
    if (cam.follow) useStore.getState().toggleFollow()
    flyTo(x, z)
  }

  return (
    <div ref={anchor} className="pointer-events-auto absolute bottom-[157px] left-[31px] z-10">
      {/* Made anew once measured, so what fits then is drawn without an entrance. */}
      <AnimatePresence key={fits === null ? 'unmeasured' : 'measured'} mode="wait" initial={false}>
        {!fits ? null : open ? (
          <motion.div
            key="map"
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="card origin-bottom-left p-[7px]"
          >
            <div className="flex h-[22px] items-center justify-between pr-[1px] pb-[5px] pl-[4px]">
              <span className="text-[11px] font-bold text-ink">{t('Network map')}</span>
              <button className="grid h-[18px] w-[18px] place-items-center rounded-md text-mute hover:bg-seg hover:text-ink touch:h-[36px] touch:w-[36px] touch:-m-[9px]" onClick={toggle} title={t('Hide map (M)')} aria-label={t('Hide map')}>
                <X size={12} strokeWidth={2.4} />
              </button>
            </div>
            <svg
              ref={svg}
              width={W}
              height={high}
              viewBox={`${view.x} ${view.z} ${view.w} ${view.d}`}
              className="block cursor-crosshair rounded-[10px] bg-map"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                jump(e)
              }}
              onPointerMove={(e) => {
                if (e.buttons & 1) jump(e)
              }}
            >
              <Ground active={overview ? null : active} />
              {Array.from({ length: map.marks() }, (_, i) => (
                <circle
                  key={i}
                  ref={(el) => {
                    dots.current[i] = el
                  }}
                  r={4.2 * unit}
                  // White in both themes: a dark dot stays clear of a dark tile.
                  stroke="#fff"
                  strokeWidth={1.4 * unit}
                  visibility="hidden"
                />
              ))}
              <polygon ref={frame} fill="rgb(47 92 234 / 0.12)" stroke="#2f5cea" strokeWidth={2.2 * unit} strokeLinejoin="round" />
              {/* Each site's name in its back corner, behind the building; over the dots and the outline all the same, with a halo
                  of the tile's colour. */}
              {domain().places.map((id) => {
                const { origin, bounds } = domain().place(id)
                const [x, y] = map.nameAt?.(id) ?? [origin[0] + bounds.c[0] - bounds.s[0] / 2, origin[1] + bounds.c[2] - bounds.s[2] / 2 - 3 * unit]
                return (
                  <text key={id} x={x} y={y} fontSize={13 * unit} fontWeight={700} fill="var(--color-ink-2)" stroke="var(--color-card)" strokeWidth={3 * unit} strokeLinejoin="round" paintOrder="stroke" pointerEvents="none">
                    {id}
                  </text>
                )
              })}
            </svg>
          </motion.div>
        ) : (
          <motion.button
            key="button"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.16 }}
            className="card grid h-[36px] w-[36px] place-items-center !rounded-[12px] text-ink hover:text-brand-ink touch:hit-area"
            onClick={toggle}
            title={t('Network map (M)')}
            aria-label={t('Show network map')}
          >
            <MapIcon size={16} strokeWidth={2} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}
