import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A page and a frame, just enough of each: the frame answers what it is sent
 * the way the view's bridge does, after a tick, to its page's message handler.
 */
function page(options: { viewOrigin?: string; deaf?: boolean; answer?: (method: string, params: unknown[]) => unknown } = {}) {
  const viewOrigin = options.viewOrigin ?? 'https://yard.example.com'
  const listeners = new Set<(e: unknown) => void>()
  const sent: { message: { id: number; method: string; params: unknown[] }; target: string }[] = []
  const contentWindow = {
    postMessage(message: { id: number; method: string; params: unknown[] }, target: string) {
      sent.push({ message, target })
      if (options.deaf) return
      queueMicrotask(() => {
        let body: object
        try {
          body = { ok: true, result: options.answer?.(message.method, message.params) ?? null }
        } catch (error) {
          body = { ok: false, error: String((error as Error).message) }
        }
        for (const l of listeners) l({ source: contentWindow, origin: viewOrigin, data: { waretrack: 1, id: message.id, ...body } })
      })
    },
  }
  const frame = { src: `${viewOrigin}/?ui=compact`, contentWindow } as unknown as HTMLIFrameElement
  const emit = (data: object, from: { source?: unknown; origin?: string } = {}) => {
    for (const l of listeners) l({ source: from.source ?? contentWindow, origin: from.origin ?? viewOrigin, data })
  }
  vi.stubGlobal('window', { addEventListener: (_: string, l: (e: unknown) => void) => listeners.add(l), removeEventListener: (_: string, l: (e: unknown) => void) => listeners.delete(l) })
  vi.stubGlobal('location', { href: 'https://erp.example.com/orders', origin: 'https://erp.example.com' })
  return { frame, sent, emit, listeners }
}

