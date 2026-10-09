import { zh } from './zh'

/**
 * Interface language.
 *
 * English text is the key (gettext style): `t('Stock on hand')` returns the
 * string itself in English and its entry from `zh.ts` in Chinese, falling back
 * to English when an entry is missing. `{name}` placeholders are filled from
 * the second argument. Data that would come from a backend — site names,
 * carrier names, people, bay labels — is shown as it is.
 */
export type Lang = 'en' | 'zh'

const KEY = 'waretrack.lang'

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'en' || saved === 'zh') return saved
  } catch {
    // no storage: fall through to the browser's language
  }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

let lang: Lang = initial()

// The reference backend loads this file too, where there is no document.
const tagDocument = () => {
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
}
tagDocument()

export const getLang = () => lang

export function setLang(next: Lang) {
  lang = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // private mode: the choice just does not persist
  }
  tagDocument()
}

export function t(text: string, params?: Record<string, string | number>): string {
  const s = lang === 'zh' ? (zh[text] ?? text) : text
  return params ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? '')) : s
}
