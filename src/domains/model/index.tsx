import { config } from '../../app/config'
import { Building2, MapPin } from 'lucide-react'
import type { Alert, Domain, Hit, Kpi, PlaceCard as Card, Portrait, Ref, Trace, Track } from '../../domain'
import { SITE } from '../../domain'
import type { ToolSpec } from '../../embed/toolSpec'
import { checkInput } from '../../embed/toolSpec'
import { t } from '../../i18n'
import { fmtChange, fmtInt, fmtPct } from '../../i18n/format'
import { HOME_AZIMUTH } from '../../scene/camera'
import { mats } from '../../scene/materials'
import { httpFeed, readHistory } from '../../twin/httpFeed'
import { publicFeed, toldBy } from '../../twin/publicFeed'
import { kpiKey } from '../../twin/memory'
import { commandWords, type TwinModel } from '../../twin/model'
import { pathOf } from '../../twin/simulate'
import type { Entity } from '../../twin/state'
import { Group, Mesh, type BufferGeometry } from 'three'
import { networkOf, placeOf } from './frame'
import { BuildingCard } from './panels/building'
import { AllPlaces, EntityCard, PlaceCard } from './panels/details'
import { iconOf } from './panels/icons'
import { ModelList } from './panels/lists'
import { mapOf } from './panels/map'
import { accentOf, lineOf, measureOf, tabsOf } from './panels/reading'
import { projectorOf } from './projector'
import { originOf, glassMat } from './scene/crowd'
import { buildPlace } from './scene/ground'
import { floorShown } from '../../store/useStore'
import { ModelScene } from './scene/ModelScene'
import { pictureOf } from './scene/town'
import { Plans } from './scene/plans'
import { floorAt, groundUnder, onScreen } from './storeys'
import { AT_REST, bodyOf, stand } from './scene/shapes'
import { boxOf } from '../../twin/outline'
import { placeIn } from '../../twin/cityTiles'
import { learn, outlookOf } from './outlook'
import { Around, BUILDING, buildingName, heightText } from './surroundings'
import { clockOf, Twin } from './twin'
import { doing, eventText, kpiOf, line, lineKnown, nameOf, placeName, say, statusOf, valueText } from './words'

/** Over how many minutes a KPI's change is measured. */
const CHANGE_OVER = 60
/** Most things `getState()` lists: past it an assistant is to ask for them by name. */
const TOLD = 500
/** The first of each type, where there are more than are told: the few of one are not left out for the many of another. */
export function firstOf<T extends { type: string }>(things: readonly T[], most: number): readonly T[] {
  if (things.length <= most) return things
  const count = new Map<string, number>()
  for (const { type } of things) count.set(type, (count.get(type) ?? 0) + 1)
  const share = new Map<string, number>()
  let [room, types] = [most, count.size]
  for (const [type, n] of [...count].sort((a, b) => a[1] - b[1])) {
    const own = Math.min(n, Math.floor(room / types--))
    share.set(type, own)
    room -= own
  }
  return things.filter(({ type }) => {
    const left = share.get(type)!
    share.set(type, left - 1)
    return left > 0
  })
}
/** How far about the spot a place is opened at its small picture reaches, in metres. */
const PICTURED = 1500
const RAD = Math.PI / 180

/**
 * A domain made from a model file: its scene, its cards, its lists and its alerts are all drawn from what the file
 * says, so one more business is one more file. `docs/MODELS.md` describes the file.
 */
