import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite'

const file = (name: string) => fileURLToPath(new URL(name, import.meta.url))

/** The map's view as the one document a client shows: it may load nothing, so its script and styles are in it. */
export async function buildPage(): Promise<string> {
  const { version } = JSON.parse(readFileSync(file('../../package.json'), 'utf8')) as { version: string }
  const built = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    define: { VERSION: JSON.stringify(version) },
    build: { write: false, target: 'es2023', lib: { entry: file('view.ts'), formats: ['iife'], name: 'view' } },
  })
  const [{ output }] = [built].flat() as { output: { type: string; code?: string }[] }[]
  // The end of a script is found before its strings are read.
  const code = output.find((o) => o.type === 'chunk')!.code!.replace(/<\/(?=script)/gi, '<\\/')
  const css = readFileSync(file('view.css'), 'utf8').replace(/\s*\n\s*/g, ' ')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lindworm</title><style>${css}</style></head><body><main id="app"></main><script>${code}</script></body></html>`
}

/** `import page from 'virtual:map-page'`: the document as text, in the bundle of the MCP server. */
export const mapPage = (): Plugin => ({
  name: 'lindworm-map-page',
  resolveId: (id) => (id === 'virtual:map-page' ? '\0map-page' : undefined),
  load: async (id) => (id === '\0map-page' ? `export default ${JSON.stringify(await buildPage())}` : undefined),
})
