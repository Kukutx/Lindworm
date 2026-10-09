import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

/**
 * Reference backend for development: serves the contract in
 * `src/protocol/contract.ts` from the Vite dev server, so the view can be run
 * against a real network API before a real backend exists.
 *
 *   GET  /api/v1/snapshot   full state
 *   GET  /api/v1/stream     server-sent events, one contract Message per event
 *   POST /api/v1/commands   an operator Command (JSON body) → 204
 *
 * The operations behind it are the demo simulation (`src/backend/mockBackend.ts`),
 * started on the first request and shared by every connected browser — open
 * two tabs with `?source=live` and they show the same yard.
 */
interface Backend {
  step(dt: number): void
  snapshot(): unknown
  poll(): unknown[]
  command(c: unknown): void
}

const STEP_MS = 100
const PUBLISH_MS = 250

export function mockApi(): Plugin {
  return {
    name: 'waretrack:mock-api',
    apply: 'serve',
    configureServer(server) {
      const clients = new Set<ServerResponse>()
      let backend: Promise<Backend> | null = null

      const boot = () =>
        (backend ??= server.ssrLoadModule('/src/backend/mockBackend.ts').then((mod) => {
          const b = (mod as { createMockBackend(): Backend }).createMockBackend()
          setInterval(() => b.step(STEP_MS / 1000), STEP_MS).unref()
          setInterval(() => {
            const messages = b.poll()
            if (!messages.length) return
            const frame = messages.map((m) => `data: ${JSON.stringify(m)}\n\n`).join('')
            for (const res of clients) res.write(frame)
          }, PUBLISH_MS).unref()
          return b
        }))

      const body = (req: IncomingMessage) =>
        new Promise<string>((resolve, reject) => {
          let text = ''
          req.on('data', (chunk) => (text += chunk))
          req.on('end', () => resolve(text))
          req.on('error', reject)
        })

      server.middlewares.use('/api/v1', async (req, res, next) => {
        try {
          const path = (req.url ?? '').split('?')[0]
          const b = await boot()
          if (req.method === 'GET' && path === '/snapshot') {
            res.setHeader('Content-Type', 'application/json')
            res.setHeader('Cache-Control', 'no-store')
            res.end(JSON.stringify(b.snapshot()))
          } else if (req.method === 'GET' && path === '/stream') {
            res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
            res.write(': connected\n\n')
            clients.add(res)
            req.on('close', () => clients.delete(res))
          } else if (req.method === 'POST' && path === '/commands') {
            b.command(JSON.parse(await body(req)))
            res.statusCode = 204
            res.end()
          } else next()
        } catch (error) {
          res.statusCode = 500
          res.end(String(error))
        }
      })
    },
  }
}
