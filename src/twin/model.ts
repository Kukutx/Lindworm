import { compile, formulasIn, type Value } from './expression'

/**
 * A twin described as data: what kinds of things there are, what is known of each, how they look, what may be done to
 * them, what to watch for, and where they stand. Everything the view shows of a model comes from here, so another
 * business is another file and not another program (`docs/MODELS.md`).
 *
 * Places are in metres on one ground plan, x to the right and z towards the viewer; what stands in a place is
 * positioned from that place's own origin. Headings are degrees: 0 faces +z, 90 faces +x. Colours are CSS hex.
 */
export interface TwinModel {
  /** Editors: `waretrack.model.schema.json`. Ignored. */
  $schema?: string
  id: string
  /** The words after the product's name in the page's title: "Plant operations". */
  title: string
  /** One sentence for an assistant: what this is a model of. */
  about?: string
  clock?: {
    /** Minutes since midnight the demo opens at. */
    start?: number
    /** Minutes that pass in a real second of the demo. */
    rate?: number
  }
  places: PlaceModel[]
  types: Record<string, TypeModel>
  routes?: Record<string, RouteModel>
  entities: EntityModel[]
  kpis?: KpiModel[]
  rules?: RuleModel[]
  levers?: LeverModel[]
  /** The model's own words in other languages, keyed by the words as written in it. */
  messages?: Record<string, Record<string, string>>
}

export type Tone = 'green' | 'blue' | 'amber' | 'grey' | 'red'
export const TONES: readonly Tone[] = ['green', 'blue', 'amber', 'grey', 'red']

export interface PlaceModel {
  id: string
  name: string
  kind?: string
  address?: string
  accent?: string
  /** World position of the middle of its floor, [x, z]. */
  origin: [number, number]
  /** Its ground, [width, depth]. */
  size: [number, number]
  /** Buildings, walls, tanks: what stands there and never changes. */
  structures?: PartModel[]
  zones?: ZoneModel[]
  /** The home view: what it looks at (from the origin), how close (px per metre) and the heading in degrees. */
  view?: { focus?: [number, number]; zoom?: number; turn?: number }
  /** The one figure of its plate, 0 to 100, and what to call it. */
  measure?: { value: string; label: string }
  /** The line under it: words with formulas. */
  line?: string
}

/** A marked part of a place's floor. */
export interface ZoneModel {
  label?: string
  at: [number, number]
  size: [number, number]
  color?: string
}

export type Shape = 'box' | 'cylinder' | 'cone' | 'sphere'

/** One solid of a thing's body. */
export interface PartModel {
  shape?: Shape
  /** Box [width, height, depth]; cylinder and cone [diameter, height] or [top, height, bottom]; sphere [diameter]. */
  size: number[]
  /** Where its foot's middle stands, [x, y, z]. */
  at?: [number, number, number]
  /** Degrees about x, y and z. */
  turn?: [number, number, number]
  color?: string
  /** How far its edges are rounded, in metres. */
  round?: number
  /** Drawn in the colour of the thing's status. */
  status?: boolean
  /** Several, a step apart along each axis. */
  repeat?: { count: [number, number, number]; step: [number, number, number] }
  /** Turns about its own foot: revolutions a minute. */
  spin?: { axis?: 'x' | 'y' | 'z'; rpm: string }
  /** Grown upwards from its foot to this share of its height: 0 to 1. */
  level?: string
  /** Moved by this much, all of it at 1. */
  slide?: { by: [number, number, number]; to: string }
  /** Turned by this many degrees about its foot. */
  lean?: { axis?: 'x' | 'y' | 'z'; degrees: string }
  /** Drawn only while this holds. */
  when?: string
}

export interface PropertyModel {
  label: string
  kind?: 'number' | 'text' | 'flag' | 'ref'
  unit?: string
  decimals?: number
  /** Both set: drawn as a bar. */
  min?: number
  max?: number
  initial?: Value
  /** What each value is called, where the value itself is a code. */
  names?: Record<string, string>
  /** Its recent past is drawn on the card, and may be followed ahead. */
  chart?: boolean
  /** What to say of where it is heading: minutes until it meets `reach`. */
  forecast?: { reach: string; label: string }[]
  /** Known to formulas and to the host, not shown. */
  hidden?: boolean
}

