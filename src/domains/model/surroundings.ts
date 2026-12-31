import { useSyncExternalStore } from 'react'
import type { TwinModel } from '../../twin/model'
import { fileOf, idIn, isCity, placeIn, readCity, squaresIn, squaresNear, type City } from '../../twin/cityTiles'
import { Shade, type Block, type Hit as Met } from '../../twin/shade'
import { readTown, type Town, type TownBuilding } from '../../twin/town'
import { boxOf, type Point } from '../../twin/outline'
import type { Relief } from '../../twin/relief'
import type { Hit, Pose, Ref } from '../../domain'
import { t } from '../../i18n'
import { fmtNum, sentences } from '../../i18n/format'

/**
 * The town around a model's things (`surroundings`), fetched once the view is up: without it there is still the model.
 * One in squares (`twin/cityTiles.ts`) is there from afar at once, and square by square where it is looked at.
 */

/** How long a town's file may take. */
const PATIENCE_MS = 60_000
/** How many squares are fetched at a time, how many are kept that nobody looks at any more, and how long after it failed one is tried again. */
const AT_ONCE = 4
const KEPT = 12
const AGAIN_MS = 10_000
/** How far from a point buildings are looked at as they are, not as they look from afar, for what they take of its sun; and how far at all, in metres. */
const SHADED = 500
const SHADED_AT_ALL = 4000
/** How long after somebody last asked for the sun at a point its squares stay. */
const HELD_MS = 5000
/** How many places are looked at in turn at a time: a point, the middle of a map, and one that is being asked for. */
const PLACES = 3

/** A part of the town that is there with all there is to it: a square, or the whole of one that is not in squares. */
export interface Piece {
  /** Its square; '' for a town in one piece. */
  key: string
  /** A number no other has had. */
  no: number
  town: Town
  shade: Shade
  /** The middle of its square. */
  middle?: Point
}
/** The town as far as it is there: another object each time more or less of it is. */
export interface Surroundings {
  title: string
  credit: string
  link?: string
  /** How many buildings it has in all. */
  count: number
  city: City | null
  pieces: ReadonlyMap<string, Piece>
  /** All of it at once, for a map of it. */
  whole: Town
  /** The ground it stands on; null where that is level. */
  land: Relief | null
}

/** What a building of the town is picked as: no name a model can give a type. */
export const BUILDING = 'town-building'

/** Its height in words, and how much is known of it. */
export const heightText = ({ height, known }: TownBuilding) => (known === 'measured' ? t('{n} m', { n: fmtNum(height, height % 1 ? 1 : 0) }) : t('about {n} m', { n: Math.round(height) }))
export const buildingName = ({ name, kind }: TownBuilding) => name ?? (kind === 'monument' ? t('Monument') : kind === 'hall' ? t('Hall') : t('Building'))

