import { useSyncExternalStore } from 'react'
import type { TwinModel } from '../../twin/model'
import { Shade } from '../../twin/shade'
import { readTown, type Town, type TownBuilding } from '../../twin/town'
import { boxOf } from '../../twin/outline'
import type { Hit, Pose, Ref } from '../../domain'
import { t } from '../../i18n'
import { fmtNum, sentences } from '../../i18n/format'

/** The town around a model's things (`surroundings`), fetched once the view is up: without it there is still the model. */

/** How long a town's file may take. */
const PATIENCE_MS = 60_000

export interface Surroundings {
  town: Town
  shade: Shade
}

/** What a building of the town is picked as: no name a model can give a type. */
export const BUILDING = 'town-building'

/** Its height in words, and how much is known of it. */
export const heightText = ({ height, known }: TownBuilding) => (known === 'measured' ? t('{n} m', { n: fmtNum(height, height % 1 ? 1 : 0) }) : t('about {n} m', { n: Math.round(height) }))
export const buildingName = ({ name, kind }: TownBuilding) => name ?? (kind === 'monument' ? t('Monument') : kind === 'hall' ? t('Hall') : t('Building'))

export class Around {
  now: Surroundings | null = null
  private asked = false
  private readonly model: TwinModel
  private readonly listeners = new Set<() => void>()

  constructor(model: TwinModel) {
    this.model = model
  }

  /** Fetches it, the first time it is asked for. */
  async load() {
    const { surroundings, geo } = this.model
    if (this.asked || !surroundings) return
    this.asked = true
    try {
      const res = await fetch(surroundings.file, { signal: AbortSignal.timeout(PATIENCE_MS) })
      if (!res.ok) throw new Error(`it answered ${res.status}`)
      const town = readTown(await res.json(), geo)
      this.now = { town, shade: new Shade(town.buildings) }
      for (const tell of this.listeners) tell()
    } catch (error) {
      console.error(`[lindworm] the surroundings ${surroundings.file} cannot be used, so none are drawn: ${(error as Error).message}`)
    }
  }

  /** A building of the town, by what it is picked as. */
  building(ref: Ref): TownBuilding | undefined {
    return ref.kind === BUILDING ? this.now?.town.buildings[Number(ref.id)] : undefined
  }

  poseOf(building: TownBuilding, out: Pose) {
    const { middle, size } = boxOf(building.outline)
    Object.assign(out, { x: middle[0], y: building.foot, z: middle[1], heading: 0, w: size[0], h: building.height - building.foot, d: size[1] })
    return true
  }

  private readonly outlines = new WeakMap<TownBuilding, [number, number][]>()
  /** Its outline from its own middle, the same array each time. */
  outlineOf(building: TownBuilding) {
    let outline = this.outlines.get(building)
    if (!outline) {
      const [x, z] = boxOf(building.outline).middle
      this.outlines.set(building, (outline = building.outline.map(([a, b]) => [a - x, b - z])))
    }
    return outline
  }

  /** Buildings by their names. */
  search(needle: string, limit: number): Hit[] {
    const hits: Hit[] = []
    const seen = new Set<string>()
    for (const [i, building] of (this.now?.town.buildings ?? []).entries()) {
      if (hits.length >= limit) break
      const { name } = building
      // One drawn in pieces has its name on several.
      if (!name || seen.has(name) || !name.toLowerCase().includes(needle)) continue
      seen.add(name)
      hits.push({ ref: { kind: BUILDING, id: String(i) }, code: name, text: `${t('Building')} · ${heightText(building)}` })
    }
    return hits
  }

  /** What its shadows rest on. */
  basis(): string {
    if (!this.now) return ''
    const { buildings } = this.now.town
    const share = Math.round((buildings.filter((b) => b.known === 'guessed').length / Math.max(1, buildings.length)) * 100)
    return sentences(
      t('Buildings count as blocks with flat tops.'),
      share > 0 && t('The heights of {share}% of them are not in the map data and are taken as {n} m.', { share, n: Math.round(buildings.find((b) => b.known === 'guessed')!.height) }),
    )
  }

  subscribe = (tell: () => void) => {
    this.listeners.add(tell)
    return () => void this.listeners.delete(tell)
  }
}

export const useAround = (around: Around) => useSyncExternalStore(around.subscribe, () => around.now)
