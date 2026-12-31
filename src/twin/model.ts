import { compile, formulasIn, readPath, referencesOf, SPACE_FUNCTIONS, type Value } from './expression'
import { mappingProblems, type Mapping } from './mapping'
import { settled, stripOf } from './outline'

/**
 * A twin described as data: what kinds of things there are, what is known of each, how they look, what may be done to
 * them, what to watch for, and where they stand. Everything the view shows of a model comes from here, so another
 * business is another file and not another program (`docs/MODELS.md`).
 *
 * Places are in metres on one ground plan, x to the right and z towards the viewer; what stands in a place is
 * positioned from that place's own origin. Headings are degrees: 0 faces +z, 90 faces +x. Colours are CSS hex.
 */
export interface TwinModel {
  /** Editors: `lindworm.model.schema.json`. Ignored. */
  $schema?: string
  /** Which form of model file this is: 1, or nothing. A later one is refused rather than half understood. */
  version?: 1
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
    /** The longest step its formulas are run in, in minutes: 0.5 unless said. Shorter for what is over in seconds. */
    step?: number
  }
  /** Where on the earth its plan lies: what the sun and a town around it go by. */
  geo?: GeoModel
  surroundings?: SurroundingsModel
  /** The address of a file beside this one that says what its figures usually are, hour by hour of the week (`npm run usual`). */
  usual?: string
  /**
   * Public interfaces a view asks by itself, where no backend serves the model: its figures are then real ones, and
   * nothing of it is simulated.
   */
  feeds?: FeedModel[]
  places: PlaceModel[]
  types: Record<string, TypeModel>
  routes?: Record<string, RouteModel>
  flows?: FlowModel[]
  entities: EntityModel[]
  /** The demo's part: what comes in from outside while it runs, and leaves again (`TypeModel.leaves`). */
  arrivals?: ArrivalModel[]
  kpis?: KpiModel[]
  rules?: RuleModel[]
  levers?: LeverModel[]
  /** How many minutes ahead a what-if may be asked for, shortest first. */
  horizons?: number[]
  /** The model's own words in other languages, keyed by the words as written in it. */
  messages?: Record<string, Record<string, string>>
  /**
   * What a deployment has switched off of it: places, and the things listed as standing in them. Never in a file; a
   * backend serves the whole model, so a view has to know what it is to leave out of what it is told.
   */
  off?: { places: readonly string[]; entities: readonly EntityModel[] }
}

export interface GeoModel {
  /** Latitude and longitude of the plan's origin, in degrees. */
  at: [number, number]
  /** The compass direction the far side of the plan looks in, in degrees: 0, north, unless said. */
  north?: number
  /** The IANA name of its time zone: `Europe/Rome`. By the sun, without one. */
  zone?: string
}

/** The town it stands in, from a file of its own (`town.ts`): drawn around its things, and none of them. */
export interface SurroundingsModel {
  /** The address of the town's file, beside the model's own. */
  file: string
  /** What walls and roofs are coloured with, one or another for each building. */
  walls?: string[]
  roofs?: string[]
}

/** An interface anybody may read, asked by the view itself (`publicFeed.ts`). */
export interface FeedModel {
  /** An https address that answers with JSON, and lets other pages read it (CORS). */
  url: string
  /** Seconds between two questions: 120 unless said, 20 at least. */
  every?: number
  /** Whose figures they are, shown beside them, and where they say on what terms they may be used. */
  credit?: string
  link?: string
  /** Where in its answer each thing's id, position and figures are. */
  mapping: Mapping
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
  /** Nothing is drawn of its ground: what stands there covers it, as the streets and blocks of a town do. */
  bare?: boolean
  /** The home view: what it looks at (from the origin), how close (px per metre) and the heading in degrees. */
  view?: { focus?: [number, number]; zoom?: number; turn?: number; /** The storey it opens at; the whole building without one. */ floor?: string }
  /** Its storeys, lowest first. One is shown at a time, or the whole building with its `structures` round it. */
  floors?: FloorModel[]
  /** The one figure of its plate, 0 to 100, and what to call it. */
  measure?: { value: string; label: string }
  /** The line under it: words with formulas. */
  line?: string
  /** The thing in it that speaks for the whole of it: what may be done to that is on the place's own card. */
  desk?: string
}

/** One storey of a place: what stands on it is measured from its own floor. */
export interface FloorModel {
  id: string
  name: string
  /** How high its floor lies, in metres. */
  y: number
  /** Its slab, [width, depth], where that is not the place's whole ground; `at`: its middle. */
  size?: [number, number]
  at?: [number, number]
  structures?: PartModel[]
  zones?: ZoneModel[]
}

/** A marked part of a place's floor. */
export interface ZoneModel {
  label?: string
  at: [number, number]
  size: [number, number]
  color?: string
}

export type Shape = 'box' | 'cylinder' | 'cone' | 'sphere' | 'prism' | 'plan' | 'mesh'

/** One solid of a thing's body. */
export interface PartModel {
  shape?: Shape
  /**
   * Box [width, height, depth]; cylinder and cone [diameter, height] or [top, height, bottom]; sphere [diameter]; prism
   * [height]; plan [height], of a thing's own `outline` or `line`; mesh [width, height, depth], which what the file draws is fitted into, its proportions kept.
   */
  size: number[]
  /** Prism: the corners of its floor plan, [x, z]; and of what is cut out of it. */
  outline?: [number, number][]
  holes?: [number, number][][]
  /** Mesh: the address of a glTF file (`.glb`), beside the model's own. */
  file?: string
  /** Where its foot's middle stands, [x, y, z]. */
  at?: [number, number, number]
  /** Degrees about x, y and z. */
  turn?: [number, number, number]
  color?: string
  /** How far its edges are rounded, in metres. */
  round?: number
  /** Drawn in the colour of the thing's status. */
  status?: boolean
  /** Drawn in a colour between these by a figure: the first at `from`, the last at `to`. Grey while it is unknown. */
  shade?: ShadeModel
  /** Drawn only while the thing is picked: what a camera sees, how far a crane reaches. */
  picked?: boolean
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
  /** Drawn as glass: what stands behind it shows through. */
  glass?: boolean
}

