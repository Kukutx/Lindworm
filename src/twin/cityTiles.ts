import { boxOf, simplified, type Point } from './outline'
import { Relief } from './relief'
import { GROUNDS, HEIGHTS, WAYS, packed, planOf, readTown, ringOf, type Anchor, type Town, type TownBuilding, type TownFile } from './town'

/**
 * A town too large to be loaded whole: cut into squares, each a town file of its own, and one file that says which there
 * are. That one also has the town as it looks from afar, its larger blocks and streets in few corners, so that the whole
 * of it is there at once and a square takes the place of its own part as one comes near.
 *
 * `npm run town` cuts one with `--tile` (server/town.ts, docs/MODELS.md).
 */
export interface CityFile extends Omit<TownFile, 'form' | 'buildings' | 'names' | 'ways' | 'grounds' | 'trees'> {
  form: 2
  /** Side of a square, in metres. */
  side: number
  /** How many buildings the squares have between them, how many of them have a height nobody knows, and what that is taken as. */
  count: number
  guessed: number
  guess: number
  /** Each square: its place in the grid, and how many of the buildings, ways and grounds seen from afar are its, in their order. */
  squares: [number, number, number, number, number][]
  far: Required<Pick<TownFile, 'unit' | 'buildings' | 'ways' | 'grounds'>>
  /** The buildings that have a name, whole, and what each is picked as: they are found without their square. */
  named: Required<Pick<TownFile, 'buildings' | 'names'>> & { ids: string[] }
}

/** The part of a town that one square of it is. */
export interface CitySquare {
  key: string
  middle: Point
  far: Town
}
export interface City {
  title: string
  credit: string
  link?: string
  side: number
  count: number
  guessed: number
  guess: number
  squares: Map<string, CitySquare>
  /** All of it, as it looks from afar. */
  far: Town
  named: Map<string, TownBuilding>
  relief?: Relief
}

