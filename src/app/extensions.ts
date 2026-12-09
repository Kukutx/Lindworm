import { registerCarrier, registerProduct, type CarrierInput, type ProductInput } from '../data/catalog'
import { addTool, type ToolHandler } from '../embed/tools'
import { isLang, registerLanguage } from '../i18n'
import type { ToolSpec } from '../protocol/tools'
import { ALERT_RULES, addAlertRule, type AlertRule } from '../sim/alerts'
import type { AppConfig } from './config'
import { startupState } from './startup'

/**
 * The ways the view can be extended without changing its source.
 *
 * Data — carriers, products, languages, alert thresholds — comes from the
 * deployment's config file. Behaviour — a new alert rule, a new tool for an
 * assistant — needs code, so a deployment loads a script before the app that
 * pushes a function onto `window.WARETRACK_EXTENSIONS`:
 *
 *   <script>
 *     ;(window.WARETRACK_EXTENSIONS ||= []).push((wt) => {
 *       wt.addAlertRule(({ world, raise }) => {
 *         for (const t of world.trucks)
 *           if (t.phase === 'working' && t.capacity - t.total > 4)
 *             raise({ id: `underfilled:${t.id}`, severity: 'info', text: `${t.id} is leaving with room to spare`, ref: { kind: 'truck', id: t.id }, siteId: t.siteId })
 *       })
 *     })
 *   </script>
 *
 * Extensions run once, at start-up, before the world starts. They are the
 * deployment's own code and are trusted as much as the app itself.
 */
export interface ExtensionApi {
  /** A carrier the catalogue does not have: its trucks get a livery in its colour, with its name. */
  addCarrier(id: string, carrier: CarrierInput): void
  /** A product the catalogue does not have: a name, a category and which of the pallet looks to draw it with. */
  addProduct(key: string, product: ProductInput): void
  /** A language, or more wording for one that exists. */
  addLanguage(code: string, options: { label?: string; locale?: string; messages?: Record<string, string> }): void
  /** A rule that is run with the built-in ones every time alerts are worked out. */
  addAlertRule(rule: AlertRule): void
  /** A tool an assistant can call, listed with the built-in ones by `tools()`. */
  addTool(spec: ToolSpec, run: ToolHandler): void
  /** The thresholds of the built-in alert rules, to read or to change. */
  alertRules: typeof ALERT_RULES
}

export type Extension = (api: ExtensionApi) => void

export const extensionApi: ExtensionApi = {
  addCarrier: registerCarrier,
  addProduct: registerProduct,
  addLanguage: registerLanguage,
  addAlertRule,
  addTool,
  alertRules: ALERT_RULES,
}

/** Applies what the config file says about the catalogue, languages and alert thresholds. */
export function applyConfigExtensions(config: Pick<AppConfig, 'catalog' | 'languages' | 'messages' | 'alerts'>) {
  for (const [id, carrier] of Object.entries(config.catalog.carriers ?? {})) if (carrier?.name && carrier.color) registerCarrier(id, carrier)
  for (const [key, product] of Object.entries(config.catalog.products ?? {})) if (product?.name) registerProduct(key, product)
  for (const [code, language] of Object.entries(config.languages)) if (language) registerLanguage(code, language)
  // Rewording is for a language that exists; a new one is added under `languages`, with a label.
  for (const [code, messages] of Object.entries(config.messages)) if (messages && isLang(code)) registerLanguage(code, { messages })
  for (const [name, value] of Object.entries(config.alerts)) {
    if (Object.hasOwn(ALERT_RULES, name) && typeof value === 'number' && Number.isFinite(value) && value >= 0) ALERT_RULES[name as keyof typeof ALERT_RULES] = value
  }
}

/**
 * Loads the extension modules a deployment names in its config (`"extensions":
 * ["./my-rules.js"]`). Each is an ES module whose default export is an
 * extension function. They are fetched from where the app is served, or from
 * wherever the URL says, so the config file decides what code runs: guard it
 * as you guard the app. One that fails to load is reported and skipped.
 */
export async function loadExtensionModules(urls: readonly string[], load: (url: string) => Promise<{ default?: unknown }> = (url) => import(/* @vite-ignore */ url), timeoutMs = EXTENSION_TIMEOUT_MS) {
  // All at once, each with its own limit: several that never arrive cost one wait, not one each.
  // The result keeps the order given.
  const loaded = await Promise.all(
    urls.map(async (url): Promise<Extension | undefined> => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        // One that never arrives must not keep the view from starting.
        const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs / 1000} s`)), timeoutMs)))
        const module = await Promise.race([load(typeof document === 'undefined' ? url : new URL(url, document.baseURI).href), late])
        if (typeof module.default === 'function') return module.default as Extension
        console.error(`[waretrack] the extension at ${url} has no default export to run`)
      } catch (error) {
        console.error(`[waretrack] the extension at ${url} could not be loaded and was skipped`, error)
      } finally {
        clearTimeout(timer)
      }
      return undefined
    }),
  )
  // Said in getState().startup and on screen as well as in the console, in the order given.
  startupState.skipped.push(...urls.filter((_, i) => loaded[i] === undefined))
  return loaded.filter((extension): extension is Extension => extension !== undefined)
}

/** How long one extension module may take to arrive before the view starts without it. */
export const EXTENSION_TIMEOUT_MS = 10_000

/** Runs the deployment's extension scripts. One that throws is reported and skipped; the view still starts. */
export function runExtensions(list: unknown = (globalThis as { WARETRACK_EXTENSIONS?: unknown }).WARETRACK_EXTENSIONS) {
  if (!Array.isArray(list)) return
  for (const extension of list) {
    if (typeof extension !== 'function') continue
    try {
      ;(extension as Extension)(extensionApi)
    } catch (error) {
      console.error('[waretrack] an extension failed to load and was skipped', error)
    }
  }
}