export interface ShadeModel {
  value: string
  from: number
  to: number
  /** From light to dark of one blue, without any. */
  colors?: string[]
  /** What the colours tell, for the key on the place's card. */
  label?: string
  unit?: string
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

/** Something a command has to be told: how far, how fast, which. */
export interface InputModel {
  label: string
  kind?: 'number' | 'text' | 'flag' | 'choice'
  unit?: string
  min?: number
  max?: number
  step?: number
  /** What the form starts with: a formula, often the property it changes. */
  initial?: string
  /** What may be chosen, and what each is called. */
  options?: Record<string, string>
}

export interface CommandModel {
  label: string
  /** What it has to be told, by name: `input.speed` in its formulas. */
  inputs?: Record<string, InputModel>
  /** While this does not hold, the command is refused. */
  when?: string
  /**
   * What it does in the demo: a property and the formula of its new value. A backend decides for itself. `light.on`
   * is that of every light in its place, `light[room].on` of those whose `room` names it, and the formula is then
   * worked out for each of them.
   */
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
  /** Its body, part by part; a plain box of its size, in the colour of its state, where none is given. */
  parts?: PartModel[]
  properties?: Record<string, PropertyModel>
  status?: StatusModel
  /** The property that says what one is called: shown where its id would be. For things whose id is a serial number. */
  title?: string
  /** The second line of its name pill. The status's words, without one. */
  line?: string
  /** Whether it has a list of its own, and the properties the list shows. */
  list?: { columns: string[] } | false
  /** How close the camera goes to one, px per metre. */
  zoom?: number
  commands?: Record<string, CommandModel>
  /** The demo's part: what becomes of each property in a step of `dt` minutes, in this order. */
  simulate?: Record<string, string>
  /** Metres a minute along its route, or on its way to where it stands. */
  speed?: string
  /**
   * The `ref` property that names what it stands at, in or on: a patient's bed, a pallet's truck. It is drawn there, goes
   * where that goes, and is in the same place and on the same floor. While the property is empty it stays where it is.
   */
  stands?: string
  /** Where things stand that stand here, from its own middle: [x, z] or [x, z, y]. In rows across its floor without any. */
  spots?: ([number, number] | [number, number, number])[]
  /** The demo's part: once this holds, it is gone. */
  leaves?: string
  /** Minutes without a report from the backend after which one counts as silent; a formula, where it may be so with good reason. Never, at 0. */
  silent?: number | string
}

/** Things that come while the demo runs: patients, orders, lorries. */
export interface ArrivalModel {
  type: string
  /** `{n}` in it counts up from 1. */
  id: string
  place?: string
  floor?: string
  at?: [number, number] | [number, number, number]
  /** How many come in a minute, on average. */
  rate: string
  /** What is particular to one, worked out as it comes. */
  set?: Record<string, string>
  /** No more come while there are this many of the type. 500 unless said. */
  most?: number
}

export interface RouteModel {
  place?: string
  floor?: string
  points: [number, number][]
  /** Back to the first point from the last, else there and back. */
  loop?: boolean
  /** Painted along the floor in this colour, and how wide, in metres. */
  color?: string
  width?: number
  /** Waits at a point, in minutes. */
  stops?: { at: number; minutes: string; set?: Record<string, string> }[]
}

/** Something that runs from one place to another without being a thing itself: power in a cable, water in a pipe. */
export interface FlowModel {
  place?: string
  floor?: string
  points: [number, number][]
  /** How high it runs. */
  y?: number
  /** How much of it there is: against the direction of the points where it is below 0, none at 0. */
  value: string
  /** What `value` is at its fullest. */
  max: number
  color?: string
  /** How wide it is drawn, in metres. */
  width?: number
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
  /** The storey it stands on, where its place has them. */
  floor?: string
  /** Its own size, where that is not its type's: its body is stretched to it. A room, a field, a tank. */
  size?: [number, number, number]
  /** Its own shape on the ground, its corners [x, z] from where it stands: a field, a block, a room that is no rectangle. */
  outline?: [number, number][]
  holes?: [number, number][][]
  /** Or the line it runs along, and how wide it is: a road, a pipe, a stretch of track. */
  line?: [number, number][]
  width?: number
  /** Its own height, in metres. */
  height?: number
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
  /** Written in the feed when anyone is told, for what is to be read after it is over. */
  say?: string
  /**
   * What else it has a hold on: `machine[air]`, the machines whose `air` names the thing it was found at, or `air`, what
   * the thing's own `air` names.
   */
  affects?: string[]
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

/** Whether clocks go by a zone of this name anywhere. */
const isZone = (zone: unknown) => {
  try {
    return typeof zone === 'string' && !!new Intl.DateTimeFormat('en', { timeZone: zone })
  } catch {
    return false
  }
}
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Names a formula can say, and no key of an object's own workings. */
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
/** Words any formula may say. */
const WORLD_NAMES = new Set(['clock', 'seconds', 'dt'])
/** What a command is told, in its own formulas (`input.speed`). */
const INPUT = 'input'
const COLOR = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i
const ID = /^[^\s{}"'<>][^{}"'<>]{0,79}$/
/** What something is drawn from. */
export const partsOf = (type: Pick<TypeModel, 'parts' | 'size'>): readonly PartModel[] => (type.parts?.length ? type.parts : [{ size: type.size, status: true, round: Math.min(...type.size) * 0.04 }])

/** What each part of a model file may say. `lindworm.model.schema.json` says the same to an editor. */
export const KEYS = {
  part: 'shape size outline holes file at turn color round status shade picked repeat spin level slide lean when glass',
  shade: 'value from to colors label unit',
  model: '$schema version id title about clock geo surroundings usual feeds places types routes flows entities arrivals kpis rules levers horizons messages',
  clock: 'start rate step',
  geo: 'at north zone',
  surroundings: 'file walls roofs',
  feed: 'url every credit link mapping',
  place: 'id name kind address accent origin size bare floors structures zones view measure line desk',
  floor: 'id name y size at structures zones',
  view: 'focus zoom turn floor',
  zone: 'label at size color',
  type: 'label plural icon size parts properties status title line list zoom commands simulate speed stands spots leaves silent',
  property: 'label kind unit decimals min max initial names chart forecast hidden',
  command: 'label inputs when set say',
  input: 'label kind unit min max step initial options',
  route: 'place floor points loop color width stops',
  flow: 'place floor points y value max color width',
  entity: 'id type place floor at y size outline holes line width height route along properties repeat',
  arrival: 'type id place floor at rate set most',
  kpi: 'key label short icon value unit decimals percent sub better project',
  rule: 'id type when for until severity text say affects',
  lever: 'key label unit min max step now',
}

/** The address of a file that lies beside the model's own. */
const BESIDE = /^(?!\w+:)[^\s]+\.json$/

/** What is wrong with what a command was given, or null: all it asks for has to be there, and nothing else. */
export function inputProblem({ inputs = {} }: Pick<CommandModel, 'inputs'>, given: unknown): string | null {
  if (given !== undefined && !isObject(given)) return '"inputs" is an object'
  const values = (given ?? {}) as Record<string, unknown>
  for (const key of Object.keys(values)) if (!Object.hasOwn(inputs, key)) return `there is no input "${key}"`
  for (const [key, { kind = 'number', min = -Infinity, max = Infinity, options = {} }] of Object.entries(inputs)) {
    const value = Object.hasOwn(values, key) ? values[key] : undefined
    if (value === undefined) return `"${key}" is needed`
    if (kind === 'number' && !(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max)) return `"${key}" is a number${min > -Infinity ? ` from ${min}` : ''}${max < Infinity ? ` up to ${max}` : ''}`
    if (kind === 'text' && !(typeof value === 'string' && value.length <= 300)) return `"${key}" is a text of at most 300 characters`
    if (kind === 'flag' && typeof value !== 'boolean') return `"${key}" is true or false`
    if (kind === 'choice' && !(typeof value === 'string' && Object.hasOwn(options, value))) return `"${key}" is one of ${Object.keys(options).join(', ')}`
  }
  return null
}

/** A command in a line, for whoever gives it by name: what it does, and what it has to be told. */
export function commandWords({ label, inputs = {} }: CommandModel): string {
  const told = Object.entries(inputs).map(([key, { label: name, kind = 'number', unit, min, max, options = {} }]) => {
    const range = min !== undefined && max !== undefined ? ` from ${min} to ${max}` : min !== undefined ? ` from ${min}` : max !== undefined ? ` up to ${max}` : ''
    const what = kind === 'choice' ? `one of ${Object.entries(options).map(([value, words]) => `"${value}" (${words})`).join(', ')}` : kind === 'flag' ? 'true or false' : kind === 'text' ? 'a text' : `a number${range}${unit ? ` in ${unit}` : ''}`
    return `${key}: ${name}, ${what}`
  })
  return told.length ? `${label}; inputs {${told.join('; ')}}` : label
}

/** Most things one model may have: past it a file is a mistake, or too much for one view. */
export const MAX_ENTITIES = 5000

/**
 * The properties of a type that change by themselves or by a command: the readings of a real thing. The others (how
 * much it can hold, what it is allowed) are as the model says until somebody says otherwise.
 */
export function readingsOf(model: TwinModel, type: string): ReadonlySet<string> {
  let all = readings.get(model)
  if (!all) {
    readings.set(model, (all = Object.fromEntries(Object.entries(model.types).map(([name, t]) => [name, new Set(Object.keys(t.simulate ?? {}))]))))
    for (const [name, { commands = {} }] of Object.entries(model.types)) {
      for (const key of Object.values(commands).flatMap((c) => Object.keys(c.set))) {
        const { type: other, property } = readPath(key)
        if (property === null) all[name].add(key)
        else all[other].add(property)
      }
    }
  }
  return all[type]
}
const readings = new WeakMap<TwinModel, Record<string, Set<string>>>()

/**
 * Checks a model file and gives it back with its repeated entities written out. A file with anything wrong in it is
 * not used at all: half a plant on the screen would say something untrue. All that is wrong is listed at once.
 */
export function readModel(value: unknown): ReadModel {
  const problems: string[] = []
  const say = (where: string, what: string) => void (problems.length < 50 && problems.push(`${where}: ${what}`))
  if (!isObject(value)) return { model: null, problems: ['the model is not an object'] }
  const model = value as unknown as TwinModel

  /** A key nobody reads is a slip of the pen, and what was meant by it would silently not happen. */
  const known = (where: string, item: unknown, keys: string) => {
    if (isObject(item)) for (const key of Object.keys(item)) if (!keys.split(' ').includes(key)) say(where ? `${where}.${key}` : key, 'there is no such setting')
  }
  /** What formulas speak of, looked up once everything has been read. */
  const later: (() => void)[] = []
  /** `about`: the type a formula is asked of; null, the world; undefined, something this cannot tell. */
  const formula = (where: string, source: unknown, about?: string | null, inputs?: Record<string, unknown>) => {
    if (typeof source === 'number' || typeof source === 'boolean') return
    if (typeof source !== 'string') return say(where, 'expected a formula')
    try {
      compile(source)
      later.push(() => speaksOf(where, source, about, inputs))
    } catch (error) {
      say(where, (error as Error).message)
    }
  }
  const speaksOf = (where: string, source: string, about?: string | null, inputs?: Record<string, unknown>) => {
    const { names, members, calls } = referencesOf(source)
    const has = (type: string, property: string) => Object.hasOwn((types[type] as unknown as TypeModel).properties ?? {}, property) || property === 'moving' || property === 'pace'
    if (about !== undefined) {
      const own = (name: string) => about !== null && Object.hasOwn(types, about) && (has(about, name) || name === 'id' || name === 'place')
      for (const name of names) if (!WORLD_NAMES.has(name) && !own(name)) say(where, about === null ? `"${name}" means nothing here: a figure of many things is asked for as in sum('pump.flow')` : `${about} has no property "${name}"`)
      for (const [name, key] of members) {
        if (name !== INPUT) continue
        if (!inputs) say(where, 'only what a command does can speak of its inputs')
        else if (!Object.hasOwn(inputs, key)) say(where, `the command has no input "${key}"`)
      }
      for (const [name] of members) if (name !== INPUT && !own(name)) say(where, about === null ? `"${name}" means nothing here` : `${about} has no property "${name}"`)
    }
    for (const [name, first, args] of calls) {
      const second = args[1]
      if (Object.hasOwn(SPACE_FUNCTIONS, name)) {
        const at = SPACE_FUNCTIONS[name]
        const state = args[at]
        if (about === null) say(where, `${name}('${first}') asks what is about one thing, and here it is asked of none`)
        else if (!Object.hasOwn(types, first)) say(where, `no type "${first}"`)
        else if (name === 'near' && args.length < 2) say(where, `near('${first}', …) needs how many metres`)
        else if (args.length > at + 1) say(where, `${name}('${first}', …) is given too much`)
        else if (state !== undefined && !Object.hasOwn((types[first] as unknown as TypeModel).status?.states ?? {}, state)) say(where, `${first} has no state "${state}"`)
        continue
      }
      if (name === 'lever') {
        if (!(Array.isArray(model.levers) && model.levers.some((l) => l?.key === first))) say(where, `no lever "${first}"`)
        continue
      }
      if (name === 'next') {
        if (!Object.hasOwn(types, first)) say(where, `no type "${first}"`)
        else if (second === undefined || !Object.hasOwn((types[first] as unknown as TypeModel).status?.states ?? {}, second)) say(where, `next('${first}', …) needs one of its states`)
        continue
      }
      if (!['sum', 'avg', 'highest', 'lowest', 'total', 'count'].includes(name)) continue
      const { type, by, property } = readPath(first)
      if (!type) say(where, `"${first}" is no type with a property, as in 'pump.flow'`)
      else if (!Object.hasOwn(types, type)) say(where, `no type "${type}"`)
      else if (by !== null && (types[type] as unknown as TypeModel).properties?.[by]?.kind !== 'ref') say(where, `${type} has no property "${by}" of the kind "ref"`)
      else if (by !== null && about === null) say(where, `"${first}" asks for what is tied to one thing, and here it is asked of none`)
      else if (name !== 'count' && !(property && has(type, property))) say(where, property ? `${type} has no property "${property}"` : `${name}('${first}') needs a property: ${name}('${first}.…')`)
      else if (name === 'count' && second !== undefined && !Object.hasOwn((types[type] as unknown as TypeModel).status?.states ?? {}, second)) say(where, `${type} has no state "${second}"`)
    }
  }
  const words = (where: string, text: unknown, required = true, about?: string | null, inputs?: Record<string, unknown>) => {
    if (text === undefined && !required) return
    if (typeof text !== 'string' || !text.trim()) return say(where, 'expected some text')
    for (const source of formulasIn(text)) formula(where, source, about, inputs)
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
  const sets = (where: string, map: unknown, properties: Record<string, unknown>, about: string, inputs?: Record<string, unknown>) => {
    if (!isObject(map)) return say(where, 'expected properties and formulas')
    for (const [key, source] of Object.entries(map)) {
      if (inputs && key.includes('.')) {
        // Of others: only a command reaches beyond the thing it is given to.
        const { type, by, property } = readPath(key)
        if (property === null) say(`${where}.${key}`, 'expected a property, or one of others as in "light.on" or "light[room].on"')
        else later.push(() => {
          if (!Object.hasOwn(types, type)) return say(`${where}.${key}`, `no type "${type}"`)
          const others = (types[type] as unknown as TypeModel).properties ?? {}
          if (!Object.hasOwn(others, property)) say(`${where}.${key}`, `${type} has no property "${property}"`)
          else if (by !== null && (!Object.hasOwn(others, by) || others[by].kind !== 'ref')) say(`${where}.${key}`, `${type} has no property "${by}" of the kind "ref"`)
        })
        formula(`${where}.${key}`, source, type, inputs)
        continue
      }
      if (!Object.hasOwn(properties, key)) say(`${where}.${key}`, 'no such property')
      formula(`${where}.${key}`, source, about, inputs)
    }
  }
  const corners = (where: string, points: unknown) => {
    if (!Array.isArray(points) || points.length < 3) say(where, 'needs at least three corners')
    else points.forEach((p, i) => numbers(`${where}[${i}]`, p, 2))
  }
  const part = (where: string, p: Record<string, unknown>, about: string | null) => {
    known(where, p, KEYS.part)
    const shape = p.shape ?? 'box'
    if (shape === 'box') numbers(`${where}.size`, p.size, 3)
    else if (shape === 'cylinder' || shape === 'cone') numbers(`${where}.size`, p.size, 2, 3)
    else if (shape === 'sphere') numbers(`${where}.size`, p.size, 1)
    else if (shape === 'plan') {
      numbers(`${where}.size`, p.size, 1)
      if (about === null) say(`${where}.shape`, 'only a thing has an outline of its own; a structure is a "prism"')
      for (const key of ['turn', 'repeat', 'spin', 'slide', 'lean']) if (p[key] !== undefined) say(`${where}.${key}`, 'is not for the shape "plan"')
    } else if (shape === 'prism') {
      numbers(`${where}.size`, p.size, 1)
      corners(`${where}.outline`, p.outline)
      if (p.holes !== undefined && !Array.isArray(p.holes)) say(`${where}.holes`, 'expected a list')
      else for (const [i, hole] of ((p.holes ?? []) as unknown[]).entries()) corners(`${where}.holes[${i}]`, hole)
    } else if (shape === 'mesh') {
      numbers(`${where}.size`, p.size, 3)
      if (typeof p.file !== 'string' || !/^(?!\w+:)[^\s]+\.glb$/.test(p.file)) say(`${where}.file`, 'expected the address of a .glb file beside the model, such as "shapes/pump.glb"')
    } else say(`${where}.shape`, 'expected box, cylinder, cone, sphere, prism, plan or mesh')
    for (const [key, of] of [['outline', 'prism'], ['holes', 'prism'], ['file', 'mesh']] as const) if (p[key] !== undefined && shape !== of) say(`${where}.${key}`, `is for the shape "${of}"`)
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
        formula(`${where}.${key}.${field}`, motion[field], about)
        known(`${where}.${key}`, motion, `axis by ${field}`)
        if (key === 'slide') numbers(`${where}.slide.by`, motion.by, 3)
      }
    }
    for (const key of ['level', 'when']) if (p[key] !== undefined) formula(`${where}.${key}`, p[key], about)
    if (p.shade !== undefined) {
      const { shade } = p
      if (!isObject(shade)) say(`${where}.shade`, 'expected an object')
      else {
        known(`${where}.shade`, shade, KEYS.shade)
        formula(`${where}.shade.value`, shade.value, about)
        if (typeof shade.from !== 'number' || typeof shade.to !== 'number' || shade.from === shade.to) say(`${where}.shade`, 'needs two different numbers, "from" and "to"')
        if (shade.colors !== undefined && !(Array.isArray(shade.colors) && shade.colors.length > 1)) say(`${where}.shade.colors`, 'needs at least two colours')
        else for (const [i, c] of ((shade.colors ?? []) as unknown[]).entries()) color(`${where}.shade.colors[${i}]`, c)
        words(`${where}.shade.label`, shade.label, false)
      }
      if (p.status) say(`${where}.shade`, 'a part has the colour of its status or of a figure, not both')
    }
  }

  known('', model, KEYS.model)
  known('clock', model.clock, KEYS.clock)
  if (model.version !== undefined && model.version !== 1) say('version', `this program reads model files of version 1, not ${String(model.version)}`)
  // Shorter than a second, a demo's first hours would be hundreds of thousands of steps.
  if (model.clock?.step !== undefined && !(typeof model.clock.step === 'number' && model.clock.step >= 1 / 60 && model.clock.step <= 1440)) say('clock.step', 'expected minutes, from a second (1/60) to a day')
  if (typeof model.id !== 'string' || !NAME.test(model.id.replace(/-/g, '_'))) say('id', 'expected letters, digits, - and _')
  words('title', model.title)
  if (model.geo !== undefined) {
    known('geo', model.geo, KEYS.geo)
    const { at, north, zone } = (isObject(model.geo) ? model.geo : {}) as unknown as GeoModel
    if (numbers('geo.at', at, 2) && (Math.abs(at[0]) > 90 || Math.abs(at[1]) > 180)) say('geo.at', 'expected a latitude and a longitude, in degrees')
    if (north !== undefined && !(typeof north === 'number' && Number.isFinite(north))) say('geo.north', 'expected degrees')
    if (zone !== undefined && !isZone(zone)) say('geo.zone', `there is no time zone "${String(zone)}"`)
  }
  if (model.usual !== undefined && (typeof model.usual !== 'string' || !BESIDE.test(model.usual))) say('usual', 'expected the address of a .json file beside the model, such as "usual/ours.json"')
  if (model.surroundings !== undefined) {
    known('surroundings', model.surroundings, KEYS.surroundings)
    const { file, walls, roofs } = (isObject(model.surroundings) ? model.surroundings : {}) as unknown as SurroundingsModel
    if (typeof file !== 'string' || !BESIDE.test(file)) say('surroundings.file', 'expected the address of a .json file beside the model, such as "towns/ours.json"')
    if (model.geo === undefined) say('surroundings', 'needs "geo", to know where the model lies in it')
    for (const [key, colors] of [['walls', walls], ['roofs', roofs]] as const) {
      if (colors === undefined) continue
      if (!Array.isArray(colors) || !colors.length) say(`surroundings.${key}`, 'expected a list of colours')
      else colors.forEach((c, i) => color(`surroundings.${key}[${i}]`, c))
    }
  }

  list('feeds', model.feeds, (f, where) => {
    known(where, f, KEYS.feed)
    if (typeof f.url !== 'string' || URL.parse(f.url)?.protocol !== 'https:') say(`${where}.url`, 'expected an https address')
    if (f.every !== undefined && !(typeof f.every === 'number' && f.every >= 20)) say(`${where}.every`, 'expected seconds, at least 20: these are other people\'s servers')
    if (f.link !== undefined && !(typeof f.link === 'string' && f.link.startsWith('https://'))) say(`${where}.link`, 'expected an https address')
    for (const problem of mappingProblems(`${where}.mapping`, f.mapping)) say(problem.slice(0, problem.indexOf(': ')), problem.slice(problem.indexOf(': ') + 2))
  })

  const places = new Set<string>()
  const floors = new Map<string, Set<string>>()
  const zonesOf = (where: string, zones: unknown) =>
    list(`${where}.zones`, zones, (z, at) => {
      known(at, z, KEYS.zone)
      numbers(`${at}.at`, z.at, 2)
      numbers(`${at}.size`, z.size, 2)
      color(`${at}.color`, z.color)
    })
  /** A place there is, and a storey it has. */
  const whereabouts = (where: string, { place, floor }: { place?: unknown; floor?: unknown }) => {
    if (place !== undefined && !places.has(place as string)) say(`${where}.place`, `no place "${String(place)}"`)
    if (floor !== undefined && !floors.get(place as string)?.has(floor as string)) say(`${where}.floor`, place === undefined ? 'needs a place' : `${String(place)} has no floor "${String(floor)}"`)
  }
  list('places', model.places, (p, where) => {
    if (typeof p.id !== 'string' || !ID.test(p.id)) return say(`${where}.id`, 'expected an id')
    if (places.has(p.id)) say(`${where}.id`, `"${p.id}" is already a place`)
    places.add(p.id)
    known(where, p, KEYS.place)
    known(`${where}.view`, p.view, KEYS.view)
    words(`${where}.name`, p.name)
    numbers(`${where}.origin`, p.origin, 2)
    if (numbers(`${where}.size`, p.size, 2) && Math.min(...p.size) <= 0) say(`${where}.size`, 'has to be more than nothing')
    color(`${where}.accent`, p.accent)
    list(`${where}.structures`, p.structures, (s, at) => part(at, s, null))
    zonesOf(where, p.zones)
    const own = new Set<string>()
    list(`${where}.floors`, p.floors, (f, at) => {
      known(at, f, KEYS.floor)
      if (typeof f.id !== 'string' || !ID.test(f.id)) return say(`${at}.id`, 'expected an id')
      if (own.has(f.id)) say(`${at}.id`, `"${f.id}" is already a floor of ${p.id}`)
      own.add(f.id)
      words(`${at}.name`, f.name)
      if (typeof f.y !== 'number' || !Number.isFinite(f.y)) say(`${at}.y`, 'expected metres')
      if (f.size !== undefined && numbers(`${at}.size`, f.size, 2) && Math.min(...f.size) <= 0) say(`${at}.size`, 'has to be more than nothing')
      if (f.at !== undefined) numbers(`${at}.at`, f.at, 2)
      list(`${at}.structures`, f.structures, (s, deep) => part(deep, s, null))
      zonesOf(at, f.zones)
    })
    floors.set(p.id, own)
    if (isObject(p.view) && p.view.floor !== undefined && !own.has(p.view.floor as string)) say(`${where}.view.floor`, `${p.id} has no floor "${String(p.view.floor)}"`)
    if (p.measure !== undefined) formula(`${where}.measure.value`, (p.measure as { value?: unknown }).value, null)
    words(`${where}.line`, p.line, false, null)
  }, true)
  if (Array.isArray(model.places) && !model.places.length) say('places', 'needs at least one')

  entries('types', model.types, (name, type) => {
    const where = `types.${name}`
    if (name === 'site') say(where, '"site" is the word for a place')
    if (isObject(type.properties) && Object.hasOwn(type.properties, INPUT)) say(`${where}.properties.${INPUT}`, '"input" is the word for what a command is told')
    known(where, type, KEYS.type)
    words(`${where}.label`, type.label)
    numbers(`${where}.size`, type.size, 3)
    list(`${where}.parts`, type.parts, (p, at) => part(at, p, name))
    const properties = isObject(type.properties) ? type.properties : {}
    entries(`${where}.properties`, type.properties, (key, p) => {
      known(`${where}.properties.${key}`, p, KEYS.property)
      words(`${where}.properties.${key}.label`, p.label)
      if (p.kind !== undefined && !['number', 'text', 'flag', 'ref'].includes(p.kind as string)) say(`${where}.properties.${key}.kind`, 'expected number, text, flag or ref')
      if (p.forecast !== undefined) list(`${where}.properties.${key}.forecast`, p.forecast, (f, at) => (formula(`${at}.reach`, f.reach, name), words(`${at}.label`, f.label)))
    })
    if (type.status !== undefined) {
      const status = type.status as unknown as Record<string, unknown>
      formula(`${where}.status.value`, status.value, name)
      entries(`${where}.status.states`, status.states, (key, s) => {
        words(`${where}.status.states.${key}.label`, s.label)
        if (!TONES.includes(s.tone as Tone)) say(`${where}.status.states.${key}.tone`, `expected ${TONES.join(', ')}`)
        words(`${where}.status.states.${key}.say`, s.say, false, name)
      })
    }
    if (type.title !== undefined && !Object.hasOwn(properties, String(type.title))) say(`${where}.title`, `no property "${String(type.title)}"`)
    words(`${where}.line`, type.line, false, name)
    if (isObject(type.list)) for (const key of (type.list.columns as unknown[]) ?? []) if (!Object.hasOwn(properties, String(key))) say(`${where}.list.columns`, `no property "${String(key)}"`)
    entries(`${where}.commands`, type.commands, (key, c) => {
      known(`${where}.commands.${key}`, c, KEYS.command)
      words(`${where}.commands.${key}.label`, c.label)
      const inputs = isObject(c.inputs) ? c.inputs : {}
      entries(`${where}.commands.${key}.inputs`, c.inputs, (input, i) => {
        const at = `${where}.commands.${key}.inputs.${input}`
        known(at, i, KEYS.input)
        words(`${at}.label`, i.label)
        if (i.kind !== undefined && !['number', 'text', 'flag', 'choice'].includes(i.kind as string)) say(`${at}.kind`, 'expected number, text, flag or choice')
        for (const k of ['min', 'max', 'step']) if (i[k] !== undefined && !(typeof i[k] === 'number' && Number.isFinite(i[k]))) say(`${at}.${k}`, 'expected a number')
        if (typeof i.min === 'number' && typeof i.max === 'number' && i.min > i.max) say(`${at}.min`, 'is more than "max"')
        if (i.initial !== undefined) formula(`${at}.initial`, i.initial, name)
        if ((i.kind === 'choice') !== (isObject(i.options) && Object.keys(i.options).length > 0)) say(`${at}.options`, i.kind === 'choice' ? 'a choice needs options' : 'are for the kind "choice"')
      })
      if (c.when !== undefined) formula(`${where}.commands.${key}.when`, c.when, name)
      sets(`${where}.commands.${key}.set`, c.set, properties, name, inputs)
      words(`${where}.commands.${key}.say`, c.say, false, name, inputs)
    })
    if (type.simulate !== undefined) sets(`${where}.simulate`, type.simulate, properties, name)
    if (type.speed !== undefined) formula(`${where}.speed`, type.speed, name)
    if (type.leaves !== undefined) formula(`${where}.leaves`, type.leaves, name)
    if (type.stands !== undefined && (properties[type.stands as string] as { kind?: unknown } | undefined)?.kind !== 'ref') say(`${where}.stands`, `no property "${String(type.stands)}" of the kind "ref"`)
    if (type.spots !== undefined) {
      if (!Array.isArray(type.spots) || !type.spots.length) say(`${where}.spots`, 'expected a list of positions')
      else type.spots.forEach((s, i) => numbers(`${where}.spots[${i}]`, s, 2, 3))
    }
    if (typeof type.silent === 'string') formula(`${where}.silent`, type.silent, name)
    else if (type.silent !== undefined && !(typeof type.silent === 'number' && type.silent > 0)) say(`${where}.silent`, 'expected minutes, or a formula that gives them')
  })
  if (!isObject(model.types)) say('types', 'expected an object')
  const types = isObject(model.types) ? model.types : {}

  entries('routes', model.routes, (name, route) => {
    const points = route.points
    known(`routes.${name}`, route, KEYS.route)
    color(`routes.${name}.color`, route.color)
    whereabouts(`routes.${name}`, route)
    if (!Array.isArray(points) || points.length < 2) say(`routes.${name}.points`, 'needs at least two points')
    else points.forEach((p, i) => numbers(`routes.${name}.points[${i}]`, p, 2))
    list(`routes.${name}.stops`, route.stops, (s, at) => {
      if (!Number.isInteger(s.at) || !Array.isArray(points) || (s.at as number) < 0 || (s.at as number) >= points.length) say(`${at}.at`, 'expected the number of one of the points, from 0')
      formula(`${at}.minutes`, s.minutes)
      if (isObject(s.set)) for (const [key, source] of Object.entries(s.set)) formula(`${at}.set.${key}`, source)
    })
  })

  list('flows', model.flows, (f, where) => {
    known(where, f, KEYS.flow)
    whereabouts(where, f)
    if (!Array.isArray(f.points) || f.points.length < 2) say(`${where}.points`, 'needs at least two points')
    else f.points.forEach((p, i) => numbers(`${where}.points[${i}]`, p, 2))
    formula(`${where}.value`, f.value, null)
    if (typeof f.max !== 'number' || !(f.max > 0)) say(`${where}.max`, 'has to be more than 0')
    color(`${where}.color`, f.color)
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
    known(where, raw, KEYS.entity)
    if (typeof e.id !== 'string' || !ID.test(e.id.replace('{n}', '0'))) return say(`${where}.id`, 'expected an id')
    if (!Object.hasOwn(types, e.type)) return say(`${where}.type`, `no type "${e.type}"`)
    whereabouts(where, e)
    if (e.at !== undefined) numbers(`${where}.at`, e.at, 2, 3)
    if (e.size !== undefined && numbers(`${where}.size`, e.size, 3) && Math.min(...e.size) <= 0) say(`${where}.size`, 'has to be more than nothing')
    if (e.outline !== undefined && e.line !== undefined) say(`${where}.line`, 'a thing has an outline or a line, not both')
    if (e.outline !== undefined) corners(`${where}.outline`, e.outline)
    if (e.holes !== undefined && !(Array.isArray(e.holes) && e.outline)) say(`${where}.holes`, 'expected a list, in an outline')
    else for (const [i, hole] of (e.holes ?? []).entries()) corners(`${where}.holes[${i}]`, hole)
    if (e.line !== undefined) {
      if (!Array.isArray(e.line) || e.line.length < 2) say(`${where}.line`, 'needs at least two points')
      else if (e.line.map((p, i) => numbers(`${where}.line[${i}]`, p, 2)).every(Boolean) && stripOf(e.line, 1).length === 0) say(`${where}.line`, 'needs at least two points that are not the same')
    }
    for (const key of ['width', 'height'] as const) if (e[key] !== undefined && !(typeof e[key] === 'number' && e[key] > 0)) say(`${where}.${key}`, 'has to be more than nothing')
    if (e.route !== undefined && !(isObject(model.routes) && Object.hasOwn(model.routes, e.route))) say(`${where}.route`, `no route "${e.route}"`)
    const { stands } = types[e.type] as unknown as TypeModel
    if (stands !== undefined && e.route !== undefined) say(`${where}.route`, `a ${e.type} stands at its "${stands}" and follows no route`)
    if (e.at === undefined && e.route === undefined && !e.outline && !e.line && !(stands !== undefined && e.properties?.[stands])) say(`${where}.at`, 'needs a position or a route')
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
  list('places', model.places, ({ id, desk }, where) => {
    if (desk !== undefined && !entities.some((e) => e.id === desk && e.place === id)) say(`${where}.desk`, `nothing with the id "${String(desk)}" stands in ${String(id)}`)
  })

  list('arrivals', model.arrivals, (a, where) => {
    known(where, a, KEYS.arrival)
    if (!Object.hasOwn(types, a.type as string)) return say(`${where}.type`, `no type "${String(a.type)}"`)
    if (typeof a.id !== 'string' || !a.id.includes('{n}') || !ID.test(a.id.replace('{n}', '0'))) say(`${where}.id`, 'expected an id with {n} in it')
    whereabouts(where, a)
    if (a.at !== undefined) numbers(`${where}.at`, a.at, 2, 3)
    formula(`${where}.rate`, a.rate, null)
    if (a.set !== undefined) sets(`${where}.set`, a.set, (types[a.type as string].properties as Record<string, unknown>) ?? {}, a.type as string)
    if (a.most !== undefined && !(Number.isInteger(a.most) && (a.most as number) > 0 && (a.most as number) <= MAX_ENTITIES)) say(`${where}.most`, `expected a number up to ${MAX_ENTITIES}`)
  })

  list('kpis', model.kpis, (k, where) => {
    known(where, k, KEYS.kpi)
    if (typeof k.key !== 'string' || !NAME.test(k.key)) say(`${where}.key`, 'expected a name')
    words(`${where}.label`, k.label)
    formula(`${where}.value`, k.value, null)
    words(`${where}.sub`, k.sub, false, null)
  })
  list('rules', model.rules, (r, where) => {
    known(where, r, KEYS.rule)
    const type = Object.hasOwn(types, r.type as string) ? (r.type as string) : undefined
    if (typeof r.id !== 'string' || !NAME.test(r.id.replace(/-/g, '_'))) say(`${where}.id`, 'expected a name')
    if (!Object.hasOwn(types, r.type as string)) say(`${where}.type`, `no type "${String(r.type)}"`)
    formula(`${where}.when`, r.when, type)
    if (r.until !== undefined) formula(`${where}.until`, r.until, type)
    if (!['critical', 'warning', 'info'].includes(r.severity as string)) say(`${where}.severity`, 'expected critical, warning or info')
    words(`${where}.text`, r.text, true, type)
    words(`${where}.say`, r.say, false, type)
    if (r.affects !== undefined && !Array.isArray(r.affects)) say(`${where}.affects`, 'expected a list')
    else
      for (const path of (r.affects ?? []) as unknown[]) {
        const { type: name, by, property } = readPath(String(path))
        const refers = (t: string, key: string) => (types[t] as unknown as TypeModel).properties?.[key]?.kind === 'ref'
        if (!name || property !== null) say(`${where}.affects`, `expected a property, or a type and its property such as "machine[air]", not "${String(path)}"`)
        else if (by === null) {
          if (type !== undefined && !refers(type, name)) say(`${where}.affects`, `${type} has no property "${name}" that names a thing`)
        } else if (!Object.hasOwn(types, name)) say(`${where}.affects`, `no type "${name}"`)
        else if (!refers(name, by)) say(`${where}.affects`, `${name} has no property "${by}" that names a thing`)
      }
  })
  list('levers', model.levers, (l, where) => {
    known(where, l, KEYS.lever)
    if (typeof l.key !== 'string' || !NAME.test(l.key)) say(`${where}.key`, 'expected a name')
    words(`${where}.label`, l.label)
    for (const key of ['min', 'max', 'step', 'now']) if (typeof l[key] !== 'number' || !Number.isFinite(l[key])) say(`${where}.${key}`, 'expected a number')
  })

  if (model.messages !== undefined) {
    if (!isObject(model.messages)) say('messages', 'expected languages')
    else
      for (const [lang, texts] of Object.entries(model.messages)) {
        if (!isObject(texts)) say(`messages.${lang}`, 'expected an object')
        else for (const [key, text] of Object.entries(texts)) words(`messages.${lang}."${key}"`, text)
      }
  }
  if (model.horizons !== undefined && !(Array.isArray(model.horizons) && model.horizons.length && model.horizons.every((h) => typeof h === 'number' && h > 0))) say('horizons', 'expected minutes, shortest first')

  for (const check of later) check()
  return problems.length ? { model: null, problems } : { model: { ...model, entities: entities.map((e) => settled(e, model.types[e.type].size)) }, problems }
}
