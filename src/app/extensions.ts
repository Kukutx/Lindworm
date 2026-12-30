import { domain } from '../domain'
import type { ToolSpec } from '../embed/toolSpec'
import { addTool, type ToolHandler } from '../embed/tools'
import { isLang, registerLanguage } from '../i18n'
import type { AppConfig } from './config'
import { addSection, type CardSection } from './sections'
import { startupState } from './startup'

/**
 * The ways the view can be extended without changing its source.
 *
 * Data — carriers, products, languages, alert thresholds — comes from the
 * deployment's config file. Behaviour — a new alert rule, a new tool for an
 * assistant, a section on the cards — needs code, so a deployment loads a script before the app that
 * pushes a function onto `window.LINDWORM_EXTENSIONS`:
 *
 *   <script>
 *     ;(window.LINDWORM_EXTENSIONS ||= []).push((lw) => {
 *       lw.addAlertRule(({ world, raise }) => {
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
  /** The domain being shown: `warehouse`, or a model's id. */
  domain: string
  /** A language, or more wording for one that exists. */
  addLanguage(code: string, options: { label?: string; locale?: string; messages?: Record<string, string> }): void
  /** A tool an assistant can call, listed with the built-in ones by `tools()`. */
  addTool(spec: ToolSpec, run: ToolHandler): void
  /** A section of the deployment's own on the cards, with lines it answers or something it draws. */
  addSection(section: CardSection): void
}

/**
 * What an extension is given: the shell's own calls, and those of the domain being shown (`Domain.extensionApi`; the
 * warehouse's are in `domains/warehouse/extend.ts`).
 */
export type Extension<Api extends object = object> = (api: ExtensionApi & Api) => void

export const extensionApi = (): ExtensionApi => ({ ...domain().extensionApi, domain: domain().id, addLanguage: registerLanguage, addTool, addSection })

/** Applies what the config file says about languages and wording. */
export function applyConfigExtensions(config: Pick<AppConfig, 'languages' | 'messages'>) {
  for (const [code, language] of Object.entries(config.languages)) if (language) registerLanguage(code, language)
  // Rewording is for a language that exists; a new one is added under `languages`, with a label.
  for (const [code, messages] of Object.entries(config.messages)) if (messages && isLang(code)) registerLanguage(code, { messages })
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
        console.error(`[lindworm] the extension at ${url} has no default export to run`)
      } catch (error) {
        console.error(`[lindworm] the extension at ${url} could not be loaded and was skipped`, error)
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
export function runExtensions(list: unknown = (globalThis as { LINDWORM_EXTENSIONS?: unknown }).LINDWORM_EXTENSIONS) {
  if (!Array.isArray(list)) return
  for (const extension of list) {
    if (typeof extension !== 'function') continue
    try {
      ;(extension as (api: ExtensionApi) => void)(extensionApi())
    } catch (error) {
      console.error('[lindworm] an extension failed to load and was skipped', error)
    }
  }
}
