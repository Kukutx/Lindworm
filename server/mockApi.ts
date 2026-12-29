import type { Plugin } from 'vite'
import { MODELS } from '../src/domains/model/builtIn.ts'
import { createApi, type Api, type Backend } from './api.ts'
import { respond } from './node.ts'

/**
 * Reference backends for development, served by the Vite dev server, so the view can be run against a real network API
 * before a real backend exists (see `api.ts` for the routes): the warehouse's at `/api/v1`, and one for each model of
 * the build at `/api/v2/{model}`.
 *
 * What happens behind them is the demo's own simulation, started on the first request and shared by every connected
 * browser: open two tabs with `?source=live` and they show the same yard. The same APIs run without Vite as
 * `npm run api` (`standalone.ts`).
 */
export function mockApi(): Plugin {
  return {
    name: 'lindworm:mock-api',
    apply: 'serve',
    configureServer(server) {
      const api = createApi(async () => {
        const mod = await server.ssrLoadModule('/src/domains/warehouse/backend/mockBackend.ts')
        return (mod as { createMockBackend(): Backend }).createMockBackend()
      })
      const twins = new Map<string, Api>()
      /** The API of a model of the build, made when first asked for; none for a name that is not one. */
      const twinOf = (name: string) => {
        if (!Object.hasOwn(MODELS, name)) return undefined
        if (!twins.has(name))
          twins.set(
            name,
            createApi(async () => {
              const [{ readTwin }, { createGateway }] = await Promise.all([server.ssrLoadModule('/server/twins.ts'), server.ssrLoadModule('/server/twin.ts')])
              return createGateway(await readTwin(name))
            }),
          )
        return twins.get(name)
      }
      server.httpServer?.on('close', () => {
        api.close()
        for (const twin of twins.values()) twin.close()
      })
      server.middlewares.use('/api/v2', (req, res, next) => {
        const [, name, ...rest] = (req.url ?? '').split('?')[0].split('/')
        const twin = twinOf(name)
        if (!twin) return next()
        void respond(req, res, (request, from) => twin.fetch(request, `/${rest.join('/')}`, from)).then((handled) => {
          if (!handled) next()
        })
      })
      server.middlewares.use('/api/v1', (req, res, next) => {
        void respond(req, res, (request, from) => api.fetch(request, (req.url ?? '').split('?')[0], from)).then((handled) => {
          if (!handled) next()
        })
      })
    },
  }
}
