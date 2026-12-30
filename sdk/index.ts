import type { BridgeEvents, Busiest, HostApi, LeverInfo, Outcome, StateSummary } from '../src/embed/api'
import type { Command, CommandResult } from '../src/domains/warehouse/protocol/contract'
import type { ToolResult, ToolSpec } from '../src/embed/toolSpec'

/**
 * Lindworm embedding SDK.
 *
 * The view runs in an iframe, which keeps its WebGL context, styles and
 * globals out of the host page. This file is what the host page loads
 * instead of writing postMessage by hand: one small module with no
 * dependencies.
 *
 *   import { embed } from 'https://your-lindworm-host/sdk/lindworm-embed.js'
 *
 *   const yard = embed(document.querySelector('#yard'), { src: 'https://your-lindworm-host/', ui: 'compact', site: 'WH-03' })
 *   await yard.ready
 *   const state = await yard.getState()
 *   yard.on('selection', (ref) => console.log('user selected', ref))
 *   await yard.select({ kind: 'truck', id: state.trucks[0].id })
 *
 * Or, with no script of your own:
 *
 *   <lindworm-view src="https://your-lindworm-host/" ui="compact" site="WH-03"></lindworm-view>
 */
export const PROTOCOL = 1

export type { BridgeEvents, Busiest, Command, CommandResult, LeverInfo, Outcome, StateSummary, ToolResult, ToolSpec }
/** Tool definitions in the shape a model API takes: `toAnthropicTools(await yard.tools())`. */
export { toAnthropicTools, toOpenAITools } from '../src/embed/toolSpec'
export type EntityRef = NonNullable<BridgeEvents['selection']>
export type SiteId = StateSummary['view']['site']

/** What a view can be asked to open on. Each becomes a URL parameter the view understands. */
export interface EmbedOptions {
  /** Where the view is served from, for example `https://yard.example.com/`. */
  src: string
  /** How much interface to draw: everything, a compact panel, or the scene alone. */
  ui?: 'full' | 'compact' | 'none'
  /** Follow a backend (`live`) or run the built-in demo. Defaults to what the deployment is set up for. */
  source?: 'demo' | 'live'
  site?: SiteId
  /** Open on the network overview. */
  network?: boolean
  /** Open inside a building. */
  inside?: SiteId
  /** Show one storey of the site, by its id, or its whole building (`all`). */
  floor?: string
  /** Kinds of things left out of the scene, by the names of a model's types. */
  hide?: string[]
  select?: EntityRef
  /** `en`, `zh`, or a language the deployment has added. */
  lang?: string
  theme?: 'light' | 'dark'
  lens?: 'perspective' | 'isometric'
  /** Features to switch off, for example `['kpi', 'actions']`. A host can only take features away. */
  disable?: string[]
  /** Milliseconds to wait for the view to answer before `ready` rejects. Default 20 000. */
  timeout?: number
  title?: string
}

/** Builds the URL a view opens on. */
export function viewUrl(options: EmbedOptions, base: string = typeof location === 'undefined' ? 'http://localhost/' : location.href): string {
  const url = new URL(options.src, base)
  const set = (key: string, value: string | undefined) => {
    if (value) url.searchParams.set(key, value)
  }
  set('ui', options.ui)
  set('source', options.source)
  if (options.network) url.searchParams.set('view', 'network')
  else if (options.inside) url.searchParams.set('inside', options.inside)
  else if (options.select) url.searchParams.set('select', `${options.select.kind}:${options.select.id}`)
  else set('site', options.site)
  if (options.floor && !options.network) url.searchParams.set('floor', options.floor)
  set('hide', options.hide?.join(','))
  set('lang', options.lang)
  set('theme', options.theme)
  if (options.lens === 'isometric') url.searchParams.set('lens', 'iso')
  if (options.disable?.length) url.searchParams.set('features', options.disable.map((f) => `-${f}`).join(','))
  return url.toString()
}

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }
/** How long one handshake attempt waits for an answer before asking again. */
const ATTEMPT_MS = 700
type Handler<K extends keyof BridgeEvents> = (data: BridgeEvents[K]) => void

/**
 * Talks to one embedded view. Every method of the view's host API is here as
 * a promise; events arrive through `on`.
 */
export class LindwormClient {
  /** Resolves once the view has answered for the first time. */
  readonly ready: Promise<void>
  readonly frame: HTMLIFrameElement
  /** The only origin this client sends to or listens to. */
  readonly origin: string

