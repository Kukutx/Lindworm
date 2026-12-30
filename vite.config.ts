import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './server/mockApi.ts'

/**
 * Dev only, and only with `?bg` in the URL: keeps the frame loop running while
 * the page is in a background tab, where browsers park requestAnimationFrame.
 * Lets the scene be checked from an automated or occluded preview.
 */
const backgroundFrames = (): Plugin => ({
  name: 'lindworm:background-frames',
  apply: 'serve',
  transformIndexHtml: () => [
    {
      tag: 'script',
      injectTo: 'head-prepend',
      children: `(() => {
  if (!new URLSearchParams(location.search).has('bg')) return
  const raf = window.requestAnimationFrame.bind(window)
  const caf = window.cancelAnimationFrame.bind(window)
  const queue = new Map()
  const channel = new MessageChannel()
  let handle = 1e9, pumping = false, last = 0
  channel.port1.onmessage = () => {
    if (!queue.size) return void (pumping = false)
    const now = performance.now()
    if (now - last < 16) return channel.port2.postMessage(0)
    last = now
    const batch = [...queue.values()]
    queue.clear()
    for (const cb of batch) cb(now)
    if (queue.size) channel.port2.postMessage(0)
    else pumping = false
  }
  window.requestAnimationFrame = (cb) => {
    if (document.visibilityState !== 'hidden' && document.hasFocus()) return raf(cb)
    queue.set(++handle, cb)
    if (!pumping) (pumping = true), channel.port2.postMessage(0)
    return handle
  }
  window.cancelAnimationFrame = (h) => (queue.delete(h) ? undefined : caf(h))
  // Background pages also hold back the first ResizeObserver callback, which
  // is what the 3D canvas waits on to mount. Deliver one straight away.
  const Native = window.ResizeObserver
  window.ResizeObserver = class extends Native {
    constructor(cb) {
      super(cb)
      this.cb = cb
    }
    observe(el, opts) {
      super.observe(el, opts)
      const once = new MessageChannel()
      once.port1.onmessage = () => this.cb([{ target: el, contentRect: el.getBoundingClientRect() }], this)
      once.port2.postMessage(0)
    }
  }
})()`,
    },
  ],
})

/**
 * Dev only: Vite serves a JSON module as a script, which a browser refuses where the import says that it is JSON. Node
 * needs that said (this file reads the built-in models through `mockApi`), so it is taken out on the way to the browser.
 */
const plainJson = (): Plugin => ({
  name: 'lindworm:plain-json',
  apply: 'serve',
  enforce: 'pre',
  transform: (code, id) => (id.endsWith('/builtIn.ts') ? { code: code.replaceAll(", { with: { type: 'json' } }", ''), map: null } : undefined),
})

/**
 * Builds only: the canvas of react-three-fiber makes all of three.js known as elements, which keeps all of it in the bundle, a
 * fifth of it for nothing. The scenes name what they use themselves (src/scene/catalogue.ts). Should a new version of the
 * library do this in other words, the build stops here and not at a visitor's.
 */
const ownCatalogue = (): Plugin => ({
  name: 'lindworm:own-catalogue',
  apply: 'build',
  transform(code, id) {
    if (!/@react-three[\\/]fiber[\\/]dist[\\/]react-three-fiber\.esm\.js$/.test(id)) return
    const all = 'extend(THREE)'
    if (code.split(all).length !== 2) throw new Error('react-three-fiber no longer says extend(THREE) once: see ownCatalogue in vite.config.ts')
    return { code: code.replace(all, 'undefined'), map: null }
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), backgroundFrames(), plainJson(), ownCatalogue(), mockApi()],
  // PORT lets a launcher pick a free port when 5173 is taken by another project.
  server: { port: Number(process.env.PORT) || 5173 },
  // The servers built from here run where nothing is installed: what they use goes into them.
  ssr: { noExternal: true },
  build: {
    // A part that shares code with the page's own script would have that script fetched ahead again, which runs already.
    modulePreload: { resolveDependencies: (_file, deps, { hostType }) => (hostType === 'js' ? deps.filter((dep) => !/\/index-[^/]+\.js$/.test(dep)) : deps) },
    // three.js is two thirds of the bundle and changes far less often than the
    // app, so it and the other libraries get files of their own: they load in
    // parallel on a first visit and stay cached across releases.
    rolldownOptions: {
      // The app, and the stand-in host page that shows how to embed it.
      input: ['index.html', 'embed-demo.html'],
      output: {
        codeSplitting: {
          groups: [
            // What reads glTF files is left out of both: only a model that draws with files of its own fetches it.
            { name: 'three', test: /node_modules[\\/]three[\\/](?!examples[\\/]jsm[\\/]loaders)/, priority: 2 },
            { name: 'vendor', test: /node_modules[\\/](?!three[\\/])/, priority: 1 },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 900,
  },
})
