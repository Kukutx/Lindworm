import { en } from './en'
import { it } from './it'
import { zh } from './zh'

/**
 * Interface language.
 *
 * English text is the key (gettext style): `t('Stock on hand')` returns the
 * string itself in English and its entry from the current language's
 * dictionary otherwise, falling back to English when an entry is missing.
 * `{name}` placeholders are filled from the second argument, and a count given
 * as the third picks the language's form for that number ("1 pallet", "2
 * pallets"). Data that would
 * come from a backend — site names, carrier names, people, bay labels — is
 * shown as it is.
 *
 * English, Chinese and Italian are built in. A deployment can add a language, or
 * reword a built-in one, without touching this code: see `registerLanguage`.
 */
export type Lang = 'en' | 'zh' | 'it' | (string & {})

export interface LanguageInfo {
  code: Lang
  /** What the language switch shows: short, in the language itself ("EN", "中", "日本語"). */
  label: string
  /** BCP 47 tag: for the document, so screen readers and fonts pick the right voice and glyphs, and for how numbers and times are written. */
  locale: string
}

const KEY = 'lindworm.lang'

const registry = new Map<Lang, LanguageInfo>([
  ['en', { code: 'en', label: 'EN', locale: 'en' }],
  ['zh', { code: 'zh', label: '中', locale: 'zh-CN' }],
  ['it', { code: 'it', label: 'IT', locale: 'it-IT' }],
])
/** The wording each language comes with, before a deployment adds to it. */
const BUILT_IN = new Map<Lang, Readonly<Record<string, string>>>([
  ['en', en],
  ['zh', zh],
  ['it', it],
])
const dictionaries = new Map<Lang, Record<string, string>>([...BUILT_IN].map(([code, words]) => [code, { ...words }]))

export const languages = (): LanguageInfo[] => [...registry.values()]
export const isLang = (value: unknown): value is Lang => typeof value === 'string' && registry.has(value)

/**
 * Adds a language, or adds to one that exists. `messages` maps the English
 * source strings to their translation; strings it leaves out fall back to
 * English, so a language can be added a panel at a time. A count's forms are
 * keyed by its plural category after a bar, as `Intl.PluralRules` names them
 * for the locale ("{n} pallets|one", "|few", "|many"); the plain key serves
 * any number without a form of its own. A count given new wording loses the
 * built-in forms of its old wording (English's singular) unless they are given
 * too; forms a deployment gave are its own and stay. An entry that is not text
 * changes nothing, as if it were not there.
 */
