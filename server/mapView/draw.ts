import type { Mapped, TwinMap } from '../map.ts'

/** The plan as SVG text, in pixels: worked out without a document, so that it is tested without one. */

export interface Shot {
  /** The one place shown, and the one storey of it; without them, all. */
  place?: string
  floor?: string
  picked?: string
  width: number
  height: number
}

const MARGIN = 14
/** Room above a place for its name. */
const NAME = 18
/** Radius of what would be too small to see, and of what a finger or a mouse has to hit, in pixels. */
const DOT = 5
const REACH = 11

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (text: unknown) => String(text).replace(/[&<>"']/g, (c) => ENTITIES[c])

interface Box {
  x0: number
  z0: number
  x1: number
  z1: number
}
const boxOf = (shape: readonly number[]): Box => {
  const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }
  for (let i = 0; i < shape.length; i += 2) {
    box.x0 = Math.min(box.x0, shape[i])
    box.x1 = Math.max(box.x1, shape[i])
    box.z0 = Math.min(box.z0, shape[i + 1])
    box.z1 = Math.max(box.z1, shape[i + 1])
  }
  return box
}

/** What of a map a shot shows. Of a building one storey at a time, the lowest unless another is asked for: over one another they are none. */
export function shownIn(map: TwinMap, { place, floor }: Pick<Shot, 'place' | 'floor'>): Mapped[] {
  const storeys = new Map(map.places.map((p) => [p.id, floorOf(p, { place, floor })?.id]))
  return map.things.filter((t) => (place === undefined || t.place === place) && (t.floor === undefined || t.place === null || storeys.get(t.place) === t.floor))
}
const floorOf = (p: TwinMap['places'][number], { place, floor }: Pick<Shot, 'place' | 'floor'>) => p.floors?.find((f) => p.id === place && f.id === floor) ?? p.floors?.[0]

/** The ground a shot takes in: its places, and whatever stands outside of them. */
function groundOf(map: TwinMap, shot: Shot): Box {
  const boxes = map.places.filter((p) => shot.place === undefined || p.id === shot.place).map((p) => ({ x0: p.x - p.w / 2, z0: p.z - p.d / 2, x1: p.x + p.w / 2, z1: p.z + p.d / 2 }))
  if (shot.place === undefined) boxes.push(...map.things.filter((t) => t.shape.length).map((t) => boxOf(t.shape)))
  if (!boxes.length) return { x0: 0, z0: 0, x1: 1, z1: 1 }
  return boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) }))
}

/** How high a drawing this wide wants to be. */
export function heightFor(map: TwinMap, shot: Omit<Shot, 'height'>) {
  const { x0, z0, x1, z1 } = groundOf(map, { ...shot, height: 0 })
  return ((z1 - z0) / Math.max(1e-6, x1 - x0)) * (shot.width - 2 * MARGIN) + 2 * MARGIN + NAME
}

const n = (v: number) => String(Math.round(v * 10) / 10)

