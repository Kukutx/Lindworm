import { carryOut, advance, canRun, dependsOnOthers, prime, tell, tellRest } from '../src/twin/simulate'
import { settle } from '../src/twin/hosts'
import { Memory } from '../src/twin/memory'
import { mapOf, type MapAsked, type TwinMap } from './map'
import { hasItems, mapMessage, type Mapping } from '../src/twin/mapping'
import { compile, fill, type Formula } from '../src/twin/expression'
import { commandWords, MAX_ENTITIES, type KpiModel, type TwinModel } from '../src/twin/model'
import { isEvent, isGone, reportProblem, TWIN_API_VERSION, type EntityPatch, type Report, type TwinEventReport, type TwinCommand, type TwinMessage, type TwinSnapshot } from '../src/twin/protocol'
import { Recorder } from '../src/twin/recorder'
import { TwinState, type Entity, type TwinEvent } from '../src/twin/state'
import type { Backend } from './api'
import { givenTo, mayGive, peopleProblems, quoted, type PeopleSettings, type Person } from './people'
import { PATIENCE_MS, SOURCES, type Connector, type Source, type SourceKind } from './sources'

/**
 * A gateway between the systems that know how things are and the views that show them: it takes in reports, keeps the
 * state they add up to, passes on what changes, and remembers. One model has one gateway, under `/api/v2/{model}`.
 *
 * Reports come in three ways: a system posts them to `/telemetry`, as patches or in its own JSON with a mapping; the
 * gateway fetches them or listens for them (`connectors`, of the kinds in `sources.ts` and any that are added); or, with
 * nothing connected, the model's own formulas make them up (`simulate`), which is a demo and says so in `/health`.
 */
export interface TwinSettings {
  /** Where it gets reports from by itself: an API it asks, a broker or a socket it listens to. */
  connectors?: Connector[]
  /** For systems that post in their own words: `POST /telemetry?mapping=name`. */
  mappings?: Record<string, Mapping>
  /** Let the model's formulas run it. On where nothing is connected and the model can. */
  simulate?: boolean
  /**
   * Where commands go to be carried out: posted to an address, whose status is the answer, or sent through the
   * connector named in `via`, each of the model's commands as `send` says.
   */
  commands?: { url: string; headers?: Record<string, string> } | { via: string; send: Record<string, SendAs> }
  /** Who may give which command. Without it, whoever can reach the gateway may give every one. */
  people?: PeopleSettings
  history?: {
    /** Minutes between two moments kept, and how many minutes back they reach. */
    every?: number
    keep?: number
    /** Megabytes they may take in memory, 256 unless said: past it the oldest go first. */
    room?: number
  }
}

/** A command in the words of a connector: what it goes to there, and the formula of the value it is given. */
export interface SendAs {
  to: string
  /** As in the command's own `set`: of the thing's properties and `input.name`. */
  value?: string
}

/** What was taken in, to be read again after a restart. */
export interface Journal {
  write(entry: JournalEntry): void
  /** From the oldest that is still of use. */
  read(): Iterable<JournalEntry>
  /** Resolves once all that was written is where a restart finds it. */
  settled?(): Promise<void>
}
export interface JournalEntry {
  /** When, in ms since 1970. */
  t: number
  reports: Report[]
  /** Whose they are, where that one has things forgotten (`Mapping.forget`). */
  from?: string
}

export interface GatewayOptions extends TwinSettings {
  model: TwinModel
  journal?: Journal
  /** Kinds of connector beside those it comes with, by name. */
  sources?: Readonly<Record<string, SourceKind>>
  env?: Record<string, string | undefined>
  now?: () => number
  log?: (line: string) => void
}

const HISTORY = { every: 0.5, keep: 24 * 60 }
/** Most moments kept in memory, whatever they cover. */
const MOST_FRAMES = 20_000
const DAY = 1440
/**
 * Minutes between two looks at the rules by the clock on the wall, which goes slowly: what lasts a few seconds would be over
 * before the next. Less than the second between two steps, or every other one would be passed over.
 */
const WATCHED = 1 / 120
/** Most of what is wrong with a report that is said back. */
const MOST_SAID = 20

