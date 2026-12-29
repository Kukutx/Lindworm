import { readFileSync } from 'node:fs'
import { entitiesOf, readDxf, readGeoJson, structuresOf } from '../src/twin/plan.ts'

/**
 * A plan drawn elsewhere as a piece of a model file (docs/MODELS.md, "From a map or a drawing"):
 *
 *   npm run -s plan -- fields.geojson --type field --place FARM --property crop=crop_name > fields.json
 *   npm run -s plan -- hall.dxf --layer WALLS --as structures --height 3 > walls.json
 *
 * What it makes goes to stdout, what it has to say to stderr.
 */
const HELP = `npm run -s plan -- <file.geojson | file.dxf> [options]

  --as entities|structures   things of a type (default), or walls and buildings that never change
  --type NAME                the type of the things
  --place ID, --floor ID     where they stand
  --id "F-{n}"               their ids: {n} counts, {name} is their name there, any other word a property
  --property KEY=FROM        a property of the type, read from one of the map's (again for each)
  --height, --width          metres, or for things the property that has them; --width is of lines
  --color "#cfd6ea"          of structures
  --layer NAME               only this layer of a drawing (again for each)
  --where KEY[=VALUE]        only what has this property, or this value of it (again: each has to hold)
  --within METRES            leave out corners that lie less than this off the line
  --origin LAT,LON | X,Y     the point that becomes the model's origin; the middle of it all, without one
  --north DEGREES            of a map: the compass direction the plan's far side looks in
  --scale METRES             of a drawing: metres in one of its units, where its header is wrong or silent`

const fail = (why: string): never => {
  console.error(why)
  process.exit(1)
}
const [file, ...rest] = process.argv.slice(2)
if (!file || file === '--help') {
  console.error(HELP)
  process.exit(file ? 0 : 1)
}
const given = new Map<string, string[]>()
for (let i = 0; i < rest.length; i += 2) {
  const key = rest[i].replace(/^--/, '')
  if (!rest[i].startsWith('--') || !HELP.includes(`--${key}`) || rest[i + 1] === undefined) fail(`${rest[i]}: no such option, or nothing after it\n\n${HELP}`)
  given.set(key, [...(given.get(key) ?? []), rest[i + 1]])
}
const one = (key: string) => given.get(key)?.at(-1)
const number = (key: string) => {
  const text = one(key)
  if (text === undefined) return undefined
  return Number.isFinite(Number(text)) ? Number(text) : fail(`--${key}: "${text}" is no number`)
}
const either = (key: string) => (one(key) !== undefined && !Number.isFinite(Number(one(key))) ? one(key) : number(key))
const pair = (key: string): [number, number] | undefined => {
  const text = one(key)
  if (text === undefined) return undefined
  const both = text.split(',').map(Number)
  return both.length === 2 && both.every(Number.isFinite) ? [both[0], both[1]] : fail(`--${key}: expected two numbers with a comma between them`)
}

try {
  const text = readFileSync(file, 'utf8')
  const { drawn: all, left } = /\.dxf$/i.test(file) ? readDxf(text, { scale: number('scale'), origin: pair('origin') }) : readGeoJson(JSON.parse(text), { origin: pair('origin'), north: number('north') })
  const layers = given.get('layer')
  const wanted = (given.get('where') ?? []).map((w): [string, string | undefined] => (w.includes('=') ? [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)] : [w, undefined]))
  const drawn = all.filter((d) => (!layers || layers.includes(d.layer)) && wanted.every(([key, value]) => Object.hasOwn(d.properties, key) && (value === undefined || String(d.properties[key]) === value)))
  if (!drawn.length) fail(`nothing is left of it. Its ${wanted.length ? `properties are: ${[...new Set(all.flatMap((d) => Object.keys(d.properties)))].join(', ')}` : `layers are: ${[...new Set(all.map((d) => d.layer))].join(', ')}`}`)
  const within = number('within')
  if (one('as') === 'structures') process.stdout.write(`${JSON.stringify({ structures: structuresOf(drawn, { height: number('height'), width: number('width'), color: one('color'), within }) })}\n`)
  else {
    const properties = Object.fromEntries((given.get('property') ?? []).map((p): [string, string] => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))
    const type = one('type') ?? fail('--type: which type of the model they are')
    const entities = entitiesOf(drawn, { type, place: one('place'), floor: one('floor'), id: one('id'), properties, height: either('height'), width: either('width'), within })
    process.stdout.write(`${JSON.stringify({ entities })}\n`)
    if (entities.length < drawn.length) left.push(`too small to draw (${drawn.length - entities.length})`)
  }
  const kinds = { points: drawn.filter((d) => d.points.length === 1).length, lines: drawn.filter((d) => d.points.length > 1 && !d.closed).length, outlines: drawn.filter((d) => d.closed).length }
  console.error(`${kinds.outlines} outlines, ${kinds.lines} lines and ${kinds.points} points${left.length ? `; left out: ${left.join(', ')}` : ''}`)
} catch (error) {
  fail(`${file}: ${error instanceof Error ? error.message : String(error)}`)
}