/** What a building of a square is picked as. */
export const idIn = (square: string, index: number) => (square ? `${square}/${index}` : String(index))
/** Where the file of a square is, beside that of its town: no name that begins with a dash, which programs take for an option. */
export const fileOf = (town: string, square: string) => town.replace(/\.json(?=$|[?#])/, `/s${square}.json`)
/** The square a building is in and its place there; '' for a town in one piece. */
export function placeIn(id: string): [square: string, index: number] {
  const cut = id.lastIndexOf('/')
  return [id.slice(0, Math.max(0, cut)), Number(id.slice(cut + 1))]
}

/** The shortest and the longest side a square may have: many small files, or few that take long. */
export const SIDES = [100, 1000] as const
/**
 * From afar: a step of the numbers and how far a line may be off, in metres, what a building and a courtyard measure more
 * than, in square metres, and how many buildings, ways and grounds there are at the most: the larger the town, the larger is
 * what is seen of it from there, and the file is as good as the same size for any.
 */
const FAR = { unit: 1, off: 3, building: 150, court: 200, most: { buildings: 12000, ways: 5000, grounds: 2000 } }
/** Which of them are larger than `least`, and where that is more than `most`, the largest of those: of equal ones those longer, then the first. */
const largest = (sizes: readonly number[], most: number, least: number, long?: readonly number[]) =>
  new Set(
    sizes
      .map((_, i) => i)
      .filter((i) => sizes[i] > least)
      .sort((a, b) => sizes[b] - sizes[a] || (long ? long[b] - long[a] : 0))
      .slice(0, most),
  )

/** Cuts a town into squares of so many metres. */
export function cutTown(town: TownFile, side: number): { city: CityFile; squares: Map<string, TownFile> } {
  if (!(side >= SIDES[0] && side <= SIDES[1])) throw new Error(`a square is ${SIDES[0]} to ${SIDES[1]} metres long, not ${side}`)
  const { form: _form, buildings, names = {}, ways = [], grounds = [], trees = [], ...head } = town
  // The ground is the whole town's: a square stands on it.
  const { relief: _relief, ...plain } = head
  const { unit } = head
  const points = (list: readonly number[]): Point[] => {
    let [x, z] = [0, 0]
    const out: Point[] = []
    for (let i = 0; i < list.length; i += 2) out.push([(x += list[i]) * unit, (z += list[i + 1]) * unit])
    return out
  }
  type Kept = Required<Pick<TownFile, 'buildings' | 'names' | 'ways' | 'grounds'>> & { trees: Point[]; far: Omit<CityFile['far'], 'unit'>; at: [number, number] }
  const kept = new Map<string, Kept>()
  const at = ([x, z]: Point): [string, Kept] => {
    const [i, k] = [Math.floor(x / side), Math.floor(z / side)]
    const key = `${i}_${k}`
    let square = kept.get(key)
    if (!square) kept.set(key, (square = { buildings: [], names: {}, ways: [], grounds: [], trees: [], far: { buildings: [], ways: [], grounds: [] }, at: [i, k] }))
    return [key, square]
  }
  const box = (ring: Point[]) => boxOf(ring).size[0] * boxOf(ring).size[1]
  const afar = (n: number) => Math.round((n * unit) / FAR.unit)
  /** An outline with few corners, and without the courtyards nobody sees from there; null where it is too small itself. */
  const outlines = (rings: readonly Point[][]): number[][] | null => {
    const [outline, ...holes] = rings
    const round = ringOf(outline, FAR.off, FAR.unit)
    return round && [round, ...holes.filter((hole) => box(hole) > FAR.court).flatMap((hole) => [ringOf(hole, FAR.off, FAR.unit)].filter((ring) => ring !== null))]
  }
  // What is tall is seen from there as well as what is wide: a tower stands out over a town on very little ground.
  const seen = ([height, , , , outline]: TownFile['buildings'][number]) => Math.max(box(points(outline)), (height * unit) ** 2 / 4)
  const farBuildings = largest(buildings.map(seen), FAR.most.buildings, FAR.building)
  const farGrounds = largest(grounds.map((row) => (GROUNDS[row[0]] === 'square' ? 0 : box(points(row[1])))), FAR.most.grounds, FAR.court)
  // The widest first: of a large town the main roads and railways, of a very large one the widest of those, and the longest of as wide.
  const lengths = ways.map((row) => points(row[2]).reduce((sum, [x, z], i, line) => (i ? sum + Math.hypot(x - line[i - 1][0], z - line[i - 1][1]) : 0), 0))
  const farWays = largest(ways.map((row) => (WAYS[row[0]] === 'walk' ? 0 : row[1])), FAR.most.ways, 0, lengths)
  const named: CityFile['named'] = { ids: [], buildings: [], names: {} }
  buildings.forEach((row, i) => {
    const [height, foot, known, what, ...rings] = row
    const shapes = rings.map(points)
    const [key, square] = at(boxOf(shapes[0]).middle)
    if (Object.hasOwn(names, i)) {
      square.names[square.buildings.length] = names[i]
      named.names[named.ids.length] = names[i]
      named.ids.push(idIn(key, square.buildings.length))
      named.buildings.push(row)
    }
    square.buildings.push(row)
    const far = farBuildings.has(i) && afar(height) > 0 ? outlines(shapes) : null
    if (far) square.far.buildings.push([afar(height), afar(foot), known, what, ...far])
  })
  for (const [i, row] of ways.entries()) {
    const line = points(row[2])
    const [, square] = at(boxOf(line).middle)
    square.ways.push(row)
    if (farWays.has(i)) square.far.ways.push([row[0], Math.max(1, afar(row[1])), packed(simplified(line, FAR.off), FAR.unit)])
  }
  for (const [i, row] of grounds.entries()) {
    const [what, ...rings] = row
    const shapes = rings.map(points)
    const [, square] = at(boxOf(shapes[0]).middle)
    square.grounds.push(row)
    const far = farGrounds.has(i) ? outlines(shapes) : null
    if (far) square.far.grounds.push([what, ...far])
  }
  for (const tree of points(trees)) at(tree)[1].trees.push(tree)
  const squares = new Map<string, TownFile>()
  const far: CityFile['far'] = { unit: FAR.unit, buildings: [], ways: [], grounds: [] }
  const list: CityFile['squares'] = []
  for (const [key, { buildings, names, ways, grounds, trees, far: seen, at }] of [...kept].sort(([, a], [, b]) => a.at[1] - b.at[1] || a.at[0] - b.at[0])) {
    squares.set(key, { form: 1, ...plain, buildings, ...(Object.keys(names).length ? { names } : {}), ways, grounds, trees: packed(trees, unit) })
    list.push([...at, seen.buildings.length, seen.ways.length, seen.grounds.length])
    far.buildings.push(...seen.buildings)
    far.ways.push(...seen.ways)
    far.grounds.push(...seen.grounds)
  }
  const unknown = buildings.filter((row) => HEIGHTS[row[2]] === 'guessed')
  return { city: { form: 2, ...head, side, count: buildings.length, guessed: unknown.length, guess: (unknown[0]?.[0] ?? 0) * unit, squares: list, far, named }, squares }
}

/** Whether what was fetched is a town in squares; `readTown` reads the others. */
export const isCity = (value: unknown): value is CityFile => typeof value === 'object' && value !== null && (value as { form?: unknown }).form === 2

/** Reads the file of a town in squares, laid on a model's plan as `readTown` lays one. Throws with what is wrong. */
export function readCity(file: CityFile, anchor?: Anchor): City {
  if (!(file.side >= SIDES[0] && file.side <= SIDES[1])) throw new Error(`"side" is not ${SIDES[0]} to ${SIDES[1]} metres`)
  if (!Array.isArray(file.squares) || !file.far || !Array.isArray(file.named?.ids)) throw new Error('it lacks "squares", "far" or "named"')
  const { origin, north, title, credit, link } = file
  const head = { form: 1 as const, title, credit, link, origin, north }
  const relief = file.relief && new Relief(file.relief, file, anchor)
  const far = readTown({ ...head, ...file.far }, anchor, relief)
  const lay = planOf(file, anchor)
  const squares = new Map<string, CitySquare>()
  let [b, w, g] = [0, 0, 0]
  file.squares.forEach((row, n) => {
    if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isInteger)) throw new Error(`squares[${n}]: expected five whole numbers`)
    const [i, k, buildings, ways, grounds] = row
    const key = `${i}_${k}`
    squares.set(key, {
      key,
      middle: lay((i + 0.5) * file.side, (k + 0.5) * file.side),
      far: { ...far, buildings: far.buildings.slice(b, (b += buildings)), ways: far.ways.slice(w, (w += ways)), grounds: far.grounds.slice(g, (g += grounds)), trees: [] },
    })
  })
  if (b !== far.buildings.length || w !== far.ways.length || g !== far.grounds.length) throw new Error('"squares" and "far" do not agree')
  const named = readTown({ ...head, unit: file.unit, buildings: file.named.buildings, names: file.named.names }, anchor, relief).buildings
  if (named.length !== file.named.ids.length) throw new Error('"named" has not as many buildings as ids')
  return {
    title: far.title,
    credit: far.credit,
    ...(far.link ? { link: far.link } : {}),
    side: file.side,
    count: Number(file.count) || 0,
    guessed: Number(file.guessed) || 0,
    guess: Number(file.guess) || 0,
    squares,
    far,
    ...(relief && { relief }),
    named: new Map(named.map((building, n) => [String(file.named.ids[n]), building])),
  }
}

/**
 * The squares that reach into a convex shape on the plan, such as the ground a window shows, the nearest to `from` first.
 * `seen`: where on level ground the middle of one is seen, where the land it lies on is higher or lower.
 */
export function squaresIn(city: City, shape: readonly Point[], [x, z]: Readonly<Point>, seen: (middle: Point) => Point = (middle) => middle): string[] {
  const reach = city.side * Math.SQRT1_2
  // The way round it runs: what is inside lies on the one side of all its edges.
  const area = shape.reduce((sum, [ax, az], i) => sum + ax * shape[(i + 1) % shape.length][1] - az * shape[(i + 1) % shape.length][0], 0)
  const side = Math.sign(area) || 1
  const within = ([px, pz]: Point) =>
    shape.every(([ax, az], i) => {
      const [bx, bz] = shape[(i + 1) % shape.length]
      const long = Math.hypot(bx - ax, bz - az)
      return long < 1e-9 || (side * ((bx - ax) * (pz - az) - (bz - az) * (px - ax))) / long > -reach
    })
  const far = ({ middle }: CitySquare) => Math.hypot(middle[0] - x, middle[1] - z)
  return [...city.squares.values()].filter((s) => within(seen(s.middle))).sort((a, b) => far(a) - far(b)).map((s) => s.key)
}

/** The squares within so many metres of a point. */
export const squaresNear = (city: City, [x, z]: Readonly<Point>, reach: number) =>
  [...city.squares.values()].filter(({ middle }) => Math.hypot(middle[0] - x, middle[1] - z) < reach + city.side * Math.SQRT1_2).map((s) => s.key)
