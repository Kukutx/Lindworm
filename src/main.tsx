import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { config, loadConfig } from './app/config'
import { bootInOrder, startupState, whenReady } from './app/startup'
import { setExamples } from './app/examples'
import { applyConfigExtensions, loadExtensionModules, runExtensions } from './app/extensions'
import { domain, hasDomain, setDomain } from './domain'
import { loadDomain } from './domains'
import { otherExamples } from './domains/examples'
import './index.css'
import { restoreLang, t } from './i18n'
import { repaintDecals } from './scene/materials'
import { display, measureRefreshRate } from './scene/quality'
import { openFirst, useStore } from './store/useStore'

/**
 * Applies the deployment's settings, loads the domain they name, then starts its world. The built-in demo runs by
 * default; `source: 'live'` (or `?source=live`) follows a backend instead (`docs/INTEGRATION.md`), which in
 * development the Vite server itself provides.
 */
async function boot() {
  // Measured while nothing is on screen yet, alongside the config request.
  const refresh = measureRefreshRate().then((hz) => (display.refreshHz = hz))
  // Whatever goes wrong while setting up, the world then starts on the source the settings name.
  await bootInOrder(setUp, refresh, () => hasDomain() && domain().runtime.start())
}

async function setUp() {
  await loadConfig()
  setDomain(await loadDomain(config))
  setExamples(otherExamples(config, startupState.config !== 'none', window.parent !== window))
  // Languages and wording first: a domain names things as it is set up.
  applyConfigExtensions(config)
  await domain().setUp?.(config)
  // What the deployment adds in code — alert rules, tools — before anything uses it.
  runExtensions([...((globalThis as { LINDWORM_EXTENSIONS?: unknown[] }).LINDWORM_EXTENSIONS ?? []), ...(await loadExtensionModules(config.extensions))])
  document.title = `${config.brand.name} — ${domain().title()}`
  // The places are settled now: open on the first of them.
  openFirst()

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
  if (config.theme && !chosen('lindworm.theme')) useStore.setState({ theme: config.theme })
}
const booted = boot()
/** What is wrong with the deployment's model, where that is what kept the view from starting. */
let problems: readonly string[] = []
booted.catch((error: { problems?: unknown }) => Array.isArray(error?.problems) && (problems = error.problems.map(String)))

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
  const root = document.getElementById('root')!
  // The part of the app that draws this domain never arrived, so there is nothing to mount.
  if (!hasDomain()) {
    const text = document.createElement('div')
    text.className = 'boot-problem'
    // A deployment's own model that cannot be used: whoever wrote it is told what is wrong with it.
    text.textContent = problems.length ? [t('The model this view is set up to show cannot be used:'), ...problems].join('\n') : t('The view could not be loaded. Reload the page to try again.')
    root.replaceChildren(text)
    return
  }
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  // Said on screen until dismissed, as well as in the console and in getState(): whoever set this up is the
  // one looking at it, and may have opened it in a tab they have not looked at yet.
  if (startupState.config === 'unreadable') useStore.getState().toast(t('The settings file could not be read, so the defaults are shown'), 'red', true)
  else if (!finished) useStore.getState().toast(t('Start-up did not finish; some settings may be missing'), 'red', true)
  else if (startupState.skipped.length) useStore.getState().toast(t('{n} extensions could not be loaded and were skipped', { n: startupState.skipped.length }, startupState.skipped.length), 'red', true)
})
fonts.then(repaintDecals).catch(() => {})
