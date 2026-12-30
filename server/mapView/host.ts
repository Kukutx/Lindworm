/**
 * The view's side of the MCP Apps extension (2026-01-26): JSON-RPC by `postMessage` with the client that shows it. Only
 * what this view needs of it.
 */
export interface HostContext {
  theme?: 'light' | 'dark'
  styles?: { variables?: Record<string, string | undefined>; css?: { fonts?: string } }
  displayMode?: string
  availableDisplayModes?: string[]
  containerDimensions?: { height?: number; maxHeight?: number }
  locale?: string
}
export interface ToolAnswer {
  content?: { type: string; text?: string }[]
  structuredContent?: unknown
  isError?: boolean
}
interface Started {
  hostCapabilities?: { serverTools?: object; updateModelContext?: object }
  hostContext?: HostContext
}

/** How long an answer may take, in ms: a person may have to allow a call first. */
const PATIENCE = 60_000

export class Host {
  can: NonNullable<Started['hostCapabilities']> = {}
  context: HostContext = {}
  private next = 1
  private readonly waiting = new Map<number, { resolve(result: never): void; reject(error: Error): void }>()

  constructor(heard: { input(args: Record<string, unknown>): void; answer(answer: ToolAnswer): void; cancelled(): void; context(): void; closing(): void }) {
    window.addEventListener('message', ({ source, data }) => {
      if (source !== window.parent || data?.jsonrpc !== '2.0') return
      if (data.method === undefined) {
        const waiting = this.waiting.get(data.id)
        this.waiting.delete(data.id)
        if (data.error) waiting?.reject(new Error(String(data.error.message)))
        else waiting?.resolve(data.result as never)
        return
      }
      switch (data.method) {
        case 'ui/notifications/tool-input':
          return heard.input(data.params?.arguments ?? {})
        case 'ui/notifications/tool-result':
          return heard.answer(data.params ?? {})
        case 'ui/notifications/tool-cancelled':
          return heard.cancelled()
        case 'ui/notifications/host-context-changed':
          Object.assign(this.context, data.params)
          return heard.context()
        case 'ui/resource-teardown':
          heard.closing()
      }
      if (data.id === undefined) return
      const known = data.method === 'ui/resource-teardown' || data.method === 'ping'
      this.post({ id: data.id, ...(known ? { result: {} } : { error: { code: -32601, message: `Method not found: ${data.method}` } }) })
    })
  }

  private post(message: object) {
    // The client's address is not known here; what is sent is what it gave.
    window.parent.postMessage({ jsonrpc: '2.0', ...message }, '*')
  }
  tell(method: string, params: object = {}) {
    this.post({ method, params })
  }
  ask<T>(method: string, params: object): Promise<T> {
    const id = this.next++
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (result: never) => void, reject })
      setTimeout(() => this.waiting.delete(id) && reject(new Error('no answer')), PATIENCE)
      this.post({ id, method, params })
    })
  }

  async start(version: string) {
    const started = await this.ask<Started>('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'lindworm-map', version }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } })
    this.can = started.hostCapabilities ?? {}
    this.context = started.hostContext ?? {}
    this.tell('ui/notifications/initialized')
  }
}