  private seq = 0
  private pending = new Map<number, Pending>()
  private handlers = new Map<string, Set<(data: never) => void>>()
  private alive = true
  private timeout: number

  constructor(frame: HTMLIFrameElement, options: { origin?: string; timeout?: number } = {}) {
    this.frame = frame
    this.origin = options.origin ?? new URL(frame.src, location.href).origin
    this.timeout = options.timeout ?? 20_000
    window.addEventListener('message', this.onMessage)
    this.ready = this.handshake()
    // A caller that never awaits `ready` should not get an unhandled rejection for it.
    this.ready.catch(() => {})
  }

  private onMessage = (e: MessageEvent) => {
    // Only the frame this client was made for, only from where it was loaded.
    if (e.source !== this.frame.contentWindow || e.origin !== this.origin) return
    const m = e.data as { lindworm?: number; id?: number; ok?: boolean; result?: unknown; error?: string; event?: string; data?: unknown } | null
    if (!m || m.lindworm !== PROTOCOL) return
    if (typeof m.id === 'number') {
      const waiting = this.pending.get(m.id)
      if (!waiting) return
      this.pending.delete(m.id)
      clearTimeout(waiting.timer)
      if (m.ok) waiting.resolve(m.result)
      else waiting.reject(new Error(m.error ?? 'the view refused the call'))
    } else if (typeof m.event === 'string') {
      for (const handler of this.handlers.get(m.event) ?? []) (handler as (data: unknown) => void)(m.data)
    }
  }

  /**
   * The view posts `ready` once, and a host that subscribes late would miss
   * it; so rather than wait to be told, ask until something answers.
   */
  private async handshake(): Promise<void> {
    const deadline = Date.now() + this.timeout
    for (;;) {
      if (!this.alive) throw new Error('the client was destroyed before the view answered')
      const asked = Date.now()
      try {
        // The last attempt waits only for what is left, so the whole wait keeps to `timeout`.
        await this.request('getState', [], Math.max(1, Math.min(ATTEMPT_MS, deadline - asked)))
        return
      } catch {
        if (Date.now() >= deadline) throw new Error(`the view at ${this.origin} did not answer within ${this.timeout} ms; is this page's origin one it trusts?`)
        // A call that fails at once (no window yet, or one that cannot be posted to) must not be
        // retried at once: that would never let the page's own work run. Wait out the attempt.
        const rest = Math.min(ATTEMPT_MS - (Date.now() - asked), deadline - Date.now())
        if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest))
      }
    }
  }

  private request(method: string, params: unknown[], timeout = 8000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const target = this.frame.contentWindow
      if (!this.alive || !target) return reject(new Error('the view is gone'))
      const id = ++this.seq
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`${method} timed out`))
      }, timeout)
      this.pending.set(id, { resolve, reject, timer })
      try {
        target.postMessage({ lindworm: PROTOCOL, id, method, params }, this.origin)
      } catch (error) {
        // An origin that cannot be posted to, such as that of a `data:` or `file:` frame.
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  /** Calls any method of the host API by name, once the view is ready. */
  async call<T = unknown>(method: string, ...params: unknown[]): Promise<T> {
    await this.ready
    return this.request(method, params) as Promise<T>
  }

  /** Subscribes to an event from the view; returns the function that unsubscribes. */
  on<K extends keyof BridgeEvents>(event: K, handler: Handler<K>): () => void {
    const set = this.handlers.get(event) ?? new Set()
    this.handlers.set(event, set)
    set.add(handler as (data: never) => void)
    return () => set.delete(handler as (data: never) => void)
  }

  getState = () => this.call<StateSummary>('getState')
  select = (ref: EntityRef | null) => this.call<boolean>('select', ref)
  goToSite = (site: SiteId) => this.call<boolean>('goToSite', site)
  showNetwork = () => this.call<null>('showNetwork')
  enterSite = (site: SiteId) => this.call<boolean>('enterSite', site)
  exitSite = () => this.call<null>('exitSite')
  /** Shows one storey of a building, or the whole of it (null). */
  showFloor = (site: SiteId, floor: string | null) => this.call<boolean>('showFloor', site, floor)
  /** Leaves these types of a model out of the scene, and shows every other. */
  hide = (kinds: string[]) => this.call<boolean>('hide', kinds)
  setLanguage = (lang: string) => this.call<null>('setLanguage', lang)
  setTheme = (theme: 'light' | 'dark') => this.call<null>('setTheme', theme)
  setLens = (lens: 'perspective' | 'isometric') => this.call<null>('setLens', lens)
  setTour = (on: boolean) => this.call<null>('setTour', on)
  /** Shows the past the view has recorded, from some clock minutes before now; false if nothing is recorded yet. */
  startReplay = (minutesAgo?: number) => this.call<boolean>('startReplay', ...(minutesAgo === undefined ? [] : [minutesAgo]))
  stopReplay = () => this.call<null>('stopReplay')
  /** What can be changed in a what-if, and what follows from it: an estimate (`basis` says what it rests on). */
  levers = (site: string | null = null) => this.call<LeverInfo[]>('levers', site)
  busiest = (request: Parameters<HostApi['busiest']>[0] = {}) => this.call<Busiest | null>('busiest', request)
  project = (request: Parameters<HostApi['project']>[0]) => this.call<Outcome>('project', request)
  /** An operator command. Resolves with whether it was accepted; the change itself follows in `getState`. */
  command = (command: Command) => this.call<CommandResult>('command', command)
  /** The view's capabilities as tool definitions for a language model. */
  tools = () => this.call<ToolSpec[]>('tools')
  /** Runs one of those tools; the answer can go straight back to the model. */
  callTool = (name: string, input?: unknown) => this.call<ToolResult>('callTool', name, input)

  /** Stops listening and fails anything still waiting. The frame itself is left alone. */
  destroy() {
    this.alive = false
    window.removeEventListener('message', this.onMessage)
    for (const waiting of this.pending.values()) {
      clearTimeout(waiting.timer)
      waiting.reject(new Error('the client was destroyed'))
    }
    this.pending.clear()
    this.handlers.clear()
  }
}

