/**
 * Devices that describe themselves over MQTT the way Home Assistant asks them to (its MQTT discovery): ESPHome,
 * Zigbee2MQTT, Tasmota, Wyvern's nodes and many others do. Each publishes, once, what it can tell and be told, and on
 * which topics; so a new one needs no settings here. This reads those descriptions and what the devices then say, and
 * gives one message for each device whenever something is heard of it. It knows nothing of the connection
 * (`sources.ts`): topics and payloads come in, and what to listen to goes out.
 *
 * https://www.home-assistant.io/integrations/mqtt/#mqtt-discovery
 */

/** What is known of a device, for a mapping to read. */
export interface DeviceMessage {
  id: string
  /** Its name, and the same in small letters with dashes, to go by where people write it their own way. */
  name: string
  slug: string
  model?: string
  manufacturer?: string
  version?: string
  /** The room it asks to be put in. */
  area?: string
  /** Whether it is there: by its own last word, or by the broker's where it has gone without one. */
  online: boolean
  /** Its figures by name (`temperature`, `dew_point`); null while it cannot be reached or cannot tell. */
  values: Record<string, string | number | boolean | null>
  /** All it described has been taken back. */
  removed?: true
}

export interface Heard {
  devices: DeviceMessage[]
  /** Topics to listen to from now on, and those nothing is left to hear on. */
  listen: string[]
  leave: string[]
}

/** What to publish to have something done, or why it cannot be. */
export type Told = { topic: string; payload: string; qos: 0 | 1 | 2; retain: boolean } | { refused: 'not_found' | 'invalid' | 'unavailable' }

type Config = Record<string, unknown>
interface Component {
  /** Where it was described, and by which name there. */
  from: string
  key: string
  platform: string
  config: Config
  availability: { topic: string; read: Template | null; there: string; gone: string }[]
  /** `all`, `any` or `latest`. */
  mode: string
  read: Template | null
}
interface Description {
  device: string
  about: Pick<DeviceMessage, 'name' | 'slug' | 'model' | 'manufacturer' | 'version' | 'area'>
  components: Component[]
}

/** The short names a small device may use, of the settings that are read here. */
const SHORT: Record<string, string> = {
  avty: 'availability', avty_mode: 'availability_mode', avty_t: 'availability_topic', avty_tpl: 'availability_template', cmd_t: 'command_topic',
  cmd_tpl: 'command_template', cmps: 'components', dev: 'device', dev_cla: 'device_class', max: 'max', min: 'min', name: 'name', ops: 'options', p: 'platform',
  pl_avail: 'payload_available', pl_not_avail: 'payload_not_available', pl_off: 'payload_off', pl_on: 'payload_on', pl_prs: 'payload_press', ret: 'retain',
  stat_cla: 'state_class', stat_off: 'state_off', stat_on: 'state_on', stat_t: 'state_topic', t: 'topic', uniq_id: 'unique_id', unit_of_meas: 'unit_of_measurement',
  val_tpl: 'value_template',
}
const SHORT_DEVICE: Record<string, string> = { cns: 'connections', ids: 'identifiers', mf: 'manufacturer', mdl: 'model', sa: 'suggested_area', sw: 'sw_version' }
/** What is no figure of a device: things that happen, pictures, and descriptions of other kinds. */
const PASSED_OVER = new Set(['camera', 'device_automation', 'event', 'image', 'notify', 'scene', 'tag', 'update'])
/** What can be switched on and off. */
const SWITCHED = new Set(['switch', 'light', 'fan', 'humidifier', 'siren'])
/** Words for "no reading". */
const NONE = new Set(['', 'none', 'null', 'nan', 'unknown', 'unavailable'])
/** Longest template read, in characters: a path is far shorter. */
const LONGEST = 500
/** Most descriptions kept: past it something on the broker has gone wrong. */
const MOST = 5000

const isObject = (v: unknown): v is Config => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined)
const long = (config: Config, names: Record<string, string>): Config => Object.fromEntries(Object.entries(config).map(([key, v]) => [Object.hasOwn(names, key) ? names[key] : key, v]))
/** A name in small letters, whatever is between its words one mark: `Dew point` is `dew_point`. In any script. */
const plain = (name: string, mark: string) => name.slice(0, 200).toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, mark).replace(mark === '_' ? /^_+|_+$/g : /^-+|-+$/g, '')
/** One topic, and not a pattern of many: what a device names is listened to and written to as it is. */
const oneTopic = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' && v.length <= 1000 && !/[+#\0]/.test(v) ? v : undefined)