export class Around {
  now: Surroundings | null = null
  private asked = false
  /** The file could not be had: there will be no town. */
  private lost = false
  private made = 0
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
      const file = await fetched(surroundings.file)
      if (isCity(file)) {
        const city = readCity(file, geo)
        const { title, credit, link, count, far } = city
        this.now = { title, credit, link, count, city, pieces: new Map(), whole: far, land: city.relief ?? null }
      } else {
        const town = readTown(file, geo)
        const { title, credit, link } = town
        this.now = { title, credit, link, count: town.buildings.length, city: null, pieces: new Map([['', this.piece('', town)]]), whole: town, land: town.relief ?? null }
      }
      this.tell()
    } catch (error) {
      this.lost = true
      console.error(`[lindworm] the surroundings ${surroundings.file} cannot be used, so none are drawn: ${(error as Error).message}`)
    }
  }

  private piece = (key: string, town: Town): Piece => ({ key, no: ++this.made, town, shade: new Shade(town.buildings, town.relief), middle: this.now?.city?.squares.get(key)?.middle })
  private tell() {
    for (const tell of this.listeners) tell()
  }

  /* -------------------------------------------------------------- */
  /*  Squares that come and go                                        */
  /* -------------------------------------------------------------- */
  /** The squares looked at, the nearest first, that of a building that is picked, and those somebody else asked for lately, each time with until when. */
  private seen: readonly string[] = []
  private picked = ''
  private readonly held = new Map<string, { keys: readonly string[]; until: number }>()
  private readonly asking = new Set<string>()
  private readonly failed = new Map<string, number>()

  /** Has the squares there that reach into a shape on the plan, `most` of them at the most, the nearest to `from` first. */
  look(shape: readonly Point[], from: Point, most: number, seen?: (middle: Point) => Point) {
    const city = this.now?.city
    if (!city) return
    this.seen = most > 0 ? squaresIn(city, shape, from, seen).slice(0, most) : []
    this.clear()
    this.fetchSquares()
  }

  /** Keeps the square of a building that is picked. */
  pick(ref: Ref | null) {
    this.picked = ref?.kind === BUILDING ? placeIn(ref.id)[0] : ''
    this.clear()
    this.fetchSquares()
  }

  /** Keeps squares for a while, those asked for longest ago making way. */
  private hold(keys: readonly string[]) {
    const name = keys.join()
    this.held.delete(name)
    this.held.set(name, { keys, until: performance.now() + HELD_MS })
    for (const [old] of [...this.held].slice(0, -PLACES)) this.held.delete(old)
    this.fetchSquares()
  }

  /**
   * Whether something that is not there may be before long: a building without a name, whose square is fetched for that,
   * or any of them while the town itself is on its way.
   */
  coming(ref: Ref): boolean {
    if (ref.kind !== BUILDING || this.lost || !this.model.surroundings) return false
    if (!this.now) return true
    const [key] = placeIn(ref.id)
    if (!this.now.city?.squares.has(key) || this.now.pieces.has(key) || this.failed.has(key)) return false
    this.hold([key])
    return true
  }

  private wanted(): Set<string> {
    const { squares } = this.now!.city!
    const held = [...this.held.values()].flatMap(({ keys, until }) => (performance.now() < until ? keys : []))
    return new Set([this.picked, ...held, ...this.seen].filter((key) => squares.has(key)))
  }

  private fetchSquares() {
    const { now, model } = this
    if (!now?.city) return
    const wanted = this.wanted()
    for (const key of wanted) {
      if (this.asking.size >= AT_ONCE) break
      if (now.pieces.has(key) || this.asking.has(key) || performance.now() < (this.failed.get(key) ?? 0)) continue
      this.asking.add(key)
      void fetched(fileOf(model.surroundings!.file, key))
        .then((file) => {
          this.failed.delete(key)
          this.take(this.piece(key, readTown(file, model.geo, now.city!.relief)))
        })
        .catch((error: Error) => {
          if (!this.failed.has(key)) console.error(`[lindworm] the square ${key} of the surroundings cannot be used and is shown as from afar: ${error.message}`)
          this.failed.set(key, performance.now() + AGAIN_MS)
        })
        .finally(() => {
          this.asking.delete(key)
          this.fetchSquares()
        })
    }
  }

  /** One more square is there. */
  private take(piece: Piece) {
    this.now = { ...this.now!, pieces: this.fewer([...this.now!.pieces, [piece.key, piece]], piece.key) }
    this.tell()
  }

  /** Lets go of squares where fewer are looked at than before: seen from further away, the town is drawn as from afar. */
  private clear() {
    if (!this.now?.city) return
    const pieces = this.fewer(this.now.pieces)
    const less = pieces.size < this.now.pieces.size
    this.now = { ...this.now, pieces }
    if (less) this.tell()
  }

  /** Squares without those nobody has looked at for longest, `one` that has only just come apart. */
  private fewer(all: Iterable<[string, Piece]>, one?: string): Map<string, Piece> {
    const wanted = this.wanted()
    const pieces = new Map(all)
    // The ones looked at go to the end of the row: the first in it are those left longest ago.
    for (const key of wanted) {
      const piece = pieces.get(key)
      if (piece && pieces.delete(key)) pieces.set(key, piece)
    }
    const spare = [...pieces.keys()].filter((key) => !wanted.has(key) && key !== one)
    for (const key of spare.slice(0, Math.max(0, spare.length - KEPT))) pieces.delete(key)
    return pieces
  }

  /* -------------------------------------------------------------- */
  /*  What is where                                                   */
  /* -------------------------------------------------------------- */
  /** A building of the town, by what it is picked as: one of a square that is not there only where it has a name. */
  building(ref: Ref): TownBuilding | undefined {
    if (ref.kind !== BUILDING || !this.now) return undefined
    const [key, index] = placeIn(ref.id)
    return this.now.pieces.get(key)?.town.buildings[index] ?? this.now.city?.named.get(ref.id)
  }

  private readonly outlined = new Map<string, Shade>()
  /** What a line first meets of the town as it is drawn: where a square is not there, as it looks from afar. */
  meetAll(from: readonly [number, number, number], way: readonly [number, number, number], beside: readonly Block[] = []): Met | null {
    let best: Met | null = this.meet(from, way, beside)
    const ground = best ? undefined : (this.now?.land?.cast(from, way) ?? undefined)
    for (const [key, { far }] of this.now?.city?.squares ?? []) {
      if (this.now!.pieces.has(key)) continue
      let shade = this.outlined.get(key)
      if (!shade) this.outlined.set(key, (shade = new Shade(far.buildings, this.now!.land)))
      best = shade.cast(from, way, best?.t ?? ground) ?? best
    }
    return best
  }

  /** What a line first meets of the town as far as it is there, and what that is picked as. */
  meet(from: readonly [number, number, number], way: readonly [number, number, number], beside: readonly Block[] = []): (Met & { piece: Piece | null }) | null {
    let best: (Met & { piece: Piece | null }) | null = null
    // Nothing is met behind a hill.
    const ground = this.now?.land?.cast(from, way) ?? undefined
    for (const piece of this.now?.pieces.values() ?? []) {
      const hit = piece.shade.cast(from, way, best?.t ?? ground)
      if (hit) best = { ...hit, piece }
    }
    if (beside.length) {
      const hit = new Shade(beside, this.now?.land).cast(from, way, best?.t ?? ground)
      if (hit) best = { ...hit, index: -1, piece: null }
    }
    return best
  }

  /** The last few that were made, by what they were made of. */
  private readonly shades = new Map<string, Shade>()
  /**
   * What takes the sun of a point on the plan: the buildings about it as they are, and those far off as they look from
   * there, whose shadows reach it only when the sun is low. 'soon' while the squares about it are on their way; one that
   * cannot be had counts as it looks from afar, as it is drawn.
   */
  shade(at: Readonly<Point>): Shade | 'soon' | null {
    const { now } = this
    if (!now) return null
    if (!now.city) return now.pieces.get('')!.shade
    const near = squaresNear(now.city, at, SHADED)
    this.hold(near)
    if (near.some((key) => !now.pieces.has(key) && !this.failed.has(key))) return 'soon'
    const about = new Set(near.filter((key) => now.pieces.has(key)))
    const beyond = squaresNear(now.city, at, SHADED_AT_ALL).filter((key) => !about.has(key))
    const name = `${[...about].map((key) => now.pieces.get(key)!.no).join()} ${beyond.join()}`
    let shade = this.shades.get(name)
    if (shade) this.shades.delete(name)
    else shade = new Shade([...[...about].flatMap((key) => now.pieces.get(key)!.town.buildings), ...beyond.flatMap((key) => now.city!.squares.get(key)!.far.buildings)], now.land)
    this.shades.set(name, shade)
    for (const old of [...this.shades.keys()].slice(0, -PLACES)) this.shades.delete(old)
    return shade
  }

  poseOf(building: TownBuilding, out: Pose) {
    const { middle, size } = boxOf(building.outline)
    Object.assign(out, { x: middle[0], y: (building.ground ?? 0) + building.foot, z: middle[1], heading: 0, w: size[0], h: building.height - building.foot, d: size[1] })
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

  /** Buildings by their names, wherever in the town they are. */
  search(needle: string, limit: number): Hit[] {
    const { now } = this
    if (!now) return []
    const hits: Hit[] = []
    const seen = new Set<string>()
    const all: Iterable<readonly [string, TownBuilding]> = now.city ? now.city.named : (now.pieces.get('')?.town.buildings ?? []).map((building, i) => [idIn('', i), building] as const)
    for (const [id, building] of all) {
      if (hits.length >= limit) break
      const { name } = building
      // One drawn in pieces has its name on several.
      if (!name || seen.has(name) || !name.toLowerCase().includes(needle)) continue
      seen.add(name)
      hits.push({ ref: { kind: BUILDING, id }, code: name, text: `${t('Building')} · ${heightText(building)}` })
    }
    return hits
  }

  /** What its shadows rest on. */
  basis(): string {
    const { now } = this
    if (!now) return ''
    const guesses = now.city ? null : now.whole.buildings.filter((b) => b.known === 'guessed')
    const [guessed, guess] = guesses ? [guesses.length, guesses[0]?.height ?? 0] : [now.city!.guessed, now.city!.guess]
    const share = Math.round((guessed / Math.max(1, now.count)) * 100)
    return sentences(
      t('Buildings count as blocks with flat tops.'),
      share > 0 && t('The heights of {share}% of them are not in the map data and are taken as {n} m.', { share, n: Math.round(guess) }),
    )
  }

  subscribe = (tell: () => void) => {
    this.listeners.add(tell)
    return () => void this.listeners.delete(tell)
  }
}

async function fetched(address: string): Promise<unknown> {
  const res = await fetch(address, { signal: AbortSignal.timeout(PATIENCE_MS) })
  if (!res.ok) throw new Error(`it answered ${res.status}`)
  return res.json()
}

export const useAround = (around: Around) => useSyncExternalStore(around.subscribe, () => around.now)
