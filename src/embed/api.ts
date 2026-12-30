import type { ToolResult, ToolSpec } from './toolSpec'

/** Something in the world: its kind, as the domain shown names it (`truck`, `dock`, `machine`…), and its id. */
export interface EntityRef {
  kind: string
  id: string
}
export type CommandAnswer = { ok: true } | { ok: false; reason: string }

/**
 * The host API, as types only.
 *
 * This file is the public face of the view: what a host page, the embedding
 * SDK and an assistant's tool loop are written against. It imports nothing
 * that runs, so the SDK's type declarations can be generated from it without
 * dragging the application in.
 */
export type Lang = 'en' | 'zh' | 'it' | (string & {})
export type Theme = 'light' | 'dark'
export type Projection = 'perspective' | 'isometric'

/** What `getState()` says whatever the business shown is. The domain adds its own part (`WarehouseState`, `ModelState`). */
export interface ViewSummary {
  version: number
  /** What is being shown: `warehouse`, or the id of a model. */
  domain: string
  /** Local time at the sites, HH:MM, and the same in minutes since midnight. */
  clock: string
  clockMinutes: number
  source: 'demo' | 'live' | 'static'
  link: string
  /** Set while the view shows its past: the moment on screen, as `clock` above, and the stretch it can show, HH:MM. */
  replaying: { clock: string; from: string; to: string } | null
  language: Lang
  theme: Theme
  view: { site: string; network: boolean; inside: string | null; /** The storey shown, where the site has them; null for the whole building. */ floor?: string | null; /** Kinds of things left out of the scene. */ hidden?: readonly string[]; selection: EntityRef | null; graphics: 'ok' | 'lost' | 'failed' }
  sites: { id: string; name: string; kind?: string; alerts: number; floors?: { id: string; name: string }[] }[]
  /** `affects`: what else each has a hold on, where that can be told. */
  alerts: { id: string; code: string; severity: string; text: string; ref: EntityRef | null; since: string; affects?: { ref: EntityRef | null; text: string }[] }[]
  /**
   * How start-up went. `config` is `unreadable` when the deployment's config
   * file is there but could not be used, so the view runs on its defaults;
   * `finished` is false when start-up stopped part way; `skipped` lists the
   * extension modules from the config that could not be loaded.
   */
  startup: { finished: boolean; config: 'none' | 'loaded' | 'unreadable'; skipped: string[] }
}

/** The warehouse's part of `getState()`. */
export interface WarehouseState {
  /**
   * `trucksOnSite` are reversing into or at a bay; `trucksInbound` are on the road or at the gate. No truck is in both.
   * `docksInUse` counts the bays with a truck docked or reversing in, as the interface's "Truck bays … in use" does;
   * `docksBusy` also counts the bays booked for a truck still inbound, and is kept for hosts that read it.
   */
  sites: { id: string; name: string; kind: string; fillPercent: number; stock: number; capacity: number; docksBusy: number; docksInUse: number; docksTotal: number; trucksOnSite: number; trucksInbound: number; alerts: number }[]
  docks: { id: string; site: string; label: string; closed: boolean; truck: string | null }[]
  /** `status` is enroute | gate | docking | working | departing. */
  trucks: { id: string; site: string; dock: string; carrier: string; flow: 'inbound' | 'outbound'; status: string; held: boolean; palletsDone: number; palletsTotal: number; minutesLeft: number; minutesLate?: number; delayReason?: string }[]
  forklifts: { id: string; site: string; status: string; battery: number; truck: string | null; resting: boolean }[]
}

/** A model's part of `getState()`: every entity, with its properties and readings as the model names them. */
export interface ModelState {
  entities: { id: string; type: string; site: string; name?: string; values: Record<string, unknown> }[]
}

/** The state of the warehouse, which is what is shown unless a deployment says otherwise. */
export type StateSummary = Omit<ViewSummary, 'sites'> & WarehouseState

export interface LeverInfo {
  key: string
  label: string
  min: number
  max: number
  step: number
  now: number
}

/** A projection: each figure's readings, `minutes` ahead of now, with everything as it is and with the changes. */
export interface Outcome {
  basis: string
  minutes: number[]
  series: { key: string; label: string; unit?: string; baseline: number[]; scenario: number[] }[]
}

/** Where it has been busy: the spots where the most went on between two times, HH:MM. */
export interface Busiest {
  from: string
  to: string
  /** What was counted: how often something came by, or for how many minutes something was there; and the kinds that count for it. */
  what: 'passes' | 'minutes'
  kinds: string[]
  /** `near` is what stands there or next to it, `name` what the view calls that. */
  spots: { value: number; site: string | null; near: (EntityRef & { name: string }) | null; x: number; z: number }[]
}

export interface BridgeEvents {
  ready: { version: number }
  selection: EntityRef | null
  site: { site: string; network: boolean; inside: string | null }
  alerts: StateSummary['alerts']
}

export interface HostApi<State extends object = StateSummary> {
  version: number
  getState(): State
  /** Selects and flies to an entity; `null` clears the selection. Returns false if it does not exist. */
  select(ref: EntityRef | null): boolean
  goToSite(id: string): boolean
  showNetwork(): void
  setLanguage(lang: Lang): void
  setTheme(theme: Theme): void
  setLens(lens: Projection): void
  /** Steps inside a building, and back out to the yard. */
  enterSite(id: string): boolean
  exitSite(): void
  /** Shows one storey of a building, or the whole of it (`null`). Returns false where there is no such storey. */
  showFloor(site: string, floor: string | null): boolean
  /** Leaves kinds of things out of the scene, these and no others (`[]`: none). False where it cannot leave one of them out. */
  hide(kinds: string[]): boolean
  setTour(on: boolean): void
  /**
   * Shows the past the view has watched: from `minutesAgo` clock minutes before now, or a little way back. False if
   * nothing is recorded yet. Commands are refused until `stopReplay()` brings the present back.
   */
  startReplay(minutesAgo?: number): boolean
  stopReplay(): void
  /** What can be changed in a what-if, for a site or for them all (null); empty where the domain has no projection. */
  levers(site?: string | null): LeverInfo[]
  /** Runs the world forward from now, as it stands and as changed. An estimate: `basis` says what it rests on. */
  project(request: { site?: string | null; minutes: number; levers?: Record<string, number> }): Promise<Outcome>
  /**
   * Where it has been busy, of everything that moves or of one kind, at a site or at all of them: counted from what the view
   * has watched, or from the recording on screen. Null while nothing is recorded.
   */
  busiest(request?: { what?: 'passes' | 'minutes'; kind?: string | null; site?: string | null }): Promise<Busiest | null>
  /** An operator action, exactly as the detail cards send it. */
  command(command: object): Promise<CommandAnswer>
  /** The API as tool definitions for a language model, and the way to run one (see `tools.ts`). */
  tools(): ToolSpec[]
  callTool(name: string, input?: unknown): Promise<ToolResult>
  /** Subscribes to an event; returns the function that unsubscribes. */
  on<K extends keyof BridgeEvents>(event: K, handler: (data: BridgeEvents[K]) => void): () => void
}
