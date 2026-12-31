import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readGeoJson, type Drawn } from '../src/twin/plan.ts'
import { isCityJson, readCityJson } from '../src/twin/cityJson.ts'
import { cutTown, fileOf } from '../src/twin/cityTiles.ts'
import { heightsKnown, makeTown, type TownFile } from '../src/twin/town.ts'

/**
 * A town around a model, made of open maps (docs/MODELS.md, "A town around it"):
 *
 *   npm run -s town -- --origin 44.4938,11.3426 --radius 1700 --title Bologna --credit "© OpenStreetMap contributors" \
 *     --buildings building.geojson --ways segment.geojson --grounds land_use.geojson --trees land.geojson --out bologna.json
 */
const HELP = `npm run -s town -- --origin LAT,LON --buildings file.geojson --out town.json [options]

  --origin LAT,LON     the middle of the town: the origin of the plan
  --buildings FILE     outlines, with "height" or "num_floors" (Overture, or OpenStreetMap's building:levels), or a
                       city model in CityJSON (again for each file)
  --origin-at X,Y      where the origin lies in the coordinates of a city model, if these are in a system not known here
  --names FILE         another map of the same buildings: what they are called and what they are, and how high those
                       are of which the first says nothing
  --parts FILE         pieces of buildings with heights of their own
  --ways FILE          roads and railways
  --grounds FILE       parks, squares, water (again for each file)
  --trees FILE         points; of a map with more in it, those of the class "tree"
  --relief FILE        points and contours with their height over the sea (again for each file): the ground is not level
  --relief-from KEY    the property that has that height, where it has a name of its own
  --relief-cell METRES how far apart the heights are that are kept (50)
  --radius METRES      only what lies within this of the origin
  --within FILE        only what lies in one of these outlines, such as the districts of a municipality
  --height METRES      of a building nobody says the height of (9)
  --height-from KEY    the property of the buildings that has their height, where it has a name of its own
  --north DEGREES      the compass direction the plan's far side looks in
  --title, --credit, --licence   what it is called, who drew the maps, and the SPDX name of their licence
  --link ADDRESS       where they say on what terms the maps may be used
  --tile METRES        cut into squares of this size, for a town too large to be loaded whole: --out is then the file that
                       names them, and they go in a folder of its name beside it
  --out FILE

npm run -s town -- --cut town.json --tile METRES --out FILE   cuts one that is made already`

const fail = (why: string): never => {
  console.error(why)
  process.exit(1)
}
const args = process.argv.slice(2)
const options = new Set(HELP.match(/--[a-z-]+/g))
if (!args.length || args[0] === '--help') {
  console.error(HELP)
  process.exit(args.length ? 0 : 1)
}
const given = new Map<string, string[]>()
for (let i = 0; i < args.length; i += 2) {
  const key = args[i].replace(/^--/, '')
  if (!options.has(args[i]) || args[i + 1] === undefined) fail(`${args[i]}: no such option, or nothing after it\n\n${HELP}`)
  given.set(key, [...(given.get(key) ?? []), args[i + 1]])
}
const one = (key: string) => given.get(key)?.at(-1)
const number = (key: string) => {
  const text = one(key)
  if (text === undefined) return undefined
  return Number.isFinite(Number(text)) ? Number(text) : fail(`--${key}: "${text}" is no number`)
}
const need = (key: string) => one(key) ?? fail(`--${key} is needed\n\n${HELP}`)