export interface StatusModel {
  /** Gives the name of one of `states`. */
  value: string
  states: Record<string, { label: string; tone: Tone; /** Said in the feed when it becomes so. */ say?: string }>
}

export interface CommandModel {
  label: string
  /** While this does not hold, the command is refused. */
  when?: string
  /** What it does in the demo: a property and the formula of its new value. A backend decides for itself. */
  set: Record<string, string>
  /** Said in the feed once done. */
  say?: string
}

export interface TypeModel {
  label: string
  plural?: string
  icon?: string
  /** The box round one: width, height, depth. */
  size: [number, number, number]
  parts: PartModel[]
  properties?: Record<string, PropertyModel>
  status?: StatusModel
  /** The second line of its name pill. The status's words, without one. */
  line?: string
  /** Whether it has a list of its own, and the properties the list shows. */
  list?: { columns: string[] } | false
  /** How close the camera goes to one, px per metre. */
  zoom?: number
  commands?: Record<string, CommandModel>
  /** The demo's part: what becomes of each property in a step of `dt` minutes, in this order. */
  simulate?: Record<string, string>
  /** Metres a minute along its route. */
  speed?: string
}

export interface RouteModel {
  place?: string
  points: [number, number][]
  /** Back to the first point from the last, else there and back. */
  loop?: boolean
  /** Waits at a point, in minutes. */
  stops?: { at: number; minutes: string; set?: Record<string, string> }[]
}

export interface EntityModel {
  /** With `repeat`, `{n}` in it counts. */
  id: string
  type: string
  place?: string
  /** [x, z] or [x, z, heading]. */
  at?: [number, number] | [number, number, number]
  /** How high it stands. */
  y?: number
  route?: string
  /** How far along its route it starts, 0 to 1. */
  along?: number
  properties?: Record<string, Value>
  repeat?: { count: number; columns?: number; step: [number, number]; from?: number; pad?: number }
}

export interface KpiModel {
  key: string
  label: string
  short?: string
  icon?: string
  value: string
  unit?: string
  decimals?: number
  /** A share of 1, written as a percentage. */
  percent?: boolean
  sub?: string
  /** Which way is good. */
  better?: 'more' | 'less'
  /** Followed by a what-if. */
  project?: boolean
}

export interface RuleModel {
  id: string
  type: string
  when: string
  /** Minutes it has to hold before anyone is told. */
  for?: number
  /** What ends it, where that is not simply `when` no longer holding: keeps a figure on the edge from ringing twice. */
  until?: string
  severity: 'critical' | 'warning' | 'info'
  text: string
}

/** An assumption a what-if can change: `lever('demand')` in a formula. */
export interface LeverModel {
  key: string
  label: string
  unit?: string
  min: number
  max: number
  step: number
  now: number
}

