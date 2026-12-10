import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { config, loadConfig, siteLabels } from './app/config'
import { bootInOrder, startupState, whenReady } from './app/startup'
import { applyConfigExtensions, loadExtensionModules, runExtensions } from './app/extensions'
import { ALL_SITES, SITES, SITE_ORDER, enableSites, hasSite } from './data/sites'
import { cam } from './scene/camera'
import { resetAlerts } from './sim/alerts'
import './index.css'
import { restoreLang, t } from './i18n'
import { repaintDecals } from './scene/materials'
import { display, measureRefreshRate } from './scene/quality'
import { httpFeed } from './sim/feeds'
import { resetHistory, seedHistory } from './sim/history'
import { createLiveSource, setWorldSource, worldSource } from './sim/source'
import { resetTrend } from './sim/trend'
import { resetWorld, world } from './sim/world'
import { useStore } from './store/useStore'

/**
 * Applies the deployment's settings, then starts the world. The built-in demo
 * runs by default; `source: 'live'` (or `?source=live`) follows a backend that
 * speaks the contract in `src/protocol/contract.ts`, which in development the
 * Vite server itself provides at /api/v1.
 */
async function boot() {
  // Measured while nothing is on screen yet, alongside the config request.
  const refresh = measureRefreshRate().then((hz) => (display.refreshHz = hz))
  // Whatever goes wrong while setting up, the world then starts on the source the settings name.
  await bootInOrder(setUp, refresh, startWorld)
}

function startWorld() {
  if (config.live) setWorldSource(createLiveSource(httpFeed(config.apiBase)))
  worldSource().start()
  // The demo opens mid-morning, so give its bays a morning to look back on.
  if (!worldSource().live) seedHistory()
}

async function setUp() {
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
    resetTrend()
    resetAlerts()
  }

  // Site names are the customer's, not ours.
  for (const [id, labels] of siteLabels(config.sites, ALL_SITES)) for (const target of [SITES[id], world.sites[id]]) Object.assign(target, labels)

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

whenReady(booted, start).then((finished) => {
  startupState.finished = finished
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  // Said on screen until dismissed, as well as in the console and in getState(): whoever set this up is the
  // one looking at it, and may have opened it in a tab they have not looked at yet.
  if (startupState.config === 'unreadable') useStore.getState().toast(t('The settings file could not be read, so the defaults are shown'), 'red', true)
  else if (!finished) useStore.getState().toast(t('Start-up did not finish; some settings may be missing'), 'red', true)
  else if (startupState.skipped.length === 1) useStore.getState().toast(t('An extension could not be loaded and was skipped'), 'red', true)
  else if (startupState.skipped.length > 1) useStore.getState().toast(t('{n} extensions could not be loaded and were skipped', { n: startupState.skipped.length }), 'red', true)
})
fonts.then(repaintDecals).catch(() => {})