/* -------------------------------------------------------------- */
/*  Templates                                                       */
/* -------------------------------------------------------------- */
type Template = (payload: string) => unknown
type Filter = (value: unknown, args: unknown[]) => unknown
const FILTERS: Record<string, Filter> = {
  float: (v, [otherwise]) => (v !== null && String(v).trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : otherwise),
  int: (v, [otherwise]) => (v !== null && String(v).trim() !== '' && Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : otherwise),
  round: (v, [digits = 0]) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(Math.min(10, Math.max(0, Number(digits) || 0)))) : v),
  default: (v, [otherwise]) => v ?? otherwise,
  is_defined: (v) => v,
  string: (v) => (v === undefined ? undefined : String(v)),
  lower: (v) => (typeof v === 'string' ? v.toLowerCase() : v),
  upper: (v) => (typeof v === 'string' ? v.toUpperCase() : v),
  trim: (v) => (typeof v === 'string' ? v.trim() : v),
}
/** Every figure of a device is read from the same message: it is made sense of once. */
let read: { payload: string; json: unknown } | undefined
function parsed(payload: string): unknown {
  if (read?.payload !== payload) {
    read = { payload, json: undefined }
    try {
      read.json = JSON.parse(payload)
    } catch {
      // Not JSON: nothing is found in it.
    }
  }
  return read.json
}
const STEP = /\.([A-Za-z_]\w*)|\[\s*(?:'([^']*)'|"([^"]*)"|(\d+))\s*\]/g
const VALUE = new RegExp(`^(value_json|value)((?:${STEP.source})*)`)
const FILTER = /^\s*\|\s*([a-z_]+)(?:\(([^()]*)\))?/
function argument(source: string): unknown {
  const quoted = /^'([^']*)'$|^"([^"]*)"$/.exec(source)
  if (quoted) return quoted[1] ?? quoted[2]
  if (source === '' || !Number.isFinite(Number(source))) throw new Error(source)
  return Number(source)
}

/**
 * Reads `{{ value_json.t }}`, `{{ value_json['a']['b'] | float | round(1) }}` and their like. The language they are
 * written in is a programming language, and what is on a broker is not run here: null for anything more than a path and
 * the filters above.
 */
export function readTemplate(source: string): Template | null {
  if (source.length > LONGEST) return null
  const inner = /^\s*\{\{-?([\s\S]*?)-?\}\}\s*$/.exec(source)?.[1].trim()
  const start = inner === undefined ? null : VALUE.exec(inner)
  if (inner === undefined || !start) return null
  const path = [...start[2].matchAll(STEP)].map(([, a, b, c, d]) => a ?? b ?? c ?? Number(d))
  const filters: ((v: unknown) => unknown)[] = []
  for (let rest = inner.slice(start[0].length); rest.trim(); ) {
    const found = FILTER.exec(rest)
    if (!found || !Object.hasOwn(FILTERS, found[1])) return null
    try {
      const args = found[2]?.trim() ? found[2].split(',').map((a) => argument(a.trim())) : []
      filters.push((v) => FILTERS[found[1]](v, args))
    } catch {
      return null
    }
    rest = rest.slice(found[0].length)
  }
  const json = start[1] === 'value_json'
  if (!json && path.length) return null
  return (payload) => {
    let at: unknown = json ? parsed(payload) : payload
    for (const step of path) at = typeof at === 'object' && at !== null && Object.hasOwn(at, step) ? (at as Record<string | number, unknown>)[step] : undefined
    // A list or an object is no figure, and cannot always be made into words: `{"toString": null}`.
    if (typeof at === 'object') at = null
    return filters.reduce((v, filter) => filter(v), at)
  }
}

/* -------------------------------------------------------------- */
/*  Descriptions                                                    */
/* -------------------------------------------------------------- */
export class Discovery {
  /** What to listen to for descriptions. */
  readonly topics: readonly string[]
  private readonly prefix: string
  private readonly log: (line: string) => void
  /** By the topic each came on. */
  private readonly descriptions = new Map<string, Description>()
  private readonly devices = new Map<string, Set<string>>()
  /** Who listens to a topic: the topics of the descriptions that name it. */
  private readonly listeners = new Map<string, Set<string>>()
  /** The last word on each of those, and which came after which: a description may come later than either. */
  private readonly last = new Map<string, { payload: string; nth: number }>()
  private heard = 0
  /** The figures each device has been said to have: one it no longer describes has to be taken back. */
  private readonly told = new Map<string, Set<string>>()
  /** The components of a device by name, until one of its descriptions changes. */
  private readonly names = new Map<string, ReadonlyMap<string, Component>>()