/* ---------------------------------------------------------------- */
/*  Reading one                                                       */
/* ---------------------------------------------------------------- */
export interface ReadModel {
  model: TwinModel | null
  /** Everything wrong with it, each with where it stands. */
  problems: string[]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Names a formula can say, and no key of an object's own workings. */
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
const COLOR = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i
const ID = /^[^\s{}"'<>][^{}"'<>]{0,79}$/
/** Most things one model may have: past it a file is a mistake, or too much for one view. */
export const MAX_ENTITIES = 5000

/**
 * Checks a model file and gives it back with its repeated entities written out. A file with anything wrong in it is
 * not used at all: half a plant on the screen would say something untrue. All that is wrong is listed at once.
 */
export function readModel(value: unknown): ReadModel {
  const problems: string[] = []
  const say = (where: string, what: string) => void (problems.length < 50 && problems.push(`${where}: ${what}`))
  if (!isObject(value)) return { model: null, problems: ['the model is not an object'] }
  const model = value as unknown as TwinModel

  const formula = (where: string, source: unknown) => {
    if (typeof source === 'number' || typeof source === 'boolean') return
    if (typeof source !== 'string') return say(where, 'expected a formula')
    try {
      compile(source)
    } catch (error) {
      say(where, (error as Error).message)
    }
  }
  const words = (where: string, text: unknown, required = true) => {
    if (text === undefined && !required) return
    if (typeof text !== 'string' || !text.trim()) return say(where, 'expected some text')
    for (const source of formulasIn(text)) formula(where, source)
  }
  const numbers = (where: string, list: unknown, ...lengths: number[]): list is number[] => {
    if (Array.isArray(list) && lengths.includes(list.length) && list.every((n) => typeof n === 'number' && Number.isFinite(n))) return true
    say(where, `expected ${lengths.join(' or ')} numbers`)
    return false
  }
  const color = (where: string, text: unknown) => void (text !== undefined && !(typeof text === 'string' && COLOR.test(text)) && say(where, 'expected a colour such as "#2f5cea"'))
  const entries = (where: string, map: unknown, each: (key: string, value: Record<string, unknown>) => void) => {
    if (map === undefined) return
    if (!isObject(map)) return say(where, 'expected an object')
    for (const [key, item] of Object.entries(map)) {
      if (!NAME.test(key)) say(`${where}.${key}`, 'a name starts with a letter and has letters, digits and _ only')
      else if (!isObject(item)) say(`${where}.${key}`, 'expected an object')
      else each(key, item)
    }
  }
  const list = (where: string, items: unknown, each: (item: Record<string, unknown>, where: string) => void, required = false) => {
    if (items === undefined && !required) return
    if (!Array.isArray(items)) return say(where, 'expected a list')
    items.forEach((item, i) => (isObject(item) ? each(item, `${where}[${i}]`) : say(`${where}[${i}]`, 'expected an object')))
  }
  const sets = (where: string, map: unknown, properties: Record<string, unknown>) => {
    if (!isObject(map)) return say(where, 'expected properties and formulas')
    for (const [key, source] of Object.entries(map)) {
      if (!Object.hasOwn(properties, key)) say(`${where}.${key}`, 'no such property')
      formula(`${where}.${key}`, source)
    }
  }
  const part = (where: string, p: Record<string, unknown>) => {
    const shape = p.shape ?? 'box'
    if (shape === 'box') numbers(`${where}.size`, p.size, 3)
    else if (shape === 'cylinder' || shape === 'cone') numbers(`${where}.size`, p.size, 2, 3)
    else if (shape === 'sphere') numbers(`${where}.size`, p.size, 1)
    else say(`${where}.shape`, 'expected box, cylinder, cone or sphere')
    if (p.at !== undefined) numbers(`${where}.at`, p.at, 3)
    if (p.turn !== undefined) numbers(`${where}.turn`, p.turn, 3)
    color(`${where}.color`, p.color)
    if (p.repeat !== undefined) {
      if (!isObject(p.repeat)) say(`${where}.repeat`, 'expected count and step')
      else {
        if (numbers(`${where}.repeat.count`, p.repeat.count, 3) && p.repeat.count.reduce((a, n) => a * Math.max(1, n), 1) > 400) say(`${where}.repeat.count`, 'more than 400 of one part')
        numbers(`${where}.repeat.step`, p.repeat.step, 3)
      }
    }
    for (const [key, field] of [['spin', 'rpm'], ['slide', 'to'], ['lean', 'degrees']] as const) {
      const motion = p[key]
      if (motion === undefined) continue
      if (!isObject(motion)) say(`${where}.${key}`, 'expected an object')
      else {
        formula(`${where}.${key}.${field}`, motion[field])
        if (key === 'slide') numbers(`${where}.slide.by`, motion.by, 3)
      }
    }
    for (const key of ['level', 'when']) if (p[key] !== undefined) formula(`${where}.${key}`, p[key])
  }

  if (typeof model.id !== 'string' || !NAME.test(model.id.replace(/-/g, '_'))) say('id', 'expected letters, digits, - and _')
  words('title', model.title)

  const places = new Set<string>()
  list('places', model.places, (p, where) => {
    if (typeof p.id !== 'string' || !ID.test(p.id)) return say(`${where}.id`, 'expected an id')
    if (places.has(p.id)) say(`${where}.id`, `"${p.id}" is already a place`)
    places.add(p.id)
    words(`${where}.name`, p.name)
    numbers(`${where}.origin`, p.origin, 2)
    if (numbers(`${where}.size`, p.size, 2) && Math.min(...p.size) <= 0) say(`${where}.size`, 'has to be more than nothing')
    color(`${where}.accent`, p.accent)
    list(`${where}.structures`, p.structures, (s, at) => part(at, s))
    list(`${where}.zones`, p.zones, (z, at) => {
      numbers(`${at}.at`, z.at, 2)
      numbers(`${at}.size`, z.size, 2)
      color(`${at}.color`, z.color)
    })
    if (p.measure !== undefined) formula(`${where}.measure.value`, (p.measure as { value?: unknown }).value)
    words(`${where}.line`, p.line, false)
  }, true)
  if (Array.isArray(model.places) && !model.places.length) say('places', 'needs at least one')

  entries('types', model.types, (name, type) => {
    const where = `types.${name}`
    if (name === 'site') say(where, '"site" is the word for a place')
    words(`${where}.label`, type.label)
    numbers(`${where}.size`, type.size, 3)
    list(`${where}.parts`, type.parts, (p, at) => part(at, p), true)
    const properties = isObject(type.properties) ? type.properties : {}
    entries(`${where}.properties`, type.properties, (key, p) => {
      words(`${where}.properties.${key}.label`, p.label)
      if (p.kind !== undefined && !['number', 'text', 'flag', 'ref'].includes(p.kind as string)) say(`${where}.properties.${key}.kind`, 'expected number, text, flag or ref')
      if (p.forecast !== undefined) list(`${where}.properties.${key}.forecast`, p.forecast, (f, at) => (formula(`${at}.reach`, f.reach), words(`${at}.label`, f.label)))
    })
    if (type.status !== undefined) {
      const status = type.status as unknown as Record<string, unknown>
      formula(`${where}.status.value`, status.value)
      entries(`${where}.status.states`, status.states, (key, s) => {
        words(`${where}.status.states.${key}.label`, s.label)
        if (!TONES.includes(s.tone as Tone)) say(`${where}.status.states.${key}.tone`, `expected ${TONES.join(', ')}`)
        words(`${where}.status.states.${key}.say`, s.say, false)
      })
    }
    words(`${where}.line`, type.line, false)
    if (isObject(type.list)) for (const key of (type.list.columns as unknown[]) ?? []) if (!Object.hasOwn(properties, String(key))) say(`${where}.list.columns`, `no property "${String(key)}"`)
    entries(`${where}.commands`, type.commands, (key, c) => {
      words(`${where}.commands.${key}.label`, c.label)
      if (c.when !== undefined) formula(`${where}.commands.${key}.when`, c.when)
      sets(`${where}.commands.${key}.set`, c.set, properties)
      words(`${where}.commands.${key}.say`, c.say, false)
    })
    if (type.simulate !== undefined) sets(`${where}.simulate`, type.simulate, properties)
    if (type.speed !== undefined) formula(`${where}.speed`, type.speed)
  })
  if (!isObject(model.types)) say('types', 'expected an object')
  const types = isObject(model.types) ? model.types : {}

  entries('routes', model.routes, (name, route) => {
    const points = route.points
    if (!Array.isArray(points) || points.length < 2) say(`routes.${name}.points`, 'needs at least two points')
    else points.forEach((p, i) => numbers(`routes.${name}.points[${i}]`, p, 2))
    list(`routes.${name}.stops`, route.stops, (s, at) => {
      if (!Number.isInteger(s.at) || !Array.isArray(points) || (s.at as number) < 0 || (s.at as number) >= points.length) say(`${at}.at`, 'expected the number of one of the points, from 0')
      formula(`${at}.minutes`, s.minutes)
      if (isObject(s.set)) for (const [key, source] of Object.entries(s.set)) formula(`${at}.set.${key}`, source)
    })
  })

  const entities: EntityModel[] = []
  const ids = new Set<string>()
  const add = (entity: EntityModel, where: string) => {
    if (ids.has(entity.id)) say(`${where}.id`, `"${entity.id}" is there twice`)
    ids.add(entity.id)
    entities.push(entity)
  }
  list('entities', model.entities, (raw, where) => {
    const e = raw as unknown as EntityModel
    if (typeof e.id !== 'string' || !ID.test(e.id.replace('{n}', '0'))) return say(`${where}.id`, 'expected an id')
    if (!Object.hasOwn(types, e.type)) return say(`${where}.type`, `no type "${e.type}"`)
    if (e.place !== undefined && !places.has(e.place)) say(`${where}.place`, `no place "${e.place}"`)
    if (e.at !== undefined) numbers(`${where}.at`, e.at, 2, 3)
    if (e.route !== undefined && !(isObject(model.routes) && Object.hasOwn(model.routes, e.route))) say(`${where}.route`, `no route "${e.route}"`)
    if (e.at === undefined && e.route === undefined) say(`${where}.at`, 'needs a position or a route')
    for (const key of Object.keys(e.properties ?? {})) if (!Object.hasOwn(types[e.type].properties ?? {}, key)) say(`${where}.properties.${key}`, 'no such property')
    if (!e.repeat) return add(e, where)
    const { count, columns = count, step, from = 1, pad = 2 } = e.repeat
    if (!Number.isInteger(count) || count < 1 || !numbers(`${where}.repeat.step`, step, 2)) return say(`${where}.repeat`, 'expected a count and a step')
    if (!e.id.includes('{n}')) return say(`${where}.id`, 'needs {n} in it to be repeated')
    if (count > MAX_ENTITIES) return say(`${where}.repeat.count`, `more than ${MAX_ENTITIES}`)
    const [x, z, heading = 0] = e.at ?? [0, 0]
    for (let i = 0; i < count; i++) {
      const { repeat: _, ...one } = e
      add({ ...one, id: e.id.replace('{n}', String(from + i).padStart(pad, '0')), at: [x + (i % columns) * step[0], z + Math.floor(i / columns) * step[1], heading] }, where)
    }
  }, true)
  if (entities.length > MAX_ENTITIES) say('entities', `more than ${MAX_ENTITIES}`)

  list('kpis', model.kpis, (k, where) => {
    if (typeof k.key !== 'string' || !NAME.test(k.key)) say(`${where}.key`, 'expected a name')
    words(`${where}.label`, k.label)
    formula(`${where}.value`, k.value)
    words(`${where}.sub`, k.sub, false)
  })
  list('rules', model.rules, (r, where) => {
    if (typeof r.id !== 'string' || !NAME.test(r.id.replace(/-/g, '_'))) say(`${where}.id`, 'expected a name')
    if (!Object.hasOwn(types, r.type as string)) say(`${where}.type`, `no type "${String(r.type)}"`)
    formula(`${where}.when`, r.when)
    if (r.until !== undefined) formula(`${where}.until`, r.until)
    if (!['critical', 'warning', 'info'].includes(r.severity as string)) say(`${where}.severity`, 'expected critical, warning or info')
    words(`${where}.text`, r.text)
  })
  list('levers', model.levers, (l, where) => {
    if (typeof l.key !== 'string' || !NAME.test(l.key)) say(`${where}.key`, 'expected a name')
    words(`${where}.label`, l.label)
    for (const key of ['min', 'max', 'step', 'now']) if (typeof l[key] !== 'number' || !Number.isFinite(l[key])) say(`${where}.${key}`, 'expected a number')
  })

  return problems.length ? { model: null, problems } : { model: { ...model, entities }, problems }
}