export function registerLanguage(code: Lang, options: { label?: string; locale?: string; messages?: Record<string, string> }) {
  const known = registry.get(code)
  registry.set(code, { code, label: options.label ?? known?.label ?? code.toUpperCase(), locale: options.locale ?? known?.locale ?? code })
  if (!options.messages) return
  const merged = { ...dictionaries.get(code) }
  const builtIn = BUILT_IN.get(code)
  // Only text is taken: a deployment's file is not checked value by value, and a null must not erase the wording.
  const given: Record<string, string> = Object.fromEntries(Object.entries(options.messages).filter(([, text]) => typeof text === 'string'))
  // A count reworded drops the built-in forms that went with its old wording (English's singular), unless they are
  // reworded too. The same wording again (a tool's export of English as it is) changes nothing.
  for (const [key, text] of Object.entries(given)) {
    if (key.includes('|') || text === (merged[key] ?? (code === 'en' ? key : undefined))) continue
    for (const form of Object.keys(merged)) if (form.startsWith(`${key}|`) && !(form in given) && merged[form] === builtIn?.[form]) delete merged[form]
  }
  dictionaries.set(code, Object.assign(merged, given))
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

/**
 * The text shown for a key: the current language's, else English's, else the key itself. With a count, a form for
 * that number comes first where the language has one: `{key}|one`, `|few` and so on, as its plural rules name them
 * (`Intl.PluralRules`). English's key is its plural, and its singulars are in `en.ts`.
 */
function phrase(text: string, count?: number): string {
  for (const code of lang === 'en' ? ['en'] : [lang, 'en']) {
    const dictionary = dictionaries.get(code)
    if (!dictionary) continue
    // Only text counts: a deployment's file may hold anything, and a key such as "constructor" names the object's own.
    const form = count === undefined ? undefined : dictionary[`${text}|${pluralOf(code, count)}`]
    if (typeof form === 'string') return form
    const plain = dictionary[text]
    if (typeof plain === 'string') return plain
  }
  return text
}

/**
 * Fills a string's placeholders. A number is written as the reader's language writes it ("7,200" in English,
 * "7.200" in German), as a message format does; anything else as it is. `count` is the number the words agree
 * with, where they count something: `t('{n} pallets would stay behind', { n }, n)` reads "1 pallet would stay
 * behind" for one. A fraction agrees with its whole: `t('{a}/{b} pallets', { a, b }, b)`.
 */
export function t(text: string, params?: Record<string, string | number>, count?: number): string {
  const s = phrase(text, count)
  return params ? s.replace(/\{(\w+)\}/g, (_, k: string) => (typeof params[k] === 'number' ? formatNumber(params[k]) : String(params[k] ?? ''))) : s
}

/* ---------------------------------------------------------------- */
/*  Numbers and times in the reader's language                        */
/* ---------------------------------------------------------------- */

const localeOf = (code: Lang) => registry.get(code)?.locale ?? code

/** The BCP 47 locale of the language shown, which numbers and times are written in. */
export const locale = () => localeOf(lang)

/** A figure a backend left out or sent as no number at all: shown as an empty field is, not as "NaN" or an error. */
const NONE = '—'

// Formatters are costly to make and are asked for on every tick: one per locale and style.
const numberFormats = new Map<string, Intl.NumberFormat>()
const timeFormats = new Map<string, Intl.DateTimeFormat>()
const pluralRules = new Map<string, Intl.PluralRules>()

function cached<T>(cache: Map<string, T>, key: string, make: (tag: string) => T): T {
  let format = cache.get(key)
  if (!format) {
    const tag = key.split('|')[0]
    // A deployment's locale the browser has no data for ("tlh"), or that is not a tag at all: English figures, not the
    // machine's own language's.
    let known = false
    try {
      known = Intl.NumberFormat.supportedLocalesOf(tag).length > 0
    } catch {
      // not a valid tag
    }
    format = make(known ? tag : 'en')
    cache.set(key, format)
  }
  return format
}

/** The plural category a language puts a count in: English says "one" for 1 and "other" for 0, 2 or 1.5. */
const pluralOf = (code: Lang, count: number) => cached(pluralRules, localeOf(code), (tag) => new Intl.PluralRules(tag)).select(count)

/**
 * A number as the reader's language writes it: its digits, grouping and decimal mark ("7,200" and "1.5" in
 * English, "7.200" and "1,5" in German). `digits` fixes the decimals; without it, up to three show as needed.
 */
export function formatNumber(n: number, digits?: number): string {
  if (!Number.isFinite(n)) return NONE
  const options: Intl.NumberFormatOptions = digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }
  return cached(numberFormats, `${locale()}|n${digits ?? ''}`, (tag) => new Intl.NumberFormat(tag, options)).format(n)
}

/** A percentage given out of 100, as the reader's language writes it: "78%", "96.4%"; "78 %", "96,4 %" in German. */
export function formatPercent(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return NONE
  return cached(numberFormats, `${locale()}|p${digits}`, (tag) => new Intl.NumberFormat(tag, { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits })).format(n / 100)
}

/** A day of the year, from its ISO date, as the reader's language writes it: "Dec 21", "12月21日", "21 dic". */
export function formatDay(date: string): string {
  const at = Date.parse(date)
  if (Number.isNaN(at)) return NONE
  return cached(timeFormats, `${locale()}|day`, (tag) => new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', timeZone: 'UTC' })).format(at)
}

/** A day of the week, from Monday (0) on: "Thursday". */
export const formatWeekday = (day: number): string =>
  cached(timeFormats, `${locale()}|weekday`, (tag) => new Intl.DateTimeFormat(tag, { weekday: 'long', timeZone: 'UTC' })).format(Date.UTC(2001, 0, 1 + day))

/**
 * A time of day, from minutes since midnight, as the reader's language writes it. Always the 24-hour clock, as
 * dispatch and logistics work by it, with the locale's separator ("09:05"; "09.05" in Finnish).
 */
export function formatTime(minutes: number): string {
  // An invalid date would throw, and take the whole interface down with it.
  if (!Number.isFinite(minutes)) return NONE
  // A day's minutes past the end roll over to the next day, as on a clock.
  const at = new Date(Date.UTC(2000, 0, 1, 0, Math.floor(minutes)))
  // A count far outside any day (a timestamp sent as minutes) makes no date either.
  if (Number.isNaN(at.getTime())) return NONE
  return cached(timeFormats, locale(), (tag) => new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' })).format(at)
}
