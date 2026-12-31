import { useMemo } from 'react'
import type { City } from '../../../twin/cityTiles'
import { boxOf, type Point } from '../../../twin/outline'
import type { Town } from '../../../twin/town'
import { useAround, type Around } from '../surroundings'
import type { MapView, MiniMapSpec } from '../../../domain'
import { useStore } from '../../../store/useStore'
import type { Twin } from '../twin'
import { networkOf } from '../frame'
import { SHADES } from '../scene/crowd'
import { DEFAULT_COLOR } from '../scene/shapes'
import { partsOf } from '../../../twin/model'
import { statusOf } from '../words'
import type { Tone } from '../../../domain'
import type { Entity } from '../../../twin/state'

const FILL: Record<Tone, string> = { green: '#1fa152', blue: '#2f5cea', amber: '#e08a1e', red: '#e04848', grey: '#7d879d' }
/** Most moving things marked on the map: it is 196 px wide. */
const MARKS = 80

/** A thing's outline and its holes on the map, where it lies. */
function outlineAt(twin: Twin, e: Entity) {
  const [ox, oz] = twin.origins.get(e.place ?? '') ?? [0, 0]
  const [w, , d] = twin.state.sizeOf(e)
  const { outline = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], holes = [] } = twin.state.outlineOf(e) ?? {}
  const [sin, cos] = [Math.sin((e.heading * Math.PI) / 180), Math.cos((e.heading * Math.PI) / 180)]
  // Outlines run one way round and holes the other: what lies over another of its kind then adds to it, and only holes are empty.
  const wound = (ring: readonly (readonly [number, number])[], way: 1 | -1) => {
    const area = ring.reduce((sum, [ax, az], i) => sum + ax * ring[(i + 1) % ring.length][1] - az * ring[(i + 1) % ring.length][0], 0)
    return area * way < 0 ? [...ring].reverse() : ring
  }
  return [wound(outline, 1), ...holes.map((hole) => wound(hole, -1))].map((ring) => `M${ring.map(([x, z]) => `${(ox + e.x + x * cos + z * sin).toFixed(1)} ${(oz + e.z - x * sin + z * cos).toFixed(1)}`).join('L')}Z`).join('')
}

/** What the town around looks like on the map, drawn once for each theme: its buildings are too many for shapes of their own. */
const INKS = {
  light: { green: '#cfe6d3', sport: '#c4e0d2', square: '#f7f3ec', water: '#a9c8f5', main: '#ffffff', street: '#ffffff', walk: '#ffffff', rail: '#c3c9da', building: '#c6cde2' },
  dark: { green: '#234236', sport: '#24453c', square: '#2c3349', water: '#28477f', main: '#4b587e', street: '#2f3a59', walk: '#2f3a59', rail: '#3d4867', building: '#3c4869' },
}
function townPicture(town: Town, view: MapView, theme: 'light' | 'dark') {
  const canvas = document.createElement('canvas')
  const k = 640 / view.w
  canvas.width = 640
  canvas.height = Math.round(view.d * k)
  const g = canvas.getContext('2d')!
  const inks = INKS[theme]
  g.setTransform(k, 0, 0, k, -view.x * k, -view.z * k)
  const trace = (rings: readonly (readonly Point[])[], close: boolean) => {
    g.beginPath()
    for (const ring of rings) {
      ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)))
      if (close) g.closePath()
    }
  }
  for (const { kind, outline, holes } of town.grounds) {
    trace([outline, ...holes], true)
    g.fillStyle = inks[kind]
    g.fill('evenodd')
  }
  g.lineJoin = 'round'
  for (const { kind, points, width } of town.ways) {
    if (kind === 'walk') continue
    trace([points], false)
    g.strokeStyle = inks[kind]
    g.lineWidth = Math.max(width, 1.4 / k)
    g.stroke()
  }
  g.fillStyle = inks.building
  for (const { outline, holes } of town.buildings) {
    trace([outline, ...holes], true)
    g.fill('evenodd')
  }
  return canvas.toDataURL()
}

/** What the map shows of a world this large: some room round it, and never so long and thin that a place is a line. */
function viewOf({ x, z, w, d }: MapView): MapView {
  const pad = Math.max(w, d) * 0.06 + 2
  const [wide, deep] = [Math.max(w + pad * 2, (d + pad * 2) * 0.9), Math.max(d + pad * 2, (w + pad * 2) * 0.55)]
  return { x: x + w / 2 - wide / 2, z: z + d / 2 - deep / 2, w: wide, d: deep }
}