export function draw(map: TwinMap, shot: Shot): string {
  const ground = groundOf(map, shot)
  const [w, d] = [Math.max(1e-6, ground.x1 - ground.x0), Math.max(1e-6, ground.z1 - ground.z0)]
  const scale = Math.max(1e-6, Math.min((shot.width - 2 * MARGIN) / w, (shot.height - 2 * MARGIN - NAME) / d))
  const left = (shot.width - w * scale) / 2
  const top = NAME + (shot.height - NAME - d * scale) / 2
  const X = (x: number) => left + (x - ground.x0) * scale
  const Z = (z: number) => top + (z - ground.z0) * scale
  const rect = (x: number, z: number, wide: number, deep: number) => `x="${n(X(x - wide / 2))}" y="${n(Z(z - deep / 2))}" width="${n(wide * scale)}" height="${n(deep * scale)}"`
  /** Words only where they have room; a letter is about 6 pixels wide, a character of Chinese twice that. */
  const fits = (text: string, room: number) => [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 12 : 6.2), 0) <= room

  const out: string[] = []
  for (const p of map.places) {
    if (shot.place !== undefined && p.id !== shot.place) continue
    out.push(`<rect class="place" data-place="${esc(p.id)}" ${rect(p.x, p.z, p.w, p.d)} rx="4"/>`)
    const storey = floorOf(p, shot)
    const name = [storey ? `${p.name} · ${storey.name}` : p.name, storey?.name ?? ''].find((text) => fits(text, p.w * scale))
    for (const zone of p.zones ?? []) {
      if (zone.floor !== undefined && zone.floor !== storey?.id) continue
      out.push(`<rect class="zone" ${rect(zone.x, zone.z, zone.w, zone.d)} rx="2"/>`)
      if (zone.label && zone.d * scale > 26 && fits(zone.label, zone.w * scale - 8)) out.push(`<text class="faint" x="${n(X(zone.x - zone.w / 2) + 4)}" y="${n(Z(zone.z + zone.d / 2) - 5)}">${esc(zone.label)}</text>`)
    }
    if (name) out.push(`<text class="name" x="${n(X(p.x - p.w / 2))}" y="${n(Z(p.z - p.d / 2) - 5)}">${esc(name)}</text>`)
  }

  const alerted = new Set(map.alerts.map((a) => a.thing))
  const area = ({ x0, z0, x1, z1 }: Box) => (x1 - x0) * (z1 - z0)
  // What is small lies on what is large, as a machine on its field, and the one picked on all of them.
  const things = shownIn(map, shot)
    .filter((t) => t.shape.length)
    .map((t) => ({ t, box: boxOf(t.shape) }))
    .sort((a, b) => Number(a.t.id === shot.picked) - Number(b.t.id === shot.picked) || area(b.box) - area(a.box))
  /** One that others stand on, as a room or a field: drawn lighter, so that they show. */
  const holdsOthers = (one: (typeof things)[number]) =>
    things.some(({ t, box }) => {
      const [x, z] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2]
      return t !== one.t && x > one.box.x0 && x < one.box.x1 && z > one.box.z0 && z < one.box.z1 && area(box) * 3 < area(one.box)
    })
  for (const one of things) {
    const { t, box } = one
    const [cx, cz] = [X((box.x0 + box.x1) / 2), Z((box.z0 + box.z1) / 2)]
    const [wide, deep] = [(box.x1 - box.x0) * scale, (box.z1 - box.z0) * scale]
    const small = Math.max(wide, deep) < 2 * DOT
    const under = !small && holdsOthers(one)
    const marks = ['thing', ...(under ? ['under'] : []), t.tone ?? 'none', ...(t.known ? [] : ['unknown']), ...(alerted.has(t.id) ? ['alerted'] : []), ...(t.id === shot.picked ? ['picked'] : [])]
    const about = [t.id, map.types[t.type] ?? t.type, t.state].filter(Boolean).join(' · ')
    out.push(
      `<g class="${marks.join(' ')}" data-thing="${esc(t.id)}"><title>${esc(about)}</title>`,
      Math.min(wide, deep) < 2 * REACH ? `<circle class="reach" cx="${n(cx)}" cy="${n(cz)}" r="${REACH}"/>` : '',
      small ? `<circle class="body" cx="${n(cx)}" cy="${n(cz)}" r="${DOT}"/>` : `<path class="body" d="M${Array.from({ length: t.shape.length / 2 }, (_, i) => `${n(X(t.shape[2 * i]))} ${n(Z(t.shape[2 * i + 1]))}`).join('L')}Z"/>`,
      t.id === shot.picked
        ? `<text class="tag" x="${n(Math.min(shot.width - 4 - t.id.length * 6.5, Math.max(4, cx - t.id.length * 3.2)))}" y="${n(cz - Math.max(DOT, deep / 2) - 6)}">${esc(t.id)}</text>`
        : deep > 16 && fits(t.id, wide - 8)
          ? under
            ? `<text class="corner" x="${n(X(box.x0) + 4)}" y="${n(Z(box.z1) - 5)}">${esc(t.id)}</text>`
            : `<text class="label" x="${n(cx)}" y="${n(cz + 4)}">${esc(t.id)}</text>`
          : '',
      '</g>',
    )
  }
  return out.join('')
}

const ORDER = ['red', 'amber', 'blue', 'green', 'grey', 'none']
/** The states there are among some things, the most pressing first, with how many are in each. */
export function legendOf(things: readonly Mapped[]): { tone: string; state: string; count: number }[] {
  const counts = new Map<string, { tone: string; state: string; count: number }>()
  for (const { tone, state } of things) {
    if (state === null) continue
    const key = `${tone} ${state}`
    const entry = counts.get(key)
    if (entry) entry.count++
    else counts.set(key, { tone: tone ?? 'none', state, count: 1 })
  }
  return [...counts.values()].sort((a, b) => ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone) || b.count - a.count)
}
