import type { Plugin } from 'vite'
import { createApi, type Backend } from './api.ts'

/**
 * Reference backend for development: serves the contract in
 * `src/protocol/contract.ts` from the Vite dev server, so the view can be run
 * against a real network API before a real backend exists (see `api.ts` for
 * the routes).
 *
 * The operations behind it are the demo simulation (`src/backend/mockBackend.ts`),
 * started on the first request and shared by every connected browser — open
 * two tabs with `?source=live` and they show the same yard. The same API runs
 * without Vite as `npm run api` (`standalone.ts`).
 */
export function mockApi(): Plugin {
  return {
    name: 'waretrack:mock-api',
    apply: 'serve',
    configureServer(server) {
      const api = createApi(async () => {
        const mod = await server.ssrLoadModule('/src/domains/warehouse/backend/mockBackend.ts')
        return (mod as { createMockBackend(): Backend }).createMockBackend()
      })
      server.httpServer?.on('close', () => api.close())
      server.middlewares.use('/api/v1', (req, res, next) => {
        api.handle(req, res, (req.url ?? '').split('?')[0]).then((handled) => {
          if (!handled) next()
        })
      })
    },
  }
}
