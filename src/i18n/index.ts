import { zh } from './zh'

/**
 * Interface language.
 *
 * English text is the key (gettext style): `t('Stock on hand')` returns the
 * string itself in English and its entry from the current language's
 * dictionary otherwise, falling back to English when an entry is missing.
 * `{name}` placeholders are filled from the second argument. Data that would
 * come from a backend — site names, carrier names, people, bay labels — is
 * shown as it is.
 *
 * English and Chinese are built in. A deployment can add a language, or
 * reword a built-in one, without touching this code: see `registerLanguage`.
 */
export type Lang = 'en' | 'zh' | (string & {})

export interface LanguageInfo {
  code: Lang
  /** What the language switch shows: short, in the language itself ("EN", "中", "日本語"). */
  label: string
  /** BCP 47 tag for the document, so screen readers and fonts pick the right voice and glyphs. */
  locale: string
}

const KEY = 'waretrack.lang'

const registry = new Map<Lang, LanguageInfo>([
  ['en', { code: 'en', label: 'EN', locale: 'en' }],
  ['zh', { code: 'zh', label: '中', locale: 'zh-CN' }],
])
const dictionaries = new Map<Lang, Record<string, string>>([['zh', { ...zh }]])

export const languages = (): LanguageInfo[] => [...registry.values()]
export const isLang = (value: unknown): value is Lang => typeof value === 'string' && registry.has(value)

/**
 * Adds a language, or adds to one that exists. `messages` maps the English
 * source strings to their translation; strings it leaves out fall back to
 * English, so a language can be added a panel at a time.
 */
export function registerLanguage(code: Lang, options: { label?: string; locale?: string; messages?: Record<string, string> }) {
  const known = registry.get(code)
  registry.set(code, { code, label: options.label ?? known?.label ?? code.toUpperCase(), locale: options.locale ?? known?.locale ?? code })
  if (options.messages) dictionaries.set(code, { ...dictionaries.get(code), ...options.messages })
}

function saved(): Lang | null {
  try {
    const value = localStorage.getItem(KEY)
    return isLang(value) ? value : null
  } catch {
    // no storage: the reader has made no choice we can know of
    return null
  }
}

/** The language of the browser, if it is one we have. */
function preferred(): Lang {
  const want = typeof navigator === 'undefined' ? '' : (navigator.language ?? '').toLowerCase()
  return languages().find((l) => want === l.locale.toLowerCase() || want.startsWith(`${l.code}-`) || want === l.code)?.code ?? 'en'
}

let lang: Lang = saved() ?? preferred()

// The reference backend loads this file too, where there is no document.
const tagDocument = () => {
  if (typeof document !== 'undefined') document.documentElement.lang = registry.get(lang)?.locale ?? lang
}
tagDocument()

export const getLang = () => lang

export function setLang(next: Lang) {
  if (!isLang(next)) return
  lang = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // private mode: the choice just does not persist
  }
  tagDocument()
}

/**
 * Picks the language again once a deployment has registered its own: a reader
 * who chose one of those on an earlier visit gets it back. Returns the result.
 */
export function restoreLang(fallback?: Lang): Lang {
  lang = saved() ?? (isLang(fallback) ? fallback : preferred())
  tagDocument()
  return lang
}

export function t(text: string, params?: Record<string, string | number>): string {
  // English is the key, so its dictionary is empty unless a deployment has reworded something.
  const s = dictionaries.get(lang)?.[text] ?? text
  return params ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? '')) : s
}