/**
 * Keeps the client honest: if the host API gains a method that a framing page
 * may call and the client does not offer it, this line stops compiling.
 */
type Remote = Exclude<keyof HostApi, 'version' | 'on'>
type Missing = Exclude<Remote, keyof LindwormClient>
export const COVERS_HOST_API: [Missing] extends [never] ? true : { missing: Missing } = true

/** Creates the iframe inside `container` and returns the client that drives it. */
export function embed(container: HTMLElement, options: EmbedOptions): LindwormClient {
  const frame = document.createElement('iframe')
  frame.src = viewUrl(options)
  frame.title = options.title ?? 'Lindworm'
  frame.allow = 'fullscreen'
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0'
  container.append(frame)
  return new LindwormClient(frame, { timeout: options.timeout })
}

/**
 * `<lindworm-view src="…" ui="compact" site="WH-03" theme="dark">`: the same thing
 * as a custom element. Its `client` property is the LindwormClient; events
 * from the view are re-dispatched on the element as `lindworm:selection`,
 * `lindworm:site`, `lindworm:alerts` and `lindworm:ready`.
 */
export function defineElement(tag = 'lindworm-view') {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return
  customElements.define(
    tag,
    class extends HTMLElement {
      client: LindwormClient | null = null

      connectedCallback() {
        if (this.client) return
        const src = this.getAttribute('src')
        if (!src) return
        if (!this.style.display) this.style.display = 'block'
        const attr = (name: string) => this.getAttribute(name) ?? undefined
        const select = attr('select')
        const at = select?.indexOf(':') ?? -1
        const client = embed(this, {
          src,
          ui: attr('ui') as EmbedOptions['ui'],
          source: attr('source') as EmbedOptions['source'],
          site: attr('site') as SiteId | undefined,
          inside: attr('inside') as SiteId | undefined,
          floor: attr('floor'),
          hide: attr('hide')?.split(',').map((s) => s.trim()).filter(Boolean),
          network: this.hasAttribute('network'),
          select: select && at > 0 ? ({ kind: select.slice(0, at), id: select.slice(at + 1) } as EntityRef) : undefined,
          lang: attr('lang') as EmbedOptions['lang'],
          theme: attr('theme') as EmbedOptions['theme'],
          lens: attr('lens') as EmbedOptions['lens'],
          disable: attr('disable')?.split(',').map((s) => s.trim()).filter(Boolean),
          title: attr('title'),
        })
        this.client = client
        for (const event of ['selection', 'site', 'alerts'] as const) client.on(event, (detail) => this.dispatchEvent(new CustomEvent(`lindworm:${event}`, { detail })))
        client.ready.then(
          () => this.dispatchEvent(new CustomEvent('lindworm:ready')),
          (error) => this.dispatchEvent(new CustomEvent('lindworm:error', { detail: error })),
        )
      }

      disconnectedCallback() {
        this.client?.destroy()
        this.client = null
        this.replaceChildren()
      }
    },
  )
}

defineElement()
