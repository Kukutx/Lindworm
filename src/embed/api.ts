import type { Command, CommandResult } from '../protocol/contract'
import type { ToolResult, ToolSpec } from '../protocol/tools'
import type { EntityRef, SiteId } from '../types'

/**
 * The host API, as types only.
 *
 * This file is the public face of the view: what a host page, the embedding
 * SDK and an assistant's tool loop are written against. It imports nothing
 * that runs, so the SDK's type declarations can be generated from it without
 * dragging the application in.
 */
export type Lang = 'en' | 'zh' | (string & {})
export type Theme = 'light' | 'dark'
export type Projection = 'perspective' | 'isometric'

export interface StateSummary {
  version: number
  /** Local time at the sites, HH:MM, and the same in minutes since midnight. */
  clock: string
  clockMinutes: number
  source: 'demo' | 'live'
  link: string
  language: Lang
  theme: Theme
  view: { site: SiteId; network: boolean; inside: SiteId | null; selection: EntityRef | null; graphics: 'ok' | 'lost' | 'failed' }
  /**
   * `trucksOnSite` are reversing into or at a bay; `trucksInbound` are on the road or at the gate. No truck is in both.
   * `docksInUse` counts the bays with a truck docked or reversing in, as the interface's "Truck bays … in use" does;
   * `docksBusy` also counts the bays booked for a truck still inbound, and is kept for hosts that read it.
   */
  sites: { id: SiteId; name: string; kind: string; fillPercent: number; stock: number; capacity: number; docksBusy: number; docksInUse: number; docksTotal: number; trucksOnSite: number; trucksInbound: number; alerts: number }[]
  docks: { id: string; site: SiteId; label: string; closed: boolean; truck: string | null }[]
  /** `status` is enroute | gate | docking | working | departing. */
  trucks: { id: string; site: SiteId; dock: string; carrier: string; flow: 'inbound' | 'outbound'; status: string; held: boolean; palletsDone: number; palletsTotal: number; minutesLeft: number }[]
  forklifts: { id: string; site: SiteId; status: string; battery: number; truck: string | null; resting: boolean }[]
  alerts: { id: string; code: string; severity: string; text: string; ref: EntityRef | null; since: string }[]
  /**
   * How start-up went. `config` is `unreadable` when the deployment's config
   * file is there but could not be used, so the view runs on its defaults;
   * `finished` is false when start-up stopped part way; `skipped` lists the
   * extension modules from the config that could not be loaded.
   */
  startup: { finished: boolean; config: 'none' | 'loaded' | 'unreadable'; skipped: string[] }
}

export interface BridgeEvents {
  ready: { version: number }
  selection: EntityRef | null
  site: { site: SiteId; network: boolean; inside: SiteId | null }
  alerts: StateSummary['alerts']
}

export interface HostApi {
  version: number
  getState(): StateSummary
  /** Selects and flies to an entity; `null` clears the selection. Returns false if it does not exist. */
  select(ref: EntityRef | null): boolean
  goToSite(id: SiteId): boolean
  showNetwork(): void
  setLanguage(lang: Lang): void
  setTheme(theme: Theme): void
  setLens(lens: Projection): void
  /** Steps inside a building, and back out to the yard. */
  enterSite(id: SiteId): boolean
  exitSite(): void
  setTour(on: boolean): void
  /** An operator action, exactly as the detail cards send it. */
  command(command: Command): Promise<CommandResult>
  /** The API as tool definitions for a language model, and the way to run one (see `tools.ts`). */
  tools(): ToolSpec[]
  callTool(name: string, input?: unknown): Promise<ToolResult>
  /** Subscribes to an event; returns the function that unsubscribes. */
  on<K extends keyof BridgeEvents>(event: K, handler: (data: BridgeEvents[K]) => void): () => void
}