describe('embedding SDK', () => {
  beforeEach(() => vi.stubGlobal('customElements', undefined))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('builds the URL a view opens on', async () => {
    const { viewUrl } = await import('./index')
    const base = 'https://erp.example.com/app/'
    expect(viewUrl({ src: 'https://yard.example.com/' }, base)).toBe('https://yard.example.com/')
    expect(viewUrl({ src: '/yard/', ui: 'compact', source: 'live', site: 'WH-03', lang: 'zh', theme: 'dark', lens: 'isometric', disable: ['kpi', 'actions'] }, base)).toBe(
      'https://erp.example.com/yard/?ui=compact&source=live&site=WH-03&lang=zh&theme=dark&lens=iso&features=-kpi%2C-actions',
    )
    // One place to open on: the network, a building, a selection or a site, in that order.
    expect(viewUrl({ src: 'https://y.test/', site: 'WH-02', select: { kind: 'dock', id: 'WH-02:Bay 1' } }, base)).toBe('https://y.test/?select=dock%3AWH-02%3ABay+1')
    expect(viewUrl({ src: 'https://y.test/', site: 'WH-02', inside: 'WH-05', network: true }, base)).toBe('https://y.test/?view=network')
  })

  it('waits for the view, then calls it by name and resolves with its answer', async () => {
    const { frame, sent } = page({ answer: (method, params) => (method === 'select' ? (params[0] as { id: string }).id === 'TRK-1' : { clock: '09:40' }) })
    const { WareTrackClient } = await import('./index')
    const client = new WareTrackClient(frame)
    expect(client.origin).toBe('https://yard.example.com')
    await client.ready

    expect(await client.getState()).toEqual({ clock: '09:40' })
    expect(await client.select({ kind: 'truck', id: 'TRK-1' })).toBe(true)
    expect(await client.callTool('find', { query: 'bay' })).toEqual({ clock: '09:40' })
    const last = sent[sent.length - 1]
    expect(last.message).toMatchObject({ waretrack: 1, method: 'callTool', params: ['find', { query: 'bay' }] })
    // Every message is addressed to the view's origin, never to "*".
    expect(sent.every((s) => s.target === 'https://yard.example.com')).toBe(true)
    client.destroy()
  })

  it('rejects when the view refuses a call', async () => {
    const { frame } = page({
      answer: (method) => {
        if (method === 'explode') throw new Error('unknown method: explode')
        return null
      },
    })
    const { WareTrackClient } = await import('./index')
    const client = new WareTrackClient(frame)
    await expect(client.call('explode')).rejects.toThrow('unknown method: explode')
    client.destroy()
  })

  it('delivers events, and stops when unsubscribed', async () => {
    const { frame, emit } = page()
    const { WareTrackClient } = await import('./index')
    const client = new WareTrackClient(frame)
    await client.ready
    const seen: unknown[] = []
    const off = client.on('selection', (ref) => seen.push(ref))
    emit({ waretrack: 1, event: 'selection', data: { kind: 'truck', id: 'TRK-9' } })
    off()
    emit({ waretrack: 1, event: 'selection', data: null })
    expect(seen).toEqual([{ kind: 'truck', id: 'TRK-9' }])
    client.destroy()
  })

  it('ignores messages from any other window or origin', async () => {
    const { frame, emit } = page()
    const { WareTrackClient } = await import('./index')
    const client = new WareTrackClient(frame)
    await client.ready
    const seen: unknown[] = []
    client.on('selection', (ref) => seen.push(ref))
    emit({ waretrack: 1, event: 'selection', data: 'forged' }, { origin: 'https://evil.example' })
    emit({ waretrack: 1, event: 'selection', data: 'forged' }, { source: {} })
    emit({ waretrack: 2, event: 'selection', data: 'wrong protocol' })
    emit({ event: 'selection', data: 'not ours' })
    expect(seen).toEqual([])
    client.destroy()
  })

  it('gives up with a useful message when the view never answers', async () => {
    vi.useFakeTimers()
    const { frame } = page({ deaf: true })
    const { WareTrackClient } = await import('./index')
    const client = new WareTrackClient(frame, { timeout: 2000 })
    let settled = false
    const outcome = client.ready.then(
      () => 'ready',
      (error: Error) => error.message,
    )
    void outcome.then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(1990)
    expect(settled).toBe(false)
    // It gives up when the time is up, not an attempt later.
    await vi.advanceTimersByTimeAsync(20)
    expect(settled).toBe(true)
    expect(await outcome).toContain('did not answer within 2000 ms')
    client.destroy()
  })

  it('lets the page run while the frame cannot be reached, and leaves nothing waiting behind', async () => {
    for (const broken of ['no window', 'origin that cannot be posted to']) {
      const { frame } = page()
      if (broken === 'no window') Object.assign(frame, { contentWindow: null })
      else
        Object.assign(frame.contentWindow!, {
          postMessage: () => {
            throw new SyntaxError("Failed to execute 'postMessage' on 'Window': Invalid target origin 'null'")
          },
        })
      const { WareTrackClient } = await import('./index')
      const client = new WareTrackClient(frame, { timeout: 800 })
      // The handshake keeps failing at once; the page's own timers must still run on time.
      const started = Date.now()
      const late = await new Promise<number>((resolve) => setTimeout(() => resolve(Date.now() - started), 5))
      expect(late, broken).toBeLessThan(200)
      await expect(client.ready, broken).rejects.toThrow('did not answer within 800 ms')
      expect((client as unknown as { pending: Map<number, unknown> }).pending.size, broken).toBe(0)
      client.destroy()
    }
  })

  it('fails what is still waiting when destroyed, and stops listening', async () => {
    vi.useFakeTimers()
    const { frame, listeners } = page({ deaf: true })
    const { WareTrackClient } = await import('./index')
    const client = new WareTrackClient(frame)
    expect(listeners.size).toBe(1)
    client.destroy()
    expect(listeners.size).toBe(0)
    await vi.advanceTimersByTimeAsync(1000)
    await expect(client.ready).rejects.toThrow()
    await expect(client.getState()).rejects.toThrow()
  })
})
