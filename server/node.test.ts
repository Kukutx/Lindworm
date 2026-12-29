import { createServer, request, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApi } from './api.ts'
import { listener, type Handler } from './node.ts'

const open: (() => void)[] = []
afterEach(() => {
  vi.useRealTimers()
  for (const close of open.splice(0).reverse()) close()
})
async function serve(handler: Handler) {
  const server: Server = createServer(listener(handler))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  open.push(() => (server.closeAllConnections(), server.close()))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
/** A backend with something to say each time it is asked. */
function talking(say: () => unknown[]) {
  const api = createApi(() => ({ step() {}, snapshot: () => ({ seq: 0 }), poll: say, command: () => ({ ok: true as const }) }))
  open.push(() => api.close())
  return api
}
const raw = (url: string, headers: Record<string, string> = {}) => new Promise<IncomingMessage>((resolve, reject) => request(url, { headers }, resolve).on('error', reject).end())

describe('behind node:http', () => {
  it('a request keeps its method, path, query, headers and body, and says where it came from', async () => {
    const seen: unknown[] = []
    const base = await serve(async (req, from) => {
      seen.push(req.method, req.url, req.headers.get('x-a'), await req.text(), from.address)
      return new Response(null, { status: 204 })
    })
    expect((await fetch(`${base}/a/b?c=d%20e`, { method: 'POST', headers: { 'X-A': '1' }, body: '€uro' })).status).toBe(204)
    expect(seen).toEqual(['POST', 'http://localhost/a/b?c=d%20e', '1', '€uro', '127.0.0.1'])
  })

  it('text is compressed for whoever takes it, where that is worth it', async () => {
    const long = 'level 12.5;'.repeat(500)
    const huge = Array.from({ length: 40 }, () => long.repeat(20))
    const base = await serve(async (req) => {
      const { pathname } = new URL(req.url)
      const json = { headers: { 'Content-Type': 'application/json' } }
      if (pathname === '/huge') return new Response(new ReadableStream({ start: (c) => (huge.forEach((part) => c.enqueue(new TextEncoder().encode(part))), c.close()) }), json)
      if (pathname === '/image') return new Response(long, { headers: { 'Content-Type': 'image/png' } })
      return new Response(pathname === '/short' ? '{}' : long, json)
    })
    for (const [path, text, encoding] of [['/long', long, 'gzip'], ['/huge', huge.join(''), 'gzip'], ['/short', '{}', null], ['/image', long, null]] as const) {
      const res = await fetch(base + path)
      expect(res.headers.get('content-encoding'), path).toBe(encoding)
      expect((await res.text()) === text, path).toBe(true)
    }
    for (const accept of ['identity', 'gzip;q=0', 'br, gzip; q=0.0']) {
      const plain = await raw(`${base}/long`, { 'Accept-Encoding': accept })
      expect([plain.headers['content-encoding'], plain.headers.vary, plain.headers['content-length']], accept).toEqual([undefined, 'Accept-Encoding', String(long.length)])
      plain.resume()
    }
  })

  it('an event stream is compressed too, and each event can be read as it comes', async () => {
    const queue: unknown[][] = [[{ n: 1, text: 'warm' }], [{ n: 2, text: 'warmer' }], [{ n: 3, text: 'warm' }]]
    const api = talking(() => queue.shift() ?? [])
    const base = await serve((req, from) => api.fetch(req, new URL(req.url).pathname, from))
    const read = async (headers: Record<string, string>) => {
      const res = await fetch(`${base}/stream`, { headers })
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
      return { encoding: res.headers.get('content-encoding'), reader }
    }
    const [zipped, plain] = await Promise.all([read({}), read({ 'Accept-Encoding': 'identity' })])
    expect([zipped.encoding, plain.encoding]).toEqual(['gzip', null])
    for (const { reader } of [zipped, plain]) {
      let text = ''
      while (!text.includes('"n":3')) text += (await reader.read()).value
      expect(text).toBe('retry: 2000\n: connected\n\ndata: {"n":1,"text":"warm"}\n\ndata: {"n":2,"text":"warmer"}\n\ndata: {"n":3,"text":"warm"}\n\n')
      await reader.cancel()
    }
    // One who has left is no longer counted.
    await vi.waitFor(async () => expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ clients: 0 }))
  })

  it('a refused body is not read to its end', async () => {
    const base = await serve(async () => new Response('no', { status: 415, headers: { Connection: 'close' } }))
    const answer = await new Promise<unknown>((resolve) => {
      const req = request(`${base}/`, { method: 'POST' }, (res) => resolve(res.statusCode))
      req.on('error', (error: NodeJS.ErrnoException) => resolve(error.code))
      // Never ended: without the close, neither side would be done.
      req.write(Buffer.alloc(1024 * 1024))
      req.on('close', () => resolve('closed'))
    })
    expect([415, 'ECONNRESET', 'EPIPE', 'closed']).toContain(answer)
  })
})

describe('a stream', () => {
  it('is ended for a reader who falls far behind, and goes on for the others', async () => {
    vi.useFakeTimers()
    const big = 'x'.repeat(3 * 1024 * 1024)
    const api = talking(() => [{ big }])
    const get = async () => (await api.fetch(new Request('http://localhost/stream'), '/stream'))!.body!.getReader()
    const [slow, quick] = [await get(), await get()]
    let read = 0
    const reading = (async () => {
      while (!(await quick.read()).done) read++
    })()
    await vi.advanceTimersByTimeAsync(2500)
    expect((await (await api.fetch(new Request('http://localhost/health'), '/health'))!.json()).clients).toBe(1)
    expect(read).toBe(11)
    // What was waiting for it is still there, and then nothing more.
    let left = 0
    while (!(await slow.read()).done) left++
    expect(left).toBeLessThan(6)
    api.close()
    await reading
  })
})
