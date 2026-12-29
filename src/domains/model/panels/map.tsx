import type { MiniMapSpec } from '../../../domain'
import type { Twin } from '../twin'
import { networkOf } from '../frame'
import { statusOf } from '../words'
import type { Tone } from '../../../domain'
import type { Entity } from '../../../twin/state'

const FILL: Record<Tone, string> = { green: '#1fa152', blue: '#2f5cea', amber: '#e08a1e', red: '#e04848', grey: '#7d879d' }
/** Most moving things marked on the map: it is 196 px wide. */
const MARKS = 80

/** The corner map of a model: its places with what is built in them, and a mark for each thing on the move. */
export function mapOf(twin: Twin): MiniMapSpec {
  const { places, types } = twin.model
  const { box } = networkOf(twin.model)
  const pad = Math.max(box.w, box.d) * 0.06 + 2
  // Never so long and thin that a place is a line.
  const w = Math.max(box.w + pad * 2, (box.d + pad * 2) * 0.9)
  const d = Math.max(box.d + pad * 2, (box.w + pad * 2) * 0.55)
  const view = { x: box.x + box.w / 2 - w / 2, z: box.z + box.d / 2 - d / 2, w, d }
  const unit = w / 304
  const moving = Object.keys(types).filter((key) => types[key].speed !== undefined)
  let seen = -1
  let list: readonly Entity[] = []
  const movers = () => {
    if (seen !== twin.state.roster) {
      seen = twin.state.roster
      list = moving.flatMap((type) => twin.state.ofType(type)).slice(0, MARKS)
    }
    return list
  }
  return {
    view,
    Ground: ({ active }) => (
      <>
        {places.map((p) => (
          <g key={p.id} transform={`translate(${p.origin[0]} ${p.origin[1]})`}>
            <rect x={-p.size[0] / 2} y={-p.size[1] / 2} width={p.size[0]} height={p.size[1]} rx={5 * unit} fill="var(--color-card)" stroke={p.id === active ? (p.accent ?? '#2f5cea') : 'none'} strokeWidth={3 * unit} />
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
      </>
    ),
    marks: () => movers().length,
    mark(index) {
      const e = movers()[index]
      if (!e) return null
      const [ox, oz] = twin.origins.get(e.place ?? '') ?? [0, 0]
      return { x: ox + e.x, z: oz + e.z, fill: FILL[statusOf(twin, e).tone] }
    },
  }
}
