import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { config, loadConfig } from './app/config'
import { applyConfigExtensions, loadExtensionModules, runExtensions } from './app/extensions'
import { ALL_SITES, SITES, SITE_ORDER, enableSites, hasSite } from './data/sites'
import { cam } from './scene/camera'
import { resetAlerts } from './sim/alerts'
import './index.css'
import { restoreLang } from './i18n'
import { repaintDecals } from './scene/materials'
import { display, measureRefreshRate } from './scene/quality'
import { httpFeed } from './sim/feeds'
import { resetHistory, seedHistory } from './sim/history'
import { createLiveSource, setWorldSource, worldSource } from './sim/source'
import { resetWorld, world } from './sim/world'
import { useStore } from './store/useStore'
import type { SiteId } from './types'

/**
 * Applies the deployment's settings, then starts the world. The built-in demo
 * runs by default; `source: 'live'` (or `?source=live`) follows a backend that
 * speaks the contract in `src/protocol/contract.ts`, which in development the
 * Vite server itself provides at /api/v1.
 */
async function boot() {
  // Measured while nothing is on screen yet, alongside the config request.
  const refresh = measureRefreshRate().then((hz) => (display.refreshHz = hz))
  await loadConfig()
  // What the deployment adds — carriers, products, languages, rules, tools — before anything uses them.
  applyConfigExtensions(config)
  runExtensions([...((globalThis as { WARETRACK_EXTENSIONS?: unknown[] }).WARETRACK_EXTENSIONS ?? []), ...(await loadExtensionModules(config.extensions))])
  document.title = `${config.brand.name} — Warehouse Operations`

  // Which sites this deployment has. The world was seeded for all of them, so it is built again for these.
  const enabled = ALL_SITES.filter((id) => config.sites[id]?.enabled !== false)
  if (enabled.length && enabled.length < ALL_SITES.length) {
    enableSites(enabled)
    resetWorld()
    resetHistory()
    resetAlerts()
  }

  // Site names are the customer's, not ours.
  for (const [id, entry] of Object.entries(config.sites)) {
    const site = SITES[id as SiteId]
    if (!site || !entry) continue
    const { enabled: _enabled, ...labels } = entry
    for (const target of [site, world.sites[id as SiteId]]) Object.assign(target, labels)
  }

  // Open on the first site there is.
  if (!hasSite(useStore.getState().activeSite)) {
    useStore.getState().goToSite(SITE_ORDER[0])
    Object.assign(cam, { x: cam.gx, z: cam.gz, zoom: cam.gzoom, az: cam.gaz })
  }

  // A deployment may set the starting language and theme; a choice the reader has already made wins.
  const chosen = (key: string) => {
    try {
      return localStorage.getItem(key) !== null
    } catch {
      return false
    }
  }
  const store = useStore.getState()
  // Languages may have just been registered, so the choice is made again: the reader's, the deployment's, the browser's.
  store.setLang(restoreLang(config.language))
  if (config.theme && !chosen('waretrack.theme')) useStore.setState({ theme: config.theme })

  await refresh
  if (config.live) setWorldSource(createLiveSource(httpFeed(config.apiBase)))
  worldSource().start()
  // The demo opens mid-morning, so give its bays a morning to look back on.
  if (!worldSource().live) seedHistory()
}
const booted = boot()

// Signage and liveries are painted onto canvases with the brand face. Give it
// a moment to arrive so the first frame is right; if it turns up later (slow
// network, background tab) the decals are simply repainted.
const fonts = Promise.all([
  document.fonts.load('700 32px "Inter Variable"'),
  document.fonts.load('500 32px "Inter Variable"'),
  document.fonts.load('800 32px "Inter Variable"'),
])
const patience = new Promise((resolve) => setTimeout(resolve, 1200))
const start = document.visibilityState === 'hidden' ? Promise.resolve() : Promise.race([fonts, patience])

Promise.all([booted, start]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
fonts.then(repaintDecals).catch(() => {})