  constructor(prefix = 'homeassistant', log: (line: string) => void = () => {}) {
    this.prefix = `${prefix}/`
    this.log = log
    this.topics = [`${prefix}/+/+/config`, `${prefix}/+/+/+/config`]
  }

  /** Every topic that is listened to besides `topics`, for a connection made anew. */
  get listening(): string[] {
    return [...this.listeners.keys()]
  }

  hear(topic: string, payload: string): Heard {
    if (topic.startsWith(this.prefix) && topic.endsWith('/config')) return this.describe(topic, payload)
    const heard = this.listeners.get(topic)
    if (!heard) return { devices: [], listen: [], leave: [] }
    this.last.set(topic, { payload, nth: ++this.heard })
    return { devices: this.tell(new Set([...heard].map((from) => this.descriptions.get(from)!.device))), listen: [], leave: [] }
  }

  /** What to publish so that a device does what one of its components stands for: a button by itself, the others given a value. */
  command(id: string, key: string, value: unknown): Told {
    const component = this.named(id).get(key)
    const topic = oneTopic(component?.config.command_topic)
    if (!component || !topic) return { refused: 'not_found' }
    if (component.availability.length && !this.there(component)) return { refused: 'unavailable' }
    const { platform, config } = component
    let payload: string | undefined
    if (platform === 'button') payload = text(config.payload_press) ?? 'PRESS'
    else if (SWITCHED.has(platform)) {
      const said = typeof value === 'boolean' ? this.switched(config, value) : undefined
      payload = said !== undefined && config.schema === 'json' ? JSON.stringify({ state: said }) : said
    } else if (platform === 'number') {
      const { min = 1, max = 100 } = config
      if (typeof value === 'number' && value >= Number(min) && value <= Number(max)) payload = String(value)
    } else if (platform === 'select') {
      if (Array.isArray(config.options) && config.options.map(String).includes(String(value))) payload = String(value)
    } else if (platform === 'text') {
      if (typeof value === 'string') payload = value
    }
    if (payload === undefined) return { refused: 'invalid' }
    if (config.command_template !== undefined) {
      // Text with the value in it, and nothing else that would have to be worked out.
      const template = String(config.command_template)
      if (template.length > LONGEST || /\{%|\{#/.test(template) || template.replace(/\{\{\s*value\s*\}\}/g, '').includes('{{')) return { refused: 'invalid' }
      payload = template.replace(/\{\{\s*value\s*\}\}/g, () => payload!)
    }
    return { topic, payload, qos: 1, retain: config.retain === true }
  }

  private switched = (config: Config, on: boolean) => (on ? (text(config.payload_on) ?? this.word(config.payload_on) ?? 'ON') : (text(config.payload_off) ?? this.word(config.payload_off) ?? 'OFF'))
  /** `payload_on: true`, as it is written in a message. */
  private word = (v: unknown) => (typeof v === 'boolean' ? String(v) : undefined)

  private describe(topic: string, payload: string): Heard {
    const before = this.descriptions.get(topic)
    const heard: Heard = { devices: [], listen: [], leave: [] }
    let now: Description | null = null
    if (payload.trim()) {
      try {
        now = this.read(topic, JSON.parse(payload))
      } catch (error) {
        // What it said before stands.
        this.log(`the description on ${topic} cannot be read: ${(error as Error).message}`)
        return heard
      }
      if (!before && this.descriptions.size >= MOST) {
        this.log(`more than ${MOST} descriptions: ${topic} is passed over`)
        return heard
      }
    }
    if (!before && !now) return heard
    const topicsOf = (d: Description | null | undefined) => new Set((d?.components ?? []).flatMap((c) => [...c.availability.map((a) => a.topic), ...(oneTopic(c.config.state_topic) ? [c.config.state_topic as string] : [])]))
    for (const d of [before, now]) if (d) this.names.delete(d.device)
    const [was, is] = [topicsOf(before), topicsOf(now)]
    if (now) this.descriptions.set(topic, now)
    else this.descriptions.delete(topic)
    for (const t of is) {
      const who = this.listeners.get(t)
      if (who) who.add(topic)
      else {
        this.listeners.set(t, new Set([topic]))
        heard.listen.push(t)
      }
    }
    for (const t of was) {
      if (is.has(t)) continue
      const who = this.listeners.get(t)!
      who.delete(topic)
      if (who.size) continue
      this.listeners.delete(t)
      this.last.delete(t)
      heard.leave.push(t)
    }
    const touched = new Set<string>()
    if (before && before.device !== now?.device) {
      const left = this.devices.get(before.device)!
      left.delete(topic)
      if (left.size) touched.add(before.device)
      else {
        this.devices.delete(before.device)
        this.told.delete(before.device)
        heard.devices.push({ id: before.device, ...before.about, online: false, values: {}, removed: true })
      }
    }
    if (now) {
      const all = this.devices.get(now.device)
      if (all) all.add(topic)
      else this.devices.set(now.device, new Set([topic]))
      touched.add(now.device)
    }
    heard.devices.push(...this.tell(touched))
    return heard
  }

  private read(topic: string, value: unknown): Description | null {
    const levels = topic.slice(this.prefix.length).split('/')
    if (!isObject(value)) throw new Error('it is not an object')
    const [platform, own] = [levels[0], levels[levels.length - 2]]
    const config = long(value, SHORT)
    const device = isObject(config.device) ? long(config.device, SHORT_DEVICE) : {}
    const components: Component[] = []
    if (platform === 'device') {
      // A device described whole: what is said beside its components is said of each of them.
      const { components: list, device: _, name: __, unique_id: ___, ...shared } = config
      // One of which nothing but its kind is said has been taken back.
      for (const [key, c] of Object.entries(isObject(list) ? list : {})) if (isObject(c) && Object.keys(c).length > 1) this.component(components, topic, key, { ...shared, ...long(c, SHORT) })
    } else this.component(components, topic, own, { ...config, platform })
    const ids = [device.identifiers].flat().map(text).filter(Boolean)
    const connection = Array.isArray(device.connections) && Array.isArray(device.connections[0]) ? text(device.connections[0][1]) : undefined
    const id = (ids[0] ?? connection ?? text(config.unique_id) ?? levels.slice(1, -1).join('_')) as string
    const name = text(device.name) ?? text(config.name) ?? id
    if (!components.length) return null
    const [model, manufacturer, version, area] = [device.model, device.manufacturer, device.sw_version, device.suggested_area].map(text)
    return { device: id, about: { name, slug: plain(name, '-'), ...(model ? { model } : {}), ...(manufacturer ? { manufacturer } : {}), ...(version ? { version } : {}), ...(area ? { area } : {}) }, components }
  }

  private component(into: Component[], from: string, key: string, config: Config) {
    const platform = text(config.platform)
    if (!platform || PASSED_OVER.has(platform) || !(config.state_topic || config.command_topic)) return
    const base = text(config['~'])
    if (base !== undefined) for (const [k, v] of Object.entries(config)) if (k.endsWith('topic') && typeof v === 'string') config[k] = this.whole(v, base)
    const template = (source: unknown, of: string): Template | null | undefined => {
      if (source === undefined) return undefined
      const read = readTemplate(String(source))
      if (!read) this.log(`${from}: the ${of} of "${key}" is more than is read here (${String(source).slice(0, 80)})`)
      return read
    }
    const list = config.availability === undefined ? [{ topic: config.availability_topic, value_template: config.availability_template }] : [config.availability].flat().filter(isObject).map((a) => long(a, SHORT))
    const availability = list.flatMap((a: Config) => {
      const topic = oneTopic(typeof a.topic === 'string' && base !== undefined ? this.whole(a.topic, base) : a.topic)
      const word = (name: string, otherwise: string) => text(a[name] ?? config[name]) ?? this.word(a[name] ?? config[name]) ?? otherwise
      return topic ? [{ topic, read: template(a.value_template, 'availability') ?? null, there: word('payload_available', 'online'), gone: word('payload_not_available', 'offline') }] : []
    })
    const read = template(config.value_template ?? config.state_value_template, 'value')
    if (read === null) delete config.state_topic
    if (!oneTopic(config.state_topic)) delete config.state_topic
    if (config.state_topic === undefined && !oneTopic(config.command_topic)) return
    // Of what is left all but the options of a choice are single words and figures.
    if (Array.isArray(config.options)) config.options = config.options.filter((o) => typeof o !== 'object')
    for (const [k, v] of Object.entries(config)) if (typeof v === 'object' && !(k === 'options' && Array.isArray(v))) delete config[k]
    into.push({ from, key, platform, config, availability, mode: text(config.availability_mode) ?? 'latest', read: read ?? null })
  }
  private whole = (topic: string, base: string) => (topic.startsWith('~') ? base + topic.slice(1) : topic.endsWith('~') ? topic.slice(0, -1) + base : topic)

  /* -------------------------------------------------------------- */
  /*  What is known                                                   */
  /* -------------------------------------------------------------- */
  /** The components of a device by the name its figures go by: their own, else what they measure, else their id. */
  private named(id: string): ReadonlyMap<string, Component> {
    const known = this.names.get(id)
    if (known) return known
    const out = new Map<string, Component>()
    const all = [...(this.devices.get(id) ?? [])].sort().flatMap((from) => this.descriptions.get(from)!.components)
    const wanted = all.map((c) => plain(text(c.config.name) ?? '', '_') || plain(text(c.config.device_class) ?? '', '_') || plain(c.key, '_'))
    const own = new Set(wanted)
    all.forEach((c, i) => {
      let key = wanted[i]
      // Two of one name: which is which must not depend on the one that was heard of first, nor take the name of a third.
      if (out.has(key)) {
        const longer = `${key}_${plain(c.key, '_')}`
        key = longer
        for (let n = 2; out.has(key) || own.has(key); n++) key = `${longer}_${n}`
      }
      out.set(key, c)
    })
    if (out.size) this.names.set(id, out)
    return out
  }

  /** Whether a component can be reached; undefined where it does not say, null until it has. */
  private there(c: Component): boolean | null | undefined {
    if (!c.availability.length) return undefined
    const says = c.availability.map(({ topic, read, there, gone }) => {
      const word = this.last.get(topic)
      if (!word) return null
      const said = String(read ? read(word.payload) : word.payload)
      return said === there ? true : said === gone ? false : null
    })
    if (c.mode === 'all') return says.includes(null) ? null : !says.includes(false)
    if (c.mode === 'any') return says.includes(true) ? true : says.includes(null) ? null : false
    const nth = c.availability.map((a) => this.last.get(a.topic)?.nth ?? 0)
    return says[nth.indexOf(Math.max(...nth))]
  }

  private valueOf(c: Component): string | number | boolean | null | undefined {
    const payload = c.config.state_topic === undefined ? undefined : this.last.get(c.config.state_topic as string)?.payload
    if (payload === undefined) return undefined
    let said: unknown = c.read ? c.read(payload) : payload
    if (c.config.schema === 'json') said = readTemplate('{{ value_json.state }}')!(payload)
    // Nothing of it in this message: it stays as it was.
    if (said === undefined) return undefined
    if (said === null || NONE.has(String(said).trim().toLowerCase())) return null
    if (c.platform === 'binary_sensor' || SWITCHED.has(c.platform)) {
      const { config } = c
      if (String(said) === String(config.state_on ?? this.switched(config, true))) return true
      return String(said) === String(config.state_off ?? this.switched(config, false)) ? false : null
    }
    if (typeof said === 'boolean') return said
    const measured = c.platform === 'number' || c.config.unit_of_measurement !== undefined || c.config.state_class !== undefined
    if (!measured) return typeof said === 'number' ? said : String(said).slice(0, 500)
    const n = Number(said)
    return Number.isFinite(n) ? n : null
  }

  /** One message for each device that can be spoken of. */
  private tell(ids: ReadonlySet<string>): DeviceMessage[] {
    const out: DeviceMessage[] = []
    for (const id of ids) {
      const values: DeviceMessage['values'] = {}
      const states: (boolean | null | undefined)[] = []
      const names = this.named(id)
      for (const [key, c] of names) {
        const there = this.there(c)
        states.push(there)
        const value = there === false ? null : this.valueOf(c)
        if (value !== undefined && c.config.state_topic !== undefined) values[key] = value
      }
      const told = this.told.get(id) ?? new Set()
      for (const key of told) if (names.get(key)?.config.state_topic === undefined) values[key] = null
      // The broker keeps the last figures of a device that has gone: nothing is told of it before it is known to be there.
      if (!states.includes(true) && (states.includes(null) || (!states.includes(false) && !Object.keys(values).length))) continue
      this.told.set(id, new Set([...told, ...Object.keys(values)].filter((key) => names.get(key)?.config.state_topic !== undefined)))
      const [first] = [...this.devices.get(id)!].sort()
      out.push({ id, ...this.descriptions.get(first)!.about, online: states.includes(true) || !states.includes(false), values })
    }
    return out
  }
}