/** Digits past which a reading is noise, and every step of a simulation would be news. */
const tidy = (n: number) => Math.round(n * 1e4) / 1e4 || 0

/** A header with the environment's values in it; throws where one it needs is not there. */
export function fillHeaders(headers: Record<string, string> = {}, env: Record<string, string | undefined> = {}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      value.replace(/\$([A-Z][A-Z0-9_]*)/g, (_, key: string) => {
        const found = env[key]
        if (found === undefined) throw new Error(`"${name}" needs ${key}, which the environment does not have`)
        return found
      }),
    ]),
  )
}

/** The whole in a page: for a program or an assistant that has no view, and no formulas of the model to work out. */
export interface TwinOverview {
  model: { id: string; title: string; about?: string }
  /** HH:MM, where the gateway is. */
  clock: string
  /** The model's own formulas run it: a demo, and nothing real. */
  simulated: boolean
  /** The model's figures: of everything, and of each place they say something of. Null while nothing is known of one. */
  kpis: Figure[]
  places: { id: string; name: string; kind?: string; kpis: Figure[] }[]
  types: Record<string, { label: string; count: number; reported: number; states?: Record<string, number>; properties: Record<string, string>; commands?: Record<string, string> }>
  alerts: { rule: string; severity: string; thing: string; place: string | null; text: string; minutes: number; affects?: string[] }[]
  events: { at: string; text: string; thing?: string }[]
}
export interface Figure {
  key: string
  label: string
  value: number | null
  unit?: string
}
/** One thing with what is known of it; `status` and a reading are null until something has reported them. */
export interface Thing {
  id: string
  type: string
  place: string | null
  status: string | null
  /** When it was last heard of, as an ISO time. */
  reported: string | null
  values: Record<string, unknown>
  position: { x: number; z: number }
}

export interface Gateway extends Backend {
  snapshot(who?: Person | null): TwinSnapshot
  poll(): (TwinMessage & { seq: number })[]
  ingest(body: unknown, mapping?: string | null): { taken: number; refused: string[] }
  history(): Iterable<string>
  overview(who?: Person | null): TwinOverview
  things(asked: { type?: string; place?: string; status?: string }): Thing[]
  map(asked: MapAsked): TwinMap
  health(): Record<string, unknown>
  /** Asks every API once, now. */
  ask(): Promise<void>
  /** Asks no more, and resolves once what was taken in is written down. */
  close(): Promise<void>
}

