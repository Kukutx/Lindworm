import { afterEach, describe, expect, it } from 'vitest'
import { PRODUCTS } from '../data/catalog'
import { REGION, SITES } from '../data/sites'
import { formatNumber, formatPercent, formatTime, registerLanguage, setLang, t } from './index'
import { zh } from './zh'
import example from '../../public/waretrack.config.example.json?raw'

// Every source file as text, to find the strings that go through t().
const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true })

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

/** String literals passed straight to t(): t('…'), t("…"), including both arms of t(cond ? '…' : '…'). */
function usedKeys() {
  const keys = new Map<string, string>()
  const literal = /'((?:[^'\\\n]|\\.)*)'/g
  for (const [file, code] of Object.entries(sources)) {
    for (const call of code.matchAll(/\bt\(\s*((?:[^()]|\([^()]*\))*?)(?:,\s*\{|\))/g)) {
      let head = call[1]
      if (!head.startsWith("'")) {
        // t(cond ? 'a' : 'b'): the strings are the two arms, not anything in the condition.
        if (!/\?\s*'/.test(head)) continue
        head = head.slice(head.indexOf('?') + 1)
      }
      for (const m of head.matchAll(literal)) keys.set(m[1].replace(/\\'/g, "'"), file)
    }
  }
  return keys
}

/** Values that reach t() through a variable: status enums and catalogue names. */
const dataKeys = [
  ...Object.values(PRODUCTS).flatMap((p) => [p.name, p.category]),
  ...Object.values(SITES).map((s) => s.kind),
  REGION,
  'In Stock',
  'Low Stock',
  'Staged',
  'Stored',
  'Ready',
  'Awaiting pickup',
  'Stripping',
]

describe('translations', () => {
  afterEach(() => setLang('en'))

  it('finds the strings in the source', () => {
    const keys = usedKeys()
    expect(keys.size).toBeGreaterThan(150)
    expect(keys.has('Stock on hand')).toBe(true)
    expect(keys.has('Loading {truck} at {bay}')).toBe(true)
  })

  it('has a Chinese entry for every string the interface uses', () => {
    const missing = [...usedKeys()].filter(([key]) => !(key in zh)).map(([key, file]) => `${key}  (${file})`)
    expect(missing).toEqual([])
  })

  it('has a Chinese entry for every status and catalogue name', () => {
    expect(dataKeys.filter((key) => !(key in zh))).toEqual([])
  })

  it('keeps the placeholders of each string', () => {
    const broken = Object.entries(zh).filter(([key, value]) => placeholders(key).join() !== placeholders(value).join())
    expect(broken).toEqual([])
  })

  it('sets Chinese with full-width punctuation beside Chinese characters', () => {
    const han = '[\\u4e00-\\u9fff]'
    const ascii = new RegExp(`${han}\\s*[:;!?,()]|[:;!?,()]\\s*${han}`)
    expect(Object.entries(zh).filter(([, value]) => ascii.test(value) || value.includes('...'))).toEqual([])
  })

  it('spaces Latin letters, numbers and placeholders apart from Chinese characters', () => {
    // A placeholder may be filled with a Latin name ("LED Panel 60×60") or a Chinese one: a space or a full-width
    // mark beside it reads right either way, where "的LED 面板 60×60库存偏低" did not.
    const han = '[\\u4e00-\\u9fff]'
    const tight = new RegExp(`${han}[A-Za-z0-9{}]|[A-Za-z0-9{}]${han}`)
    expect(Object.entries(zh).filter(([, value]) => tight.test(value))).toEqual([])
  })

  it('has no entry that nothing uses', () => {
    const used = new Set([...usedKeys().keys(), ...dataKeys])
    expect(Object.keys(zh).filter((key) => !used.has(key))).toEqual([])
  })

  it('translates only strings the interface uses in the example configuration', () => {
    const used = new Set([...usedKeys().keys(), ...dataKeys])
    const config = JSON.parse(example) as { languages?: Record<string, { messages?: Record<string, string> }>; messages?: Record<string, Record<string, string>> }
    const keys = [
      ...Object.values(config.languages ?? {}).flatMap((l) => Object.keys(l.messages ?? {})),
      ...Object.values(config.messages ?? {}).flatMap((m) => Object.keys(m)),
    ]
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.filter((key) => !used.has(key))).toEqual([])
  })

  it("writes numbers, percentages and times as the reader's language does", () => {
    // English: grouped with commas, a point for decimals; the 24-hour clock.
    expect(t('{n} kg', { n: 7200 })).toBe('7,200 kg')
    expect(t('{n} metres to go', { n: 1234 })).toBe('1,234 metres to go')
    expect(formatNumber(32.7, 1)).toBe('32.7')
    expect(formatPercent(96.4, 1)).toBe('96.4%')
    expect(formatTime(9 * 60 + 5)).toBe('09:05')
    expect(formatTime(24 * 60 + 30)).toBe('00:30')
    setLang('zh')
    expect(t('{n} kg', { n: 7200 })).toBe('7,200 kg')
    expect(formatTime(14 * 60)).toBe('14:00')
    // A language a deployment adds brings its locale: in German "7,200" would read as seven point two.
    registerLanguage('de', { label: 'DE', locale: 'de-DE' })
    setLang('de')
    expect(t('{n} kg', { n: 7200 })).toBe('7.200 kg')
    expect(formatNumber(32.7, 1)).toBe('32,7')
    expect(formatPercent(96.4, 1)).toMatch(/^96,4\s%$/)
    expect(formatTime(9 * 60 + 5)).toBe('09:05')
    registerLanguage('it', { label: 'IT', locale: 'it-IT' })
    setLang('it')
    expect(t('{n} kg', { n: 12000 })).toBe('12.000 kg')
    expect(formatNumber(0.5, 1)).toBe('0,5')
    // Text is left as it is, numbers inside it included.
    expect(t('{n} units', { n: '1,200' })).toBe('1,200 units')
    // A locale that is not a tag at all gives English figures rather than none.
    registerLanguage('xx', { label: 'XX', locale: 'not a tag' })
    setLang('xx')
    expect(t('{n} kg', { n: 7200 })).toBe('7,200 kg')
    expect(formatTime(9 * 60 + 5)).toBe('09:05')
  })

  it("writes figures in English for a language whose locale the browser does not know, not in the machine's", () => {
    // A machine set to German: a locale it has no data for falls back to German, as a browser falls back to its own.
    const Real = Intl.NumberFormat
    class GermanMachine extends Real {
      constructor(tag?: string | string[], options?: Intl.NumberFormatOptions) {
        super(Real.supportedLocalesOf(tag ?? []).length ? tag : 'de-DE', options)
      }
    }
    Intl.NumberFormat = GermanMachine as typeof Intl.NumberFormat
    try {
      // Well formed, no locale given (so the code is the tag), unknown to the browser: Klingon.
      registerLanguage('tlh', { label: 'TLH' })
      setLang('tlh')
      expect(t('{n} kg', { n: 7200 })).toBe('7,200 kg')
      expect(formatNumber(32.7, 1)).toBe('32.7')
      // A known one keeps its own.
      registerLanguage('de', { label: 'DE', locale: 'de-DE' })
      setLang('de')
      expect(formatNumber(32.7, 1)).toBe('32,7')
    } finally {
      Intl.NumberFormat = Real
    }
  })

  it('shows a dash for a figure a backend left out or sent as no number, rather than failing', () => {
    // A visit without its pallet count, a clock that is not a number, an event without its time: a throw while
    // drawing would blank the whole interface.
    const missing = [NaN, Infinity, -Infinity, undefined as unknown as number, 'soon' as unknown as number]
    // A timestamp in milliseconds sent where minutes belong is finite but makes no date.
    for (const n of [Date.now(), -1e12]) expect(formatTime(n)).toBe('—')
    for (const n of missing) {
      expect(formatTime(n)).toBe('—')
      expect(formatNumber(n)).toBe('—')
      expect(formatNumber(n, 1)).toBe('—')
      expect(formatPercent(n)).toBe('—')
    }
    expect(t('{n} kg', { n: NaN })).toBe('— kg')
    setLang('zh')
    expect(formatTime(NaN)).toBe('—')
    expect(formatTime(0)).toBe('00:00')
  })

  it('falls back to English for an unknown string and fills placeholders', () => {
    expect(t('{n} sites', { n: 5 })).toBe('5 sites')
    setLang('zh')
    expect(t('{n} sites', { n: 5 })).toBe('5 个站点')
    expect(t('Something nobody translated {n}', { n: 2 })).toBe('Something nobody translated 2')
  })
})