// A row to a line: a change to it can be read as one.
const lines = (list: readonly unknown[] = []) => `[\n${list.map((row) => JSON.stringify(row)).join(',\n')}\n]`
/** Writes a town as one file, or cut into squares. */
function write(town: TownFile) {
  const out = need('out')
  const land = (relief: TownFile['relief']) => (relief ? `"relief":{"cell":${relief.cell},"unit":${relief.unit},"rows":${lines(relief.rows)}},\n` : '')
  const plain = ({ buildings, ways, grounds, relief, ...head }: TownFile) => `${JSON.stringify(head).slice(0, -1)},\n${land(relief)}"buildings":${lines(buildings)},\n"ways":${lines(ways)},\n"grounds":${lines(grounds)}}\n`
  const known = heightsKnown(town)
  const said = `${town.buildings.length} buildings (height measured ${known.measured}, from storeys ${known.storeys}, guessed ${known.guessed}), ${town.ways?.length} ways, ${town.grounds?.length} grounds, ${(town.trees?.length ?? 0) / 2} trees${town.relief ? `, ground at ${town.relief.rows.reduce((n, row) => n + row.length - 2, 0)} places` : ''}`
  const side = number('tile')
  if (side === undefined) {
    const text = plain(town)
    writeFileSync(out, text)
    return console.error(`${said}; ${Math.round(text.length / 1024)} KB`)
  }
  if (!out.endsWith('.json')) fail('--out: a town in squares is a .json file, with a folder of its name beside it')
  const folder = out.slice(0, -'.json'.length)
  const { city, squares } = cutTown(town, side)
  mkdirSync(folder, { recursive: true })
  let most = 0
  for (const [key, square] of squares) {
    const text = plain(square)
    most = Math.max(most, text.length)
    writeFileSync(fileOf(out, key), text)
  }
  const { far, named, squares: list, relief, ...head } = city
  const text = `${JSON.stringify(head).slice(0, -1)},\n${land(relief)}"squares":${JSON.stringify(list)},\n"named":{"ids":${JSON.stringify(named.ids)},"names":${JSON.stringify(named.names)},"buildings":${lines(named.buildings)}},\n"far":{"unit":${far.unit},"buildings":${lines(far.buildings)},\n"ways":${lines(far.ways)},\n"grounds":${lines(far.grounds)}}}\n`
  writeFileSync(out, text)
  console.error(`${said}; ${squares.size} squares of ${side} m, the largest ${Math.round(most / 1024)} KB; from afar ${far.buildings.length} buildings, ${Math.round(text.length / 1024)} KB`)
}
if (one('cut')) {
  try {
    const town = JSON.parse(readFileSync(need('cut'), 'utf8')) as TownFile
    if (town.form !== 1) fail(`--cut: ${one('cut')} is no town in one piece`)
    if (number('tile') === undefined) fail('--tile is needed with --cut')
    write(town)
  } catch (error) {
    fail(`--cut: ${error instanceof Error ? error.message : String(error)}`)
  }
  process.exit(0)
}
const at = need('origin').split(',').map(Number)
if (at.length !== 2 || !at.every(Number.isFinite)) fail('--origin: expected latitude and longitude with a comma between them')
const origin: [number, number] = [at[0], at[1]]
const north = number('north')
const originAt = one('origin-at')?.split(',').map(Number) as [number, number] | undefined
if (originAt && (originAt.length !== 2 || !originAt.every(Number.isFinite))) fail('--origin-at is two numbers, X,Y')

type Feature = { properties?: Record<string, unknown> | null }
/** What Overture says in objects, as single words: names, and whether a road or a railway is in a tunnel. */
function flat(feature: Feature): Feature {
  const p = feature.properties ?? {}
  const flags = JSON.stringify([p.road_flags, p.rail_flags]) ?? ''
  const name = (p.names as { primary?: unknown } | null | undefined)?.primary
  return { ...feature, properties: { ...p, ...(name ? { name } : {}), ...(/is_tunnel/.test(flags) || (p.tunnel && p.tunnel !== 'no') ? { tunnel: true } : {}) } }
}
const read = (key: string): Drawn[] =>
  (given.get(key) ?? []).flatMap((file) => {
    try {
      const text = readFileSync(file, 'utf8')
      if (key === 'buildings' && isCityJson(text)) {
        const { drawn, left } = readCityJson(text, { origin, north, at: originAt })
        if (left.length) console.error(`${file}: left out ${left.join(', ')}`)
        return drawn
      }
      const json = JSON.parse(text) as { features?: Feature[] }
      return readGeoJson({ ...json, features: json.features?.map(flat) }, { origin, north }).drawn
    } catch (error) {
      return fail(`${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  })

const heightFrom = one('height-from')
const buildings = read('buildings').map((d) => (heightFrom ? { ...d, properties: { ...d.properties, height: d.properties[heightFrom] ?? null } } : d))
const town = makeTown(
  { buildings, names: read('names'), parts: read('parts'), ways: read('ways'), grounds: read('grounds'), trees: read('trees').filter((d) => (d.properties.class ?? d.properties.natural ?? 'tree') === 'tree'), bounds: given.has('within') ? read('within') : undefined, relief: given.has('relief') ? read('relief') : undefined },
  { title: one('title') ?? '', credit: one('credit') ?? '', link: one('link'), licence: one('licence'), origin, north, radius: number('radius'), height: number('height'), reliefCell: number('relief-cell'), reliefKey: one('relief-from') },
)
write(town)