export function modelDomain(model: TwinModel): Domain {
  const twin = new Twin(model)
  const around = new Around(model)
  around.subscribe(() => void (twin.land = around.now?.land ?? null))
  const { state } = twin
  const places = model.places.map((p) => p.id)
  const placeModel = (id: string) => model.places.find((p) => p.id === id)!
  const { network } = networkOf(model)
  const base = config.apiBase || `/api/v2/${model.id}`
  const known = new Map(model.places.map((p) => [p.id, placeOf(p, p.name)]))
  /** Each storey as the camera takes it, by place and storey. */
  const storeys = new Map(model.places.map((p) => [p.id, new Map((p.floors ?? []).map((f) => [f.id, placeOf(p, p.name, f)]))]))
  const find = (ref: Ref): Entity | undefined => {
    const entity = state.entities.get(ref.id)
    return entity?.type === ref.kind ? entity : undefined
  }

  function alerts(): Alert[] {
    const out: Alert[] = []
    if (twin.link === 'offline') out.push({ id: 'link', code: 'link.offline', severity: 'critical', ref: null, siteId: null, since: state.clock, text: t('Connection to the backend is down — the view may be out of date') })
    for (const { id, rule, entity, since, affects } of twin.findings) {
      // It may have left since it was found.
      if (!state.entities.has(entity.id)) continue
      out.push({ id, code: rule.id, severity: rule.severity, ref: { kind: entity.type, id: entity.id }, siteId: entity.place, since, text: line(twin, rule.text, entity), affects: affects.filter((e) => state.entities.has(e.id)).map((e) => ({ ref: { kind: e.type, id: e.id }, text: `${nameOf(twin, e)} · ${statusOf(twin, e).label}` })) })
    }
    if (twin.live) {
      for (const [type, { silent }] of Object.entries(model.types)) {
        if (silent === undefined) continue
        for (const e of state.ofType(type)) {
          const minutes = twin.silentFor(e)
          if (minutes !== null) out.push({ id: `silent:${e.id}`, code: 'silent', severity: 'warning', ref: { kind: type, id: e.id }, siteId: e.place, since: state.clock - minutes, text: t('{id} has not reported for {n} min', { id: nameOf(twin, e), n: Math.round(minutes) }) })
        }
      }
    }
    return out
  }

  /** What a place's plate says. */
  function card(id: string): Card {
    const place = placeModel(id)
    const pct = measureOf(twin, id)
    const urgent = twin.findings.filter((f) => f.entity.place === id && f.rule.severity !== 'info').length
    const words = lineOf(twin, id, tabsOf(twin, [id]).filter((tab) => tab.count).slice(0, 2).map((tab) => `${tab.label} ${fmtInt(tab.count!)}`).join(' · '))
    const measure = pct === undefined ? null : `${fmtPct(pct)} ${say(twin, place.measure!.label)}`
    return {
      pct,
      lines: [measure, words].filter((l): l is string => !!l),
      extra: urgent ? t('{n} alerts', { n: urgent }, urgent) : null,
      extraRoom: t('{n} alerts', { n: 2 }, 2),
      summary: [measure, words].filter(Boolean).join(' · '),
      detail: words,
      figure: pct === undefined ? undefined : fmtPct(pct),
    }
  }

  function kpis(ids: readonly string[]): Kpi[] {
    // The strip has room for three; the card of a place shows them all.
    return (model.kpis ?? []).slice(0, 3).map((kpi) => {
      // Of the place shown where it says something of it; else of the whole, and named so.
      const place = ids.length === 1 && twin.placesWith(kpi).includes(ids[0]) ? ids[0] : null
      const scope = place === null ? null : [place]
      const where = place === null ? t('{n} sites', { n: places.length }, places.length) : placeName(twin, place)
      const now = kpiOf(twin, kpi, scope)
      const Icon = iconOf(kpi.icon)
      const before = twin.series.of(kpiKey(kpi.key, place), state.clock, CHANGE_OVER)[0]
      const decimals = kpi.decimals ?? 0
      const scale = kpi.percent ? 100 : 1
      const by = now.value === null || !before || state.clock - before.at < 5 ? 0 : Math.round((now.value - before.value) * scale * 10 ** decimals) / 10 ** decimals
      return {
        key: kpi.key,
        icon: <Icon size={20} strokeWidth={2.1} className="text-brand" />,
        label: say(twin, kpi.label),
        short: kpi.short && say(twin, kpi.short),
        shortBeside: true,
        value: now.text,
        change: by ? { by, text: fmtChange(by, decimals, kpi.percent), since: before.at, better: kpi.better } : undefined,
        // Where there is one place only, it need not be said which.
        sub: [kpi.sub && lineKnown(twin, kpi.sub, scope), places.length > 1 || !kpi.sub ? where : null].filter(Boolean).join(' · '),
      }
    })
  }

  const trace = (ref: Ref): Trace | null => (find(ref) ? traceOf(ref.id) : null)
  /** Under a backend a thing stands where the model has it until something is heard of it. */
  function traceOf(id: string): Trace {
    const of = (key: string) => ['state', 'entities', id, key]
    return {
      paths: [of('x'), of('y'), of('z'), of('place'), of('at'), of('route'), of('along'), of('floor')],
      at([x, y, z, place, at, , , floor]) {
        if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' || (twin.live && typeof at !== 'number')) return null
        const on = typeof place === 'string' ? place : null
        const storey = typeof floor === 'string' ? floor : null
        // Only where it was on the storey shown; its way from one to another is no line.
        const lift = floorAt(twin, on, storey)
        if (lift === null) return null
        const [ox, oz] = originOf(twin, on)
        return { x: ox + x, y: lift + groundUnder(twin, on, ox + x, oz + z) + y, z: oz + z, run: `${on ?? ''}/${storey ?? ''}` }
      },
      // Only the model's own rules move a thing along its route, and they keep to it.
      corners([, y, , place, , route, from, floor], [, , , , , same, to]) {
        const way = typeof route === 'string' && route === same ? model.routes?.[route] : undefined
        if (!way || typeof from !== 'number' || typeof to !== 'number' || from === to) return []
        const { points, at, length } = pathOf(way)
        const on = typeof place === 'string' ? place : null
        const [ox, oz] = originOf(twin, on)
        const lift = floorAt(twin, on, typeof floor === 'string' ? floor : null) ?? 0
        const end = to > from ? to : to + length
        return [0, length]
          .flatMap((round) => at.map((d, i) => ({ d: d + round, p: points[i] })))
          .filter(({ d }) => d > from && d < end)
          .map(({ p }) => ({ x: ox + p[0], y: lift + groundUnder(twin, on, ox + p[0], oz + p[1]) + (typeof y === 'number' ? y : 0), z: oz + p[1] }))
      },
    }
  }

  /** What is on a route goes along it, at a pace of its own where its type gives none. */
  const routed = new Set(model.entities.flatMap((e) => (e.route ? [e.type] : [])))
  const moves = (type: string) => model.types[type]?.speed !== undefined || model.types[type]?.stands !== undefined || routed.has(type)
  /** Everything there has been of a type that moves. */
  const tracks = (kept: (path: readonly string[]) => readonly string[]): Track[] =>
    kept(['state', 'entities']).map((id) => {
      const one = traceOf(id)
      return {
        ...one,
        paths: [...one.paths, ['state', 'entities', id, 'type']],
        at(values) {
          const type = values[one.paths.length]
          if (typeof type !== 'string' || !model.types[type] || !(moves(type) || typeof values[5] === 'string')) return null
          const at = one.at(values)
          const [w, , d] = model.types[type].size
          return at && { ...at, kind: type, wide: Math.min(w, d) }
        },
      }
    })

  function search(query: string, limit = 7, kind?: string): Hit[] {
    const needle = query.trim().toLowerCase()
    if (!needle) return []
    const hits: Hit[] = []
    const add = (ref: Ref, code: string, text: string) => {
      if ((!kind || ref.kind === kind) && `${code} ${text}`.toLowerCase().includes(needle)) hits.push({ ref, code, text })
      return hits.length >= limit
    }
    for (const p of model.places) if (add({ kind: SITE, id: p.id }, p.id, say(twin, p.name))) return hits
    for (const e of state.entities.values()) {
      const type = model.types[e.type]
      const texts = Object.entries(type.properties ?? {}).flatMap(([key, p]) => (!p.hidden && typeof e.properties[key] === 'string' ? [valueText(twin, p, e.properties[key])] : []))
      if (add({ kind: e.type, id: e.id }, nameOf(twin, e), [type.title !== undefined && e.id, say(twin, type.label), e.place !== null && placeName(twin, e.place), ...texts].filter(Boolean).join(' · '))) return hits
    }
    if (!kind || kind === BUILDING) hits.push(...around.search(needle, limit - hits.length))
    return hits
  }

  /** The one tool every model has for what its commands do. */
  const commands = Object.entries(model.types).flatMap(([type, { commands: own = {} }]) => Object.entries(own).map(([command, how]) => ({ type, command, label: commandWords(how) })))
  const OPERATE: ToolSpec = {
    name: 'operate',
    description: `Give a command to one thing. Commands by type: ${commands.map(({ type, command, label }) => `${type}: ${command} (${label})`).join('; ')}. A command that does not fit the thing’s state is refused.`,
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'The id of the thing, as get_state and find give it.' }, command: { type: 'string', enum: [...new Set(commands.map((c) => c.command))] }, inputs: { type: 'object', description: 'What the command has to be told, by name, where its description lists inputs.' } }, required: ['id', 'command'], additionalProperties: false },
    effect: 'operation',
  }
  const tools = commands.length ? [OPERATE] : []

  function portrait(key: string): Portrait | null {
    const cut = key.indexOf(':')
    const [kind, arg] = [key.slice(0, cut), key.slice(cut + 1)]
    const building = around.building({ kind, id: arg })
    if (building) return { object: pictureOf(building, placeIn(arg)[1], model.surroundings), azimuth: HOME_AZIMUTH, elevation: 0.6 }
    const type = kind === 'type' ? state.typeOf(arg) : undefined
    if (type) {
      const body = bodyOf(type)
      const object = new Group()
      const add = (geometry: BufferGeometry | null, clear = false) => {
        if (!geometry) return null
        const mesh = new Mesh(geometry, clear ? glassMat() : mats().vc)
        object.add(mesh)
        return mesh
      }
      add(body.still)
      add(body.status)
      for (const { part, geometry } of body.moving) {
        const mesh = add(geometry, part.glass)!
        mesh.matrixAutoUpdate = false
        stand(part, part.level === undefined ? AT_REST : { ...AT_REST, level: 0.7 }, mesh.matrix)
      }
      add(body.glass, true)
      const sample = state.ofType(arg)[0]
      const plan = sample && Plans.picture(twin, [{ ...sample, x: 0, y: 0, z: 0, heading: 0 }])
      if (plan) object.add(plan)
      return { object, azimuth: 0.7, elevation: 0.45 }
    }
    if (kind === 'site' && places.includes(arg)) {
      const object = buildPlace({ ...placeModel(arg), zones: [] })
      object.position.set(0, 0, 0)
      // A place with no ground of its own is what stands there.
      const { bare, view } = placeModel(arg)
      const [x, z] = view?.focus ?? [0, 0]
      // Of a whole city, what lies about the spot it is opened at: the rest would be too small to see.
      const about = (e: Entity) => e.place === arg && (view?.zoom === undefined || Math.hypot(e.x - x, e.z - z) < PICTURED)
      const plan = bare ? Plans.picture(twin, [...state.entities.values()].filter(about)) : null
      if (plan) object.add(plan)
      return { object, azimuth: HOME_AZIMUTH + (known.get(arg)!.turn ?? 0), elevation: 0.5, pad: 1.02 }
    }
    return null
  }

  return {
    id: model.id,
    title: () => say(twin, model.title),

    runtime: {
      live: () => twin.live,
      still: () => !twin.live && twin.still,
      link: () => twin.link,
      clock: () => state.clock,
      start: () => {
        void learn(twin)
        twin.start(config.live ? httpFeed(base) : model.feeds?.length ? publicFeed(model.feeds, () => clockOf(model)) : null, config.live || !model.feeds ? null : toldBy(model.feeds))
      },
      step: (dt) => twin.step(dt),
      observe: () => twin.observe(),
      resync: () => twin.resync(),
      hold: (on) => twin.hold(on),
      command: (command) => twin.command(command),
      history: () => (config.live ? readHistory(base) : Promise.resolve(null)),
    },
    recording: { capture: () => twin.memory.capture(state), restore: (frame, next, k) => twin.memory.restore(state, frame, next, k), fits: (frame) => twin.memory.fits(frame), past: twin.memory.past, trace, ...(Object.keys(model.types).some(moves) && { tracks }) },
    projector: projectorOf(twin),

    places,
    // Named anew each time: the reader may have changed the language.
    place: (id) => Object.assign(storeys.get(id)!.get(floorShown(id) ?? '') ?? known.get(id)!, { name: say(twin, placeModel(id).name) }),
    card,
    networkLine: () => {
      const urgent = twin.findings.filter((f) => f.rule.severity !== 'info').length
      const sites = t('{n} sites', { n: places.length }, places.length)
      return urgent ? `${sites} · ${t('{n} alerts', { n: urgent }, urgent)}` : sites
    },
    network,

    kinds: {
      [SITE]: { icon: MapPin, label: () => t('Site'), focusZoom: 0 },
      ...(model.surroundings && { [BUILDING]: { icon: Building2, label: () => t('Building'), focusZoom: 6, background: true } }),
      ...Object.fromEntries(
        Object.entries(model.types).map(([key, type]) => [
          key,
          { icon: iconOf(type.icon), label: () => say(twin, type.label), focusZoom: type.zoom ?? closeTo(type.size), follows: moves(key) },
        ]),
      ),
    },
    zoomOf(ref) {
      const building = around.building(ref)
      if (building) return closeTo([...boxOf(building.outline).size, building.height])
      const entity = find(ref)
      return entity?.size && model.types[entity.type].zoom === undefined ? closeTo(entity.size) : undefined
    },
    outlineOf(ref) {
      const building = around.building(ref)
      if (building) return around.outlineOf(building)
      const entity = find(ref)
      return entity && state.outlineOf(entity)?.outline
    },
    hides: Object.keys(model.types),
    exists: (ref) => (ref.kind === SITE ? places.includes(ref.id) : !!find(ref) || !!around.building(ref)),
    coming: (ref) => around.coming(ref),
    poseOf(ref, out) {
      if (ref.kind === SITE) {
        const place = known.get(ref.id)
        if (!place) return false
        const [w, h, d] = place.bounds.s
        Object.assign(out, { x: place.origin[0], y: groundUnder(twin, ref.id, ...place.origin), z: place.origin[1], heading: 0, w, h, d })
        return true
      }
      const building = around.building(ref)
      if (building) return around.poseOf(building, out)
      const entity = find(ref)
      if (!entity) return false
      const [ox, oz] = originOf(twin, entity.place)
      const [w, h, d] = state.sizeOf(entity)
      Object.assign(out, { x: ox + entity.x, y: (floorAt(twin, entity.place, entity.floor) ?? 0) + groundUnder(twin, entity.place, ox + entity.x, oz + entity.z) + entity.y, z: oz + entity.z, heading: entity.heading * RAD, w, h, d })
      return true
    },
    siteOf: (ref) => (ref.kind === SITE ? (places.includes(ref.id) ? ref.id : undefined) : (find(ref)?.place ?? undefined)),
    labelOf(ref) {
      if (ref.kind === SITE) return places.includes(ref.id) ? [ref.id, placeName(twin, ref.id)] : null
      const building = around.building(ref)
      if (building) return [buildingName(building), heightText(building)]
      const entity = find(ref)
      return entity ? [nameOf(twin, entity), statusOf(twin, entity).label] : null
    },
    isMoving: (ref) => !!find(ref)?.moving,
    landmarks: () => [...state.entities.values()].filter((e) => e.place !== null && !moves(e.type) && onScreen(twin, e)).map((e) => ({ kind: e.type, id: e.id })),
    search,
    searchHint: () => ({ short: t('Search'), long: t('Search by id, kind, site or any text') }),
    onGone: (listener) => (state.onGone = (entity) => listener({ kind: entity.type, id: entity.id })),

    kpis,
    tabs: (ids) => tabsOf(twin, ids),
    List: ({ tab, sites }) => <ModelList twin={twin} tab={tab} sites={sites} />,
    detail(ref) {
      if (around.building(ref)) return <BuildingCard around={around} id={ref.id} />
      const entity = find(ref)
      return entity ? <EntityCard twin={twin} entity={entity} /> : null
    },
    PlaceDetail: ({ id }) => (id === null ? <AllPlaces twin={twin} alerts={alerts()} /> : <PlaceCard twin={twin} id={id} alerts={alerts()} />),
    alerts,
    events: () => state.events.map((e) => ({ id: e.id, at: e.at, tone: e.tone, ref: e.entity !== null && e.type !== null ? { kind: e.type, id: e.entity } : null, text: eventText(twin, e) })),
    map: mapOf(twin, around),

    Scene: () => <ModelScene twin={twin} around={around} />,
    storeys: twin.levels.size
      ? {
          of: (site) => (placeModel(site).floors ?? []).map((f) => ({ id: f.id, name: say(twin, f.name) })),
          on: (ref) => (ref.kind === SITE ? null : (find(ref)?.floor ?? null)),
          opens: (site) => placeModel(site).view?.floor ?? null,
        }
      : undefined,
    credits: () => [
      ...(around.now?.credit ? [{ text: around.now.credit, link: around.now.link }] : []),
      ...(config.live ? [] : (model.feeds ?? []).flatMap(({ credit, link }) => (credit ? [{ text: say(twin, credit), link }] : []))).filter(({ text }, i, all) => all.findIndex((c) => c.text === text) === i),
    ],
    land: () => twin.land,
    sun: model.geo && { ...model.geo, shade: (at) => around.shade(at), known: () => around.now !== null, meet: (from, way, beside) => around.meetAll(from, way, beside), basis: () => around.basis() },
    portrait,
    palette: () => places.map((id) => accentOf(twin, id)),

    summary(found) {
      const things = [...state.entities.values()]
      return {
        model: { id: model.id, title: model.title, ...(model.about ? { about: model.about } : {}) },
        sites: model.places.map((p) => ({ id: p.id, name: placeName(twin, p.id), kind: p.kind, ...(p.floors ? { floors: p.floors.map((f) => ({ id: f.id, name: say(twin, f.name) })) } : {}), alerts: found.filter((a) => a.siteId === p.id && a.severity !== 'info').length, ...Object.fromEntries((model.kpis ?? []).filter((k) => twin.placesWith(k).includes(p.id)).map((k) => [k.key, tidy(kpiOf(twin, k, [p.id]).value)])) })),
        ...(around.now ? { surroundings: { title: around.now.title, buildings: around.now.count, credit: around.now.credit } } : {}),
        kpis: (model.kpis ?? []).map((k) => ({ key: k.key, label: say(twin, k.label), text: kpiOf(twin, k, null).text })),
        entities: firstOf(things, TOLD).map((e) => ({ id: e.id, type: e.type, site: e.place, ...(e.floor === null ? {} : { floor: e.floor }), status: state.statusOf(e), doing: doing(twin, e), values: Object.fromEntries(Object.entries(e.properties).map(([key, value]) => [key, typeof value === 'number' ? tidy(value) : value])), ...expected(twin, e) })),
        ...(things.length > TOLD ? { more: things.length - TOLD } : {}),
      }
    },
    tools,
    toCommand(tool, input) {
      if (tool !== OPERATE.name || !tools.length) return null
      const { id, command, inputs } = checkInput(OPERATE, input)
      return { type: 'command', entity: id, command, ...(inputs ? { inputs } : {}) }
    },
    describe: () => ({
      state: `Read the current state of ${model.about ?? model.title}: the clock, each site with its figures, every thing with its status and readings, the open alerts, and what the 3D view is showing. Call this before answering questions about it or acting on it.`,
      find: 'Find things by any text that identifies them: an id, a kind, a site name, a text they carry. Returns references that `select` accepts.',
      interior: '',
    }),
  }
}

/** How close to come to a thing of a size: near enough to see it, far enough to see it whole. */
const closeTo = (size: readonly number[]) => {
  const most = Math.max(...size)
  return Math.min(38, Math.max(Math.min(10, 480 / most), 190 / most))
}

/** What the figures of a thing usually are at this hour, and are likely to be, for an assistant; nothing where that is not known. */
function expected(twin: Twin, e: Entity) {
  const known = twin.usual === null ? [] : Object.keys(e.properties).flatMap((name) => {
    const outlook = outlookOf(twin, e, name)
    return outlook ? [[name, { usual: Math.round(outlook.usually), ahead: outlook.ahead.map(({ hours, value, within }) => ({ hours, about: Math.round(value), giveOrTake: Math.round(within) })) }] as const] : []
  })
  return known.length ? { expected: Object.fromEntries(known) } : {}
}

const tidy = (n: number | null) => (n === null ? null : Math.round(n * 1000) / 1000 || 0)

