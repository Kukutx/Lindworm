import type { LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import type { Object3D } from 'three'
import type { JsonSchema, ToolSpec } from '../embed/toolSpec'
import type { Json } from '../twin/recorder'
import type { Relief } from '../twin/relief'
import type { Block, Hit as Met, Shade } from '../twin/shade'
import type { AppConfig } from '../app/config'

/**
 * What the shell needs to know about a business to show it.
 *
 * The shell — the scene's canvas and camera, the panels, search, alerts, links, the host API — knows nothing about
 * warehouses, factories or power plants. It asks the active `Domain`, and draws what it answers. A domain is either
 * written in code (`src/domains/warehouse`), where the scene and the cards are its own, or read from a model file
 * (`src/domains/model`), where they are drawn from the model's description. `domain.test.ts` keeps the shell from
 * importing either.
 */

/** Something in the world: its kind, as its domain names it, and its id. The kind `site` is every domain's word for a place. */
export interface Ref {
  kind: string
  id: string
}

/** Where something stands and the box round it, in metres; `heading` 0 faces +z. */
export interface Pose {
  x: number
  y: number
  z: number
  heading: number
  /** Bounding box: width (x), height (y), depth (z) before heading is applied. */
  w: number
  h: number
  d: number
}

/** Blue is work going ahead, green is done or ready, amber asks someone to act, red is stopped. */
export type Tone = 'green' | 'blue' | 'amber' | 'grey' | 'red'
export interface Status {
  label: string
  tone: Tone
}

export type Severity = 'critical' | 'warning' | 'info'

/** A place the camera has a home view of: a warehouse, a plant, a floor. */
export interface Place {
  id: string
  name: string
  address?: string
  kind?: string
  /** The colour of its chip and of its plate. */
  accent: string
  /** World position of the place's own origin, [x, z]. */
  origin: readonly [number, number]
  /** What its home view looks at (local, [x, z]) and how close (px per metre at 1440 wide). */
  focus: readonly [number, number]
  zoom: number
  /** Home view rotation relative to the default azimuth. */
  turn?: number
  /** No hand has framed it: its home view takes in the whole of `bounds` in the room the panels leave, no closer than `zoom`. */
  fits?: boolean
  /** Too much to be seen whole, a town: its home view is what its `focus` and `zoom` say on a phone too. */
  vast?: boolean
  /** Where its name plate is anchored (local). */
  labelAt: readonly [number, number, number]
  /** The box round it (local): centre and size. */
  bounds: { c: readonly [number, number, number]; s: readonly [number, number, number] }
}

/** What a place's plate over the map, and its line in the switcher, say. */
export interface PlaceCard {
  /** How far its bar is filled, 0 to 100; left out where the domain has no such measure. */
  pct?: number
  /** The words under the plate's bar. */
  lines: string[]
  /** A last word in the brand colour, where there is one now. */
  extra: string | null
  /** The longest that last word gets, for measuring room for it while it is away. */
  extraRoom?: string
  /** The one-line summary the switcher shows for the place in view. */
  summary: string
  /** The switcher's own line in its list, and the figure at its right. */
  detail: string
  figure?: string
}

export interface Kpi {
  key: string
  icon: ReactNode
  label: string
  /** The label for a phone's narrow card. */
  short?: string
  /** Whether `short` is used only where the strip stands beside a side sheet. */
  shortBeside?: boolean
  value: string
  /** What this view has watched it change by, and since when; `better`: which way is good, where one is. */
  change?: { by: number; text: string; since: number; better?: 'more' | 'less' }
  sub: string
}

export interface ListTab {
  key: string
  label: string
  /** The rows of its list; null for a view that has none to count. */
  count: number | null
}

/** Something else an alert's cause has a hold on, in words, with what to select to look at it. */
export interface Affected {
  ref: Ref | null
  text: string
}

export interface Alert {
  /** Stable for as long as the cause lasts. */
  id: string
  code: string
  severity: Severity
  /** What to select to look into it. */
  ref: Ref | null
  siteId: string | null
  /** Clock minutes at which it was first seen. */
  since: number
  text: string
  /** What else is held up, late or short because of it; only what the state bears out. */
  affects?: readonly Affected[]
  /** The line of the card opened that it is about, by the `data-part` it is marked with, no two alike: a site's product, `WH-01:helmet`. */
  part?: string
}

export interface Happening {
  id: number
  at: number
  text: string
  tone: 'green' | 'blue' | 'amber' | 'red'
  ref: Ref | null
}

/** Something the search turned up: what to select, and how to describe it. */
export interface Hit {
  ref: Ref
  code: string
  text: string
}

export interface KindSpec {
  icon: LucideIcon
  label(): string
  /** The zoom the camera closes in to on one of these. */
  focusZoom: number
  /** Whether the camera can follow it. */
  follows?: boolean
  /** Part of what stands around: a finger beside something else means that. */
  background?: boolean
}

/** A floor seen from inside a place. */
export interface Hall {
  width: number
  depth: number
  /** The rectangle the view may pan within, in the hall's own metres. */
  bounds: { x0: number; x1: number; z0: number; z1: number }
  /** The corners [x, z, y] of what must stay clear of the panels: walls, racking. */
  shapes: readonly (readonly (readonly [number, number, number])[])[]
}

export interface Interior {
  /** Whether a place can be stepped into. */
  has(site: string): boolean
  hall(site: string): Hall
  /** Whether the hall shows this pick. */
  shows(ref: Ref): boolean
  /** The frame round a pick of this kind indoors. */
  size(kind: string): readonly [number, number, number] | null
  Scene: ComponentType<{ id: string }>
}

/** A storey of a place, as its button names it. */
export interface Storey {
  id: string
  name: string
}

/** The storeys of places that have them: one is shown at a time, or the whole building. */
export interface Storeys {
  /** Lowest first; none for a place that has none. */
  of(site: string): readonly Storey[]
  /** The storey something is on. */
  on(ref: Ref): string | null
  /** The one a place opens at; null for the whole building. */
  opens(site: string): string | null
}

/** A place under the sun. */
export interface SunPlace {
  /** Latitude and longitude of the world's origin, and the compass direction its far side looks in. */
  at: [number, number]
  north?: number
  /** The IANA name of its time zone. */
  zone?: string
  /** What stands in the way of the sun to a point on the plan, the same while nothing there changes; 'soon' while that is on its way, null while nothing is known or where it never will be. */
  shade(at: readonly [number, number]): Shade | 'soon' | null
  /** Whether anything is known of what stands there; asked many times a second. */
  known(): boolean
  /** What a line first meets of what is drawn there, `beside` what stands here too. */
  meet(from: readonly [number, number, number], way: readonly [number, number, number], beside?: readonly Block[]): Met | null
  /** What the shadows rest on, said beside them. */
  basis?(): string
}

export interface MapMark {
  x: number
  z: number
  fill: string
}

export interface MapView {
  x: number
  z: number
  w: number
  d: number
}
/** The map in the corner. */
export interface MiniMapSpec {
  /** The part of the world it shows, in metres: a hook, for one that grows once more of the world is there. */
  useView(): MapView
  /** What stands still: blocks, buildings. Drawn in the map's own svg, in metres. */
  Ground: ComponentType<{ active: string | null }>
  /** How many moving marks there can be, and where each is now (null while it is away). */
  marks(): number
  mark(index: number, dark: boolean): MapMark | null
  /** Where a place's name is written; over its back corner otherwise. */
  nameAt?(site: string): readonly [number, number]
}

export type CommandAnswer = { ok: true } | { ok: false; reason: string }

/** Who moves the world on, and what time it is there. */
export interface Runtime {
  /** True when a backend owns time, so pause and fast-forward do not apply. */
  live(): boolean
  /** Whether nothing of it changes by itself: no backend reports, and nothing is simulated. Its clock is the real one. */
  still?(): boolean
  /** `demo`, or the state of the link to a backend. */
  link(): 'demo' | 'connecting' | 'live' | 'offline'
  /** Minutes since midnight. */
  clock(): number
  start(): void
  step(dt: number): void
  /** Run once a frame after the steps: what is watched and remembered from the world. */
  observe(): void
  resync(): void
  /** While held, what a backend reports is left alone: the view shows the past, and takes the present again after. */
  hold(on: boolean): void
  command(command: unknown): Promise<CommandAnswer>
  /** What the backend itself has kept, as a recording's file; null where it keeps nothing. */
  history?(): Promise<string | null>
}

/** How a world's past is kept and shown again (see `src/twin/recorder.ts`). */
export interface Recordable {
  /** Everything that moves, as plain JSON that shares nothing with the world. */
  capture(): Json
  /** Puts the world in a recorded state, `k` of the way (0 to 1) towards the next one. */
  restore(frame: Json, next: Json | null, k: number): void
  /** Whether a state is of this world as it is set up, for one that comes from a file. */
  fits(state: Json): boolean
  /** What the domain remembers beside its frames (the readings behind its charts), which goes into a recording's file with them. */
  past?: { read(): Json; write(past: Json): void }
  /**
   * Where in a frame it stands where a thing is, for the trail behind a pick. Null for what does not move, and for what
   * is only drawn somewhere: a trail says where a thing has been, so it is never made of a guess.
   */
  trace?(ref: Ref): Trace | null
  /**
   * The same of everything that moves, for where it has been busy; none, where nothing ever does. `kept` gives the keys there
   * have been under a path in any frame, so that what has left since is counted too.
   */
  tracks?(kept: (path: readonly string[]) => readonly string[]): readonly Track[]
}

/** How the place of one of all that move is read: with what it is, and how many metres of ground it takes across. */
export interface Track extends Trace {
  at(values: readonly (Json | undefined)[]): { x: number; y: number; z: number; run: string; kind: string; wide: number } | null
}

/** How the place of one thing is read from recorded frames. */
export interface Trace {
  /** The values it takes, by the keys that lead to them in a frame. */
  paths: readonly (readonly string[])[]
  /** Where it was by those values, in world coordinates; null while that was not known. The way between two of another `run` (a visit, a building) is not drawn. */
  at(values: readonly (Json | undefined)[]): { x: number; y: number; z: number; run: string } | null
  /** The corners it went round from one frame's values to the next one's, where its way is known: between the two is a straight line otherwise. */
  corners?(from: readonly (Json | undefined)[], to: readonly (Json | undefined)[]): readonly { x: number; y: number; z: number }[]
}

/** One assumption of a what-if that the reader can change. */
export interface Lever {
  key: string
  label(): string
  /** What the number counts, after it. */
  unit?(value: number): string
  min: number
  max: number
  step: number
  /** What it is now: a what-if with every lever here is the baseline. */
  now: number
}

/** One figure followed forward by a projection. */
export interface Outlook {
  key: string
  label: string
  /** A figure as the interface writes it. */
  format: 'integer' | 'percent' | 'decimal'
  unit?: string
  /** Whether more of it is better, worse, or neither. */
  better?: 'more' | 'less'
  /** One reading per entry of `ProjectionResult.minutes`. */
  baseline: number[]
  scenario: number[]
}

export interface ProjectionResult {
  /** Minutes ahead of now each reading was taken at. */
  minutes: number[]
  series: Outlook[]
  /** How many runs were averaged; one where nothing in the model is random. */
  runs: number
}

export interface ProjectionRequest {
  site: string | null
  minutes: number
  levers: Record<string, number>
}

/** Runs the world forward from now, as it stands and as changed. */
export interface Projector {
  /** What can be changed, for a place or for them all. */
  levers(site: string | null): Lever[]
  /** How far ahead can be asked for, in minutes. */
  horizons: readonly number[]
  run(request: ProjectionRequest): Promise<ProjectionResult>
  /** What the figures rest on, said beside them. */
  basis(): string
}

/** Something whose picture is taken for the panels, and the angle it is taken from. */
export interface Portrait {
  object: Object3D
  azimuth?: number
  elevation?: number
  pad?: number
}

export interface Domain {
  readonly id: string
  /** The words after the product's name in the page's title. */
  title(): string

  /** Takes the deployment's settings, before the world starts. */
  setUp?(settings: AppConfig): void | Promise<void>
  /** What a deployment's extension script may call, beside the shell's own. */
  extensionApi?: Record<string, unknown>

  runtime: Runtime
  recording: Recordable
  projector?: Projector

  /** The places of this deployment, in order. The same array for as long as the domain is active. */
  places: readonly string[]
  place(id: string): Place
  card(id: string): PlaceCard
  /** The words under "Network overview" in the switcher. */
  networkLine(): string
  /** Where the view of them all looks and what it takes in, in metres along the screen at the home heading. */
  network: { x: number; z: number; across: number; down: number }
  /** Points [x, z, y] in the world that a phone's home view of a place keeps in sight beside its bounds. */
  framing?(site: string, lens: boolean): number[][]

  kinds: Readonly<Record<string, KindSpec>>
  /** The kinds its scene can leave out, as the store's `hidden` says; none, where it cannot. */
  hides?: readonly string[]
  /** How close the camera comes to one thing (px per metre), where that is not as close as to every other of its kind. */
  zoomOf?(ref: Ref): number | undefined
  /** Its shape on the ground, from where it stands, where that is not the box round it: what marks a pick follows it. */
  outlineOf?(ref: Ref): readonly (readonly [number, number])[] | undefined
  exists(ref: Ref): boolean
  /** Whether something that does not exist may before long: what is asked for is then on its way. */
  coming?(ref: Ref): boolean
  poseOf(ref: Ref, out: Pose): boolean
  siteOf(ref: Ref): string | undefined
  /** The pill over it: its code, and what it is doing. */
  labelOf(ref: Ref): readonly [string, string] | null
  /** How much higher than its box its pill stands. */
  liftOf?(ref: Ref): number
  /** What stands still and is known by a name, for saying where a spot on the ground is: the nearest of them. */
  landmarks?(): readonly Ref[]
  /** Whether it is on the move, so that a pick follows it. */
  isMoving(ref: Ref): boolean
  search(query: string, limit?: number, kind?: string): Hit[]
  searchHint(): { short: string; long: string }
  /** Called when something leaves the world, so that a pick of it is let go. */
  onGone(listener: (ref: Ref) => void): void

  kpis(sites: readonly string[]): Kpi[]
  tabs(sites: readonly string[]): ListTab[]
  List: ComponentType<{ tab: string; sites: readonly string[]; legend?: boolean }>
  /** A key that stays in view under a list that scrolls. */
  ListKey?: ComponentType<{ tab: string }>
  /** The card of what is selected, or null when it is no longer there. */
  detail(ref: Ref): ReactNode | null
  /** The card shown while nothing is selected: of a place, or of all of them (null). */
  PlaceDetail: ComponentType<{ id: string | null }>
  /** The strip at the foot of a desktop, and the same in a phone's sheet. */
  Tracker?: ComponentType
  TrackerSection?: ComponentType
  alerts(): Alert[]
  events(): Happening[]
  map?: MiniMapSpec

  /** Everything out in the open. */
  Scene: ComponentType
  /** What a pick or a hover adds to the scene beyond its frame and name. */
  Overlays?: ComponentType<{ selection: Ref | null; hover: Ref | null }>
  interior?: Interior
  storeys?: Storeys
  /** Whose maps and figures are on screen, where their terms ask for them to be named. */
  credits?(): { text: string; link?: string }[]
  /** The lie of the land, once it is known; null where it is level. */
  land?(): Relief | null
  /** Where on the earth it lies, for a look at the sun and at what stands in its way; none, where nobody has said. */
  sun?: SunPlace
  portrait(key: string): Portrait | null
  /** Colours the domain tells things apart by, so the dark theme can keep them apart too. */
  palette(): readonly string[]

  /** The domain's part of `getState()`. */
  summary(alerts: readonly Alert[]): Record<string, unknown>
  /** What a command tool of the domain's is, and the command a call of it makes. */
  tools: readonly ToolSpec[]
  toCommand(tool: string, input: unknown): unknown | null
  /** How `get_state` and `find` are described to an assistant. */
  describe(): { state: string; find: string; interior: string }
}

export type { Json, JsonSchema, ToolSpec }