/** The ground a model's places take up together with the town they stand in, where that is one to go about in. */
export function groundOf({ x, z, w, d }: MapView, city: City): MapView {
  const reach = city.side / 2
  const corners = [...city.squares.values()].flatMap(({ middle: [mx, mz] }): Point[] => [[mx - reach, mz - reach], [mx + reach, mz + reach]])
  const { middle, size } = boxOf([[x, z], [x + w, z + d], ...corners])
  return { x: middle[0] - size[0] / 2, z: middle[1] - size[1] / 2, w: size[0], d: size[1] }
}

/** The corner map of a model: its places with what is built in them, and a mark for each thing on the move. */
export function mapOf(twin: Twin, around: Around): MiniMapSpec {
  const { places, types } = twin.model
  const { box } = networkOf(twin.model)
  const own = viewOf(box)
  let whole: { city: City; view: MapView } | null = null
  const useView = () => {
    const city = useAround(around)?.city
    if (!city) return own
    if (whole?.city !== city) whole = { city, view: viewOf(groundOf(box, city)) }
    return whole.view
  }
  const moving = Object.keys(types).filter((key) => types[key].speed !== undefined)
  /** What has an outline of its own, one shape for each part of a type: a town's blocks are no more to draw than one. */
  const plans = Object.entries(types).flatMap(([type, model]) =>
    partsOf(model)
      .filter((part) => part.shape === 'plan' && !part.picked && !part.when)
      .map((part) => ({ type, colors: part.shade ? (part.shade.colors ?? SHADES) : [part.color ?? DEFAULT_COLOR] })),
  )
  const shapesOf = (type: string) => twin.state.ofType(type).map((e) => outlineAt(twin, e)).join('')
  let seen = -1
  let list: readonly Entity[] = []
  const movers = () => {
    if (seen !== twin.state.roster) {
      seen = twin.state.roster
      list = moving.flatMap((type) => twin.state.ofType(type)).slice(0, MARKS)
    }
    return list
  }
  // The map is drawn with the panels, a few times a second.
  const drawn = (type: string) => !useStore.getState().hidden.includes(type)
  return {
    useView,
    Ground({ active }) {
      const view = useView()
      const unit = view.w / 304
      const hidden = useStore((s) => s.hidden)
      const theme = useStore((s) => s.theme)
      const town = useAround(around)?.whole
      const picture = useMemo(() => town && townPicture(town, view, theme), [town, view, theme])
      return (
        <>
          {picture && <image href={picture} x={view.x} y={view.z} width={view.w} height={view.d} />}
          {places.map((p) => (
            <g key={p.id} transform={`translate(${p.origin[0]} ${p.origin[1]})`}>
              <rect x={-p.size[0] / 2} y={-p.size[1] / 2} width={p.size[0]} height={p.size[1]} rx={5 * unit} fill={picture && p.bare ? 'none' : 'var(--color-card)'} stroke={p.id === active ? (p.accent ?? '#2f5cea') : 'none'} strokeWidth={3 * unit} />
              {(p.zones ?? []).map((z, i) => (
                <rect key={i} x={z.at[0] - z.size[0] / 2} y={z.at[1] - z.size[1] / 2} width={z.size[0]} height={z.size[1]} rx={2 * unit} fill="var(--color-seg)" />
              ))}
              {(p.structures ?? [])
                .filter((s) => (s.shape ?? 'box') === 'box' && !s.repeat && !s.turn && Math.min(s.size[0], s.size[2]) > 2)
                .map((s, i) => (
                  <rect key={`s${i}`} x={(s.at?.[0] ?? 0) - s.size[0] / 2} y={(s.at?.[2] ?? 0) - s.size[2] / 2} width={s.size[0]} height={s.size[2]} rx={unit} fill={p.accent ?? '#2f5cea'} opacity={0.75} />
                ))}
            </g>
          ))}
          {plans.filter(({ type }) => !hidden.includes(type)).map(({ type, colors }, i) => (
            // Pale by day, over a town drawn for the night they would be the brightest thing on it.
            <path key={i} d={shapesOf(type)} fill={colors[colors.length >> 1]} opacity={picture && theme === 'dark' ? 0.35 : undefined} />
          ))}
        </>
      )
    },
    marks: () => movers().length,
    mark(index) {
      const e = movers()[index]
      if (!e || !drawn(e.type)) return null
      const [ox, oz] = twin.origins.get(e.place ?? '') ?? [0, 0]
      return { x: ox + e.x, z: oz + e.z, fill: FILL[statusOf(twin, e).tone] }
    },
  }
}