export function createGateway({ model, connectors = [], mappings = {}, simulate, commands, people, history, journal, sources = {}, env = {}, now = Date.now, log = console.warn }: GatewayOptions): Gateway {
  const simulated = simulate ?? (!connectors.length && !Object.keys(mappings).length && !commands && canRun(model))
  if (simulated && !canRun(model)) throw new Error(`the model "${model.id}" has no formulas to run it by`)
  // A slip here would let somebody do what they may not, or nobody do anything.
  const slips = people === undefined ? [] : peopleProblems(people, model)
  if (slips.length) throw new Error(slips.join('\n'))
  const kinds: Readonly<Record<string, SourceKind>> = { ...SOURCES, ...sources }
  const opened: Source[] = connectors.map((c) => {
    const { kind = 'http' } = c
    if (!Object.hasOwn(kinds, kind)) throw new Error(`there is no kind of connector "${kind}" (${Object.keys(kinds).join(', ')})`)
    return kinds[kind].open(c, { fill: (values) => fillHeaders(values, env), log: (line) => log(`[lindworm] ${line}`) })
  })
  const state = new TwinState(model, !simulated)
  const carry = commands && ('via' in commands ? through(commands) : posted(commands))
  const recorder = new Recorder({ every: history?.every ?? HISTORY.every, keep: history?.keep ?? HISTORY.keep, most: MOST_FRAMES, ...(history?.room ? { room: history.room * 1024 * 1024 } : {}) })
  const memory = new Memory(model, history?.keep ?? HISTORY.keep)
  const rate = model.clock?.rate ?? 1

  /** Midnight, here, of the day the record begins: the clock counts minutes from it, so that yesterday is before today. */
  let midnight = startOfDay(now())
  const clockAt = (t: number) => {
    const at = new Date(t)
    // By the days between and the time of day, not by the minutes gone by: a day has an hour more or less twice a year.
    return Math.round((startOfDay(t) - midnight) / 86_400_000) * DAY + at.getHours() * 60 + at.getMinutes() + at.getSeconds() / 60 + at.getMilliseconds() / 60_000
  }

  let seq = 0
  let lastEvent = 0
  let lastMinute = -1
  /** What the views have been told of each thing. */
  const sent = new Map<string, { properties: Record<string, unknown>; pose: string; place: string | null; floor: string | null; at: number }>()
  /** Reported since the views were last told, changed or not: a sensor that says the same again is still there. */
  const heard = new Set<string>()
  /** Who last told of what is forgotten once they no longer do, and when. */
  const known = new Map<string, { from: string; t: number }>()
  /** What the model lists, with the type it says each is of. */
  const listed = new Map(model.entities.map((e) => [e.id, e.type]))
  let gone: string[] = []
  state.onGone = ({ id }) => {
    known.delete(id)
    gone.push(id)
    sent.delete(id)
    heard.delete(id)
  }

  /** Posts commands to an address. */
  function posted({ url, headers }: { url: string; headers?: Record<string, string> }) {
    const filled = fillHeaders(headers, env)
    return async ({ entity, command, inputs }: TwinCommand, who?: Person | null): Promise<{ ok: true } | { ok: false; reason: string }> => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...filled },
        // One that leads elsewhere would come back as a page that says nothing of whether it was carried out.
        redirect: 'manual',
        body: JSON.stringify({ model: model.id, entity, command, ...(inputs ? { inputs } : {}), type: state.entities.get(entity)!.type, ...(who ? { by: who.name } : {}) }),
        signal: AbortSignal.timeout(PATIENCE_MS),
      })
      if (res.ok) return { ok: true }
      if (res.status < 400 || res.status >= 500) throw new Error(`it answered ${res.status}`)
      return { ok: false, reason: ({ 400: 'invalid', 401: 'forbidden', 403: 'forbidden', 404: 'not_found' } as Record<number, string>)[res.status] ?? 'invalid_state' }
    }
  }
  /** Sends them through one of the connectors. That it has them says nothing yet of what became of them: that is in the reports. */
  function through({ via, send }: { via: string; send: Record<string, SendAs> }) {
    const i = connectors.findIndex((c) => c.name === via)
    const source: Source | undefined = opened[i]
    if (!source?.send) throw new Error(`commands go through "${via}", which is ${source ? 'of a kind that sends none' : 'no connector here'}`)
    const unknown = Object.keys(send).filter((name) => !Object.values(model.types).some((t) => Object.hasOwn(t.commands ?? {}, name)))
    if (unknown.length) throw new Error(`the model has no command "${unknown.join('", "')}" to send`)
    const prefix = connectors[i].mapping.prefix ?? ''
    const known = new Map<string, { to: string; value: Formula | null }>(Object.entries(send).map(([name, { to, value }]) => [name, { to, value: value === undefined ? null : compile(value) }]))
    return async ({ entity, command, inputs = {} }: TwinCommand): Promise<{ ok: true } | { ok: false; reason: string }> => {
      const as = known.get(command)
      if (!as) return { ok: false, reason: 'forbidden' }
      if (!entity.startsWith(prefix)) return { ok: false, reason: 'not_found' }
      const value = as.value ? as.value(state.scope(state.entities.get(entity)!, undefined, 0, inputs)) : null
      return source.send!({ id: entity.slice(prefix.length), to: as.to, value })
    }
  }

  const record = () => {
    memory.observe(state)
    if (recorder.due(state.clock)) recorder.take(state.clock, memory.capture(state))
  }

  /* -------------------------------------------------------------- */
  /*  What comes in                                                   */
  /* -------------------------------------------------------------- */
  /** Takes reports that have been checked. Returns what is wrong with those the model has no room for. */
  function take(reports: readonly Report[], t: number, from?: string): string[] {
    const refused: string[] = []
    for (const sent of reports) {
      // What the model lists is of the type it says, also gone and back: the rules and who may give a command go by it.
      const report = 'id' in sent && !isGone(sent) && listed.has(sent.id) ? { ...sent, type: listed.get(sent.id) } : sent
      if (isEvent(report)) {
        const { event } = report
        const about = event.entity === undefined ? undefined : state.entities.get(event.entity)
        state.log({ text: event.text, tone: event.tone ?? 'blue', type: about?.type ?? null, entity: about?.id ?? null }, event.at === undefined ? state.clock : dayOf(state.clock) + event.at)
      } else if (isGone(report)) {
        if (state.entities.has(report.id)) state.remove(report.id)
        else refused.push(`${report.id}: there is no such thing`)
      } else {
        // A sender that gives each reading an id of its own would otherwise fill the memory.
        if (!state.entities.has(report.id) && state.entities.size >= MAX_ENTITIES) {
          refused.push(`${report.id}: there are ${MAX_ENTITIES} things already`)
          continue
        }
        if (!state.report(report, t)) {
          refused.push(report.type === undefined ? `${report.id}: the model does not list it, and the report does not say its type` : `${report.id}: the model has no type "${report.type}"`)
          continue
        }
        heard.add(report.id)
        if (from !== undefined && !listed.has(report.id)) known.set(report.id, { from, t })
        else known.delete(report.id)
        const entity = state.entities.get(report.id)!
        // Half of a batch is not how things are: two that change places have not met.
        if (!dependsOnOthers(model, entity.type)) tell(state, [entity])
      }
    }
    tellRest(state)
    return refused
  }

  /** What a sender told of and has not named for so many seconds. */
  const lapsed = (from: string, seconds: number, t: number, named: ReadonlySet<unknown>): Report[] =>
    [...known].flatMap(([id, last]) => (last.from === from && !named.has(id) && t - last.t >= seconds * 1000 ? [{ type: 'gone' as const, id }] : []))

  /** `source`: who sent them and, where what it no longer names is forgotten, after how many seconds. */
  function accept(reports: readonly unknown[], source?: { from: string; forget: number }): { taken: number; refused: string[] } {
    const refused: string[] = []
    const sound: Report[] = []
    for (const [i, report] of reports.entries()) {
      const problem = reportProblem(report)
      if (problem) refused.push(`report ${i + 1}: ${problem}`)
      else sound.push(report as Report)
    }
    const t = now()
    const away = source ? lapsed(source.from, source.forget, t, new Set(sound.map((r) => ('id' in r ? r.id : null)))) : []
    let taken = 0
    if (sound.length || away.length) {
      tick()
      // First those that are no longer there: a list that is full has room again.
      const all = [...away, ...sound]
      const not = take(all, t, source?.from)
      refused.push(...not)
      journal?.write({ t, reports: all, ...(source ? { from: source.from } : {}) })
      record()
      taken = sound.length - not.length
    }
    return { taken, refused: refused.slice(0, MOST_SAID) }
  }
  /** Who sent a message, as `accept` wants it: nobody, where nothing is forgotten or the message does not say what is there. */
  const senderOf = (from: string, mapping: Mapping, message: unknown) => (mapping.forget !== undefined && hasItems(message, mapping) ? { from, forget: mapping.forget } : undefined)

  /** The clock on the wall, where the gateway is, unless the model's own runs. */
  function tick() {
    if (simulated) return
    state.clock = clockAt(now())
    state.touch()
  }

  /* -------------------------------------------------------------- */
  /*  Asking                                                          */
  /* -------------------------------------------------------------- */
  const links = connectors.map((c) => ({ name: c.name ?? hostOf(c.url), ok: null as boolean | null, at: null as number | null }))
  const listen = (source: Source, i: number) => {
    const link = links[i]
    const { mapping } = connectors[i]
    // By its name, which a restart finds again; two that share one are still two.
    const from = `connector ${link.name}${links.findIndex((l) => l.name === link.name) < i ? ` ${i + 1}` : ''}`
    source.start({
      message(message) {
        const { taken, refused } = accept(mapMessage(message, mapping), senderOf(from, mapping, message))
        // Said of the first: a mapping that reads nothing is a slip, and one message without news is not.
        if (!taken && link.at === null) log(`[lindworm] ${link.name}: nothing in its answer fits the model${refused.length ? ` (${refused[0]})` : '; see "items" and "id" in its mapping'}`)
        link.at = now()
      },
      up() {
        if (link.ok === false) {
          log(`[lindworm] ${link.name}: answering again`)
          // While it was away nobody could have named them.
          for (const last of known.values()) if (last.from === from) last.t = now()
        }
        link.ok = true
      },
      down(why) {
        // Said once, not at every attempt: an API that is down for the night is one line.
        if (link.ok !== false) log(`[lindworm] ${link.name}: ${why}`)
        link.ok = false
      },
    })
  }

  /* -------------------------------------------------------------- */
  /*  What goes out                                                   */
  /* -------------------------------------------------------------- */
  const propertiesOf = (e: Entity) => Object.fromEntries(Object.entries(e.properties).map(([key, v]) => [key, typeof v === 'number' ? tidy(v) : v]))
  const poseOf = (e: Entity) => ({ x: tidy(e.x), z: tidy(e.z), y: tidy(e.y), heading: tidy(e.heading), pace: Math.round(e.pace * 10) / 10 })
  const told = (e: Entity) => simulated || e.at !== null
  /** Said even where it is none: a view would otherwise keep the one its model file starts with. */
  const storeyed = model.places.some((p) => p.floors?.length)
  const whole = (e: Entity): EntityPatch => ({ id: e.id, type: e.type, place: e.place, ...(storeyed ? { floor: e.floor } : {}), properties: propertiesOf(e), pose: poseOf(e), ...(e.at === null ? {} : { at: e.at }) })
  const eventOf = ({ at, text, tone, entity, params }: TwinEvent): TwinEventReport => ({ at: at % DAY, text, tone, ...(entity === null ? {} : { entity }), ...(params ? { params } : {}) })

  /** What has changed of one thing since the views were told, or null. */
  function news(e: Entity, t: number): EntityPatch | null {
    const properties = propertiesOf(e)
    const pose = poseOf(e)
    const key = JSON.stringify(pose)
    const before = sent.get(e.id)
    if (!before) {
      sent.set(e.id, { properties, pose: key, place: e.place, floor: e.floor, at: t })
      return whole(e)
    }
    const changed = Object.entries(properties).filter(([name, v]) => before.properties[name] !== v)
    // A simulated thing that stays as it is would seem to have gone silent.
    const silent = simulated ? state.patience(e) : 0
    const due = silent > 0 && t - before.at > (silent * 60_000) / 3
    if (!changed.length && before.pose === key && before.place === e.place && before.floor === e.floor && !heard.has(e.id) && !due) return null
    const patch: EntityPatch = { id: e.id }
    if (changed.length) patch.properties = Object.fromEntries(changed) as EntityPatch['properties']
    if (before.pose !== key) patch.pose = pose
    if (before.place !== e.place) patch.place = e.place
    if (before.floor !== e.floor) patch.floor = e.floor
    if (e.at !== null) patch.at = e.at
    sent.set(e.id, { properties, pose: key, place: e.place, floor: e.floor, at: t })
    return patch
  }

  /* -------------------------------------------------------------- */
  /*  What it says to whoever asks in plain words                     */
  /* -------------------------------------------------------------- */
  const hhmm = (clock: number) => {
    const minutes = Math.floor(clock % DAY)
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  }
  const words = (template: string, e: Entity) => fill(template, state.scope(e), (v, decimals) => (v === null ? '?' : typeof v === 'number' ? String(Number(v.toFixed(decimals ?? 1))) : String(v)))
  const figure = ({ key, label, value, unit, percent }: KpiModel, within: string[] | null): Figure => {
    const now = state.answers(value, within) ? state.value(value, null, within) : null
    const shown = percent ? '%' : unit
    return { key, label, value: now === null ? null : tidy(Number(now) * (percent ? 100 : 1)), ...(shown ? { unit: shown } : {}) }
  }

  function overview(who?: Person | null): TwinOverview {
    const kpis = model.kpis ?? []
    return {
      model: { id: model.id, title: model.title, ...(model.about ? { about: model.about } : {}) },
      clock: hhmm(state.clock),
      simulated,
      kpis: kpis.map((k) => figure(k, null)),
      places: model.places.map((p) => ({ id: p.id, name: p.name, ...(p.kind ? { kind: p.kind } : {}), kpis: kpis.filter((k) => memory.placesWith(k, state).includes(p.id)).map((k) => figure(k, [p.id])) })),
      types: Object.fromEntries(
        Object.entries(model.types).map(([name, type]) => {
          const all = state.ofType(name)
          const states: Record<string, number> = {}
          for (const e of all) {
            const now = state.statusOf(e)
            if (now !== null) states[now] = (states[now] ?? 0) + 1
          }
          const shown = Object.entries(type.properties ?? {}).filter(([, p]) => !p.hidden)
          const given = Object.entries(type.commands ?? {}).filter(([key]) => !people || mayGive(people, who ?? null, name, key))
          return [
            name,
            {
              label: type.label,
              count: all.length,
              reported: all.filter(told).length,
              ...(type.status ? { states } : {}),
              properties: Object.fromEntries(shown.map(([key, p]) => [key, p.unit ? `${p.label} (${p.unit})` : p.label])),
              ...(given.length ? { commands: Object.fromEntries(given.map(([key, c]) => [key, commandWords(c)])) } : {}),
            },
          ]
        }),
      ),
      // A thing may have gone since its cause was found.
      alerts: memory.findings
        .filter(({ entity }) => state.entities.has(entity.id))
        .map(({ rule, entity, since, affects }) => ({ rule: rule.id, severity: rule.severity, thing: entity.id, place: entity.place, text: words(rule.text, entity), minutes: Math.max(0, Math.round(state.clock - since)), ...(affects.length ? { affects: affects.map((e) => e.id) } : {}) })),
      events: state.events.slice(0, 20).map((e) => {
        const about = e.entity === null ? undefined : state.entities.get(e.entity)
        return { at: hhmm(e.at), text: e.params ? e.text.replace(/\{([^{}]+)\}/g, (whole, inner: string) => e.params![inner] ?? whole) : about ? words(e.text, about) : e.text, ...(e.entity === null ? {} : { thing: e.entity }) }
      }),
    }
  }

  const things: Gateway['things'] = ({ type, place, status }) =>
    [...state.entities.values()]
      .filter((e) => (type === undefined || e.type === type) && (place === undefined || e.place === place) && (status === undefined || state.statusOf(e) === status))
      .map((e) => ({ id: e.id, type: e.type, place: e.place, status: state.statusOf(e), reported: e.at === null ? null : new Date(e.at).toISOString(), values: propertiesOf(e), position: { x: tidy(e.x), z: tidy(e.z) } }))

  const map: Gateway['map'] = (asked) => mapOf({ model, state, memory, told }, asked, { clock: hhmm(state.clock), simulated, alert: words })

  /** Has a command carried out, whoever gives it. */
  async function pass(command: unknown, who?: Person | null): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (simulated) return carryOut(state, command)
    // Tried on a copy first, so that what the model rules out never reaches the machines.
    const tried = carryOut(state.supposed(), command)
    if (!tried.ok) return tried
    // Only what carries commands out can say that one was.
    if (!carry) return { ok: false, reason: 'forbidden' }
    try {
      return await carry(command as TwinCommand, who)
    } catch (error) {
      log(`[lindworm] a command could not be passed on: ${(error as Error).message}`)
      return { ok: false, reason: 'unavailable' }
    }
  }

  prime(state)
  // The state a restart finds itself in, and what is remembered of the time before it.
  if (journal && !simulated) {
    let first = true
    for (const { t, reports, from } of journal.read()) {
      if (first) midnight = startOfDay(t)
      first = false
      state.clock = clockAt(t)
      state.touch()
      // The last hour as closely as it was watched; what is older only for its longer findings, or days of it would take minutes.
      if (t > now() - 3_600_000) memory.pace = WATCHED
      take(reports, t, from)
      record()
    }
    for (const last of known.values()) last.t = now()
  }
  if (!simulated) memory.pace = WATCHED
  opened.forEach(listen)
  tick()
  // What is already so is not news: the first poll tells what happened after.
  for (const e of state.entities.values()) if (told(e)) news(e, now())
  heard.clear()
  gone = []
  lastEvent = state.events[0]?.id ?? 0

  return {
    step(dt) {
      if (simulated) advance(state, dt * rate)
      else {
        tick()
        state.rest(now())
        settle(state, dt / 60)
        tellRest(state)
      }
      record()
    },

    people,
    snapshot: (who) => ({
      version: TWIN_API_VERSION,
      seq,
      clock: state.clock % DAY,
      // What nobody has reported yet is as the model says, which the view has too.
      entities: [...state.entities.values()].filter(told).map(whole),
      ...(model.entities.every((e) => state.entities.has(e.id)) ? {} : { gone: model.entities.filter((e) => !state.entities.has(e.id)).map((e) => e.id) }),
      // Those still to go out are left for the stream, or they would be there twice.
      events: state.events.filter((e) => e.id <= lastEvent).map(eventOf),
      watch: memory.watched(state),
      ...(people ? { may: givenTo(people, who ?? null, model) } : {}),
    }),

    poll() {
      const t = now()
      const out: TwinMessage[] = []
      const minute = Math.floor(state.clock)
      if (minute !== lastMinute) {
        lastMinute = minute
        out.push({ type: 'clock', clock: state.clock % DAY })
      }
      for (const id of gone) out.push({ type: 'gone', id })
      gone = []
      for (const e of state.entities.values()) {
        const patch = told(e) ? news(e, t) : null
        if (patch) out.push({ type: 'entity', entity: patch })
      }
      heard.clear()
      const fresh = state.events.filter((e) => e.id > lastEvent).reverse()
      for (const e of fresh) out.push({ type: 'event', event: eventOf(e) })
      if (fresh.length) lastEvent = fresh[fresh.length - 1].id
      return out.map((m) => ({ ...m, seq: ++seq }))
    },

    async command(command, who) {
      if (!people) return pass(command)
      const { entity, command: name, inputs } = (command ?? {}) as Partial<TwinCommand>
      if (typeof entity !== 'string' || typeof name !== 'string') return { ok: false, reason: 'invalid' }
      const about = state.entities.get(entity)
      const answer = !about || mayGive(people, who ?? null, about.type, name) ? await pass(command, who) : { ok: false as const, reason: 'forbidden' }
      // Who did what is asked afterwards, and what was refused as well.
      log(`[lindworm] ${model.id}: ${quoted(name)}${inputs === undefined ? '' : ` with ${quoted(JSON.stringify(inputs))}`} for ${quoted(entity)} by ${who ? quoted(who.name) : 'nobody known'}: ${answer.ok ? 'accepted' : answer.reason}`)
      return answer
    },

    ingest(body, name = null) {
      if (simulated) return { taken: 0, refused: ['this gateway runs a demo; start it with "simulate": false to connect it'] }
      if (name === null) return accept(Array.isArray(body) ? body : [body])
      if (!Object.hasOwn(mappings, name)) return { taken: 0, refused: [`there is no mapping "${name}"`] }
      const reports = mapMessage(body, mappings[name])
      const sender = senderOf(`mapping ${name}`, mappings[name], body)
      // An empty list is news too, from one whose things are forgotten.
      return reports.length || sender ? accept(reports, sender) : { taken: 0, refused: [`the mapping "${name}" finds nothing in this`] }
    },

    history: () => recorder.write(model.id, memory.past.read()),
    seq: () => seq,
    overview,
    things,
    map,

    health: () => ({
      model: model.id,
      simulated,
      entities: state.entities.size,
      reported: [...state.entities.values()].filter((e) => e.at !== null).length,
      ...(links.length ? { connectors: links.map(({ name, ok, at }) => ({ name, ok, at })) } : {}),
    }),

    ask: async () => void (await Promise.all(opened.map((source) => source.ask?.()))),
    close: async () => {
      await Promise.all(opened.map((source) => source.stop()))
      await journal?.settled?.()
    },
  }
}

const hostOf = (url: string) => URL.parse(url)?.host || url
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)
const dayOf = (clock: number) => Math.floor(clock / DAY) * DAY
