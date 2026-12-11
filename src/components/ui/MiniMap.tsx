import { AnimatePresence, motion } from 'framer-motion'
import { Map as MapIcon, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { CARRIERS } from '../../data/catalog'
import { t } from '../../i18n'
import { BLOCK_HX, BLOCK_HZ, COLS, LAYOUTS, ROWS, SITES, SITE_BLOCKS, SITE_ORDER, blockCentre } from '../../data/sites'
import { cam, flyTo } from '../../scene/camera'
import { world } from '../../sim/world'
import { useLang, useStore } from '../../store/useStore'
import { darkCarrier } from './contrast'

// World window shown on the map (metres): x, z, width, depth.
const VIEW = { x: -152, z: -62, w: 304, d: 292 }
const W = 196
const H = Math.round((W * VIEW.d) / VIEW.w)
// Where the map stands, above the tracker, and its card's height open: its head, the map, the padding.
const FOOT = 157
const CARD = H + 22 + 14

/**
 * Whether the open map fits between the KPI cards (or the top bar) and its place
 * above the tracker. On a short window it would cover them, so it is not offered.
 * Null until measured, which is before the first paint: the map is then drawn
 * where it fits without an entrance, and never drawn where it does not only to animate away.
 */
function useFits(anchor: RefObject<HTMLDivElement | null>) {
  const [fits, setFits] = useState<boolean | null>(null)
  useLayoutEffect(() => {
    const root = anchor.current?.parentElement
    if (!root) return
    const kpi = root.querySelector<HTMLElement>('[data-kpi]')
    const measure = () => setFits(root.clientHeight - FOOT - CARD >= (kpi ? kpi.offsetTop + kpi.offsetHeight : 64) + 8)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(root)
    if (kpi) watch.observe(kpi)
    return () => watch.disconnect()
  }, [anchor])
  return fits
}

/**
 * Strategy-game minimap: the five sites, every truck on the move, and the
 * frame the camera is looking at. Click or drag on it to fly there.
 */
export function MiniMap() {
  useLang()
  const open = useStore((s) => s.mapOpen)
  const toggle = useStore((s) => s.toggleMap)
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  // A carrier's dot in the colour the lists give it: on the dark theme lightened to show (darkCarrier).
  const dark = useStore((s) => s.theme) === 'dark'
  const svg = useRef<SVGSVGElement>(null)
  const frame = useRef<SVGPolygonElement>(null)
  const dots = useRef<(SVGCircleElement | null)[]>([])
  const anchor = useRef<HTMLDivElement>(null)
  const fits = useFits(anchor)

  // The camera frame and truck dots move every animation frame, outside React.
  useEffect(() => {
    if (!open || !fits) return
    const fill = new Map(Object.values(CARRIERS).map((c) => [c.id, dark ? darkCarrier(c.color) : c.color]))
    let id = 0
    const draw = () => {
      id = requestAnimationFrame(draw)
      const c = cam.corners
      const pts = [0, 1, 2, 3].map((k) => `${c[k * 2].toFixed(1)},${c[k * 2 + 1].toFixed(1)}`)
      frame.current?.setAttribute('points', pts.join(' '))
      world.trucks.forEach((t, i) => {
        const dot = dots.current[i]
        if (!dot) return
        const here = t.phase !== 'scheduled'
        dot.setAttribute('visibility', here ? 'visible' : 'hidden')
        if (!here) return
        dot.setAttribute('cx', t.x.toFixed(1))
        dot.setAttribute('cy', t.z.toFixed(1))
        dot.setAttribute('fill', fill.get(t.carrier) ?? CARRIERS[t.carrier].color)
      })
    }
    draw()
    return () => cancelAnimationFrame(id)
  }, [open, fits, dark])

  const jump = (e: React.PointerEvent) => {
    const el = svg.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = VIEW.x + ((e.clientX - r.left) / r.width) * VIEW.w
    const z = VIEW.z + ((e.clientY - r.top) / r.height) * VIEW.d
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
              height={H}
              viewBox={`${VIEW.x} ${VIEW.z} ${VIEW.w} ${VIEW.d}`}
              className="block cursor-crosshair rounded-[10px] bg-map"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                jump(e)
              }}
              onPointerMove={(e) => {
                if (e.buttons & 1) jump(e)
              }}
            >
              {COLS.flatMap((col) =>
                ROWS.map((row) => {
                  const [cx, cz] = blockCentre(col, row)
                  const site = SITE_BLOCKS.has(`${cx},${cz}`)
                  return <rect key={`${col},${row}`} x={cx - BLOCK_HX} y={cz - BLOCK_HZ} width={BLOCK_HX * 2} height={BLOCK_HZ * 2} rx={5} fill={site ? 'var(--color-card)' : 'var(--color-seg)'} />
                }),
              )}
              {SITE_ORDER.map((id) => {
                const s = SITES[id]
                const L = LAYOUTS[id]
                const on = !overview && id === active
                return (
                  <g key={id}>
                    {on && <rect x={s.origin[0] - BLOCK_HX} y={s.origin[1] - BLOCK_HZ} width={BLOCK_HX * 2} height={BLOCK_HZ * 2} rx={5} fill="none" stroke={s.accent} strokeWidth={3} />}
                    <rect x={s.origin[0] + L.x0} y={s.origin[1] + L.zf - L.depth} width={L.x1 - L.x0} height={L.depth} rx={2} fill={s.accent} />
                  </g>
                )
              })}
              {world.trucks.map((t, i) => (
                <circle
                  key={t.slot}
                  ref={(el) => {
                    dots.current[i] = el
                  }}
                  r={4.2}
                  // White in both themes: a dark carrier's dot stays clear of a dark tile.
                  stroke="#fff"
                  strokeWidth={1.4}
                  visibility="hidden"
                />
              ))}
              {/* Each site's name in its block's back corner, behind the building, where no truck stands;
                  over the dots all the same, with a halo of the tile's colour. */}
              {SITE_ORDER.map((id) => (
                <text
                  key={id}
                  x={SITES[id].origin[0] - BLOCK_HX + 5}
                  y={SITES[id].origin[1] - BLOCK_HZ + 15}
                  fontSize={13}
                  fontWeight={700}
                  fill="var(--color-ink-2)"
                  stroke="var(--color-card)"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {id}
                </text>
              ))}
              <polygon ref={frame} fill="rgb(47 92 234 / 0.12)" stroke="#2f5cea" strokeWidth={2.2} strokeLinejoin="round" />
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
