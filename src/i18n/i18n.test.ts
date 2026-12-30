import { parseSync, Visitor, type ESTree } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PRODUCTS } from '../domains/warehouse/data/catalog'
import { REGION, SITES } from '../domains/warehouse/data/sites'
import { en } from './en'
import { formatNumber, formatPercent, formatTime, registerLanguage, setLang, t } from './index'
import { it as italian } from './it'
import { zh } from './zh'
import example from '../../public/lindworm.config.example.json?raw'

// Every source file as text, to find the strings that go through t().
const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true })

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

/** The text of a string literal, or of a template without values. */
function literal(node: ESTree.Node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked ?? undefined
}

/**
 * Every call of t() in the source, read as Vite reads it (so not one in a comment): the string literals it
 * passes, t('…') or both arms of t(cond ? '…' : '…'), and whether it passes a count.
 */
function calls() {
  const found: { key: string; file: string; counted: boolean }[] = []
  for (const [file, code] of Object.entries(sources)) {
    const { program, errors } = parseSync(file, code)
    if (errors.length) throw new Error(`${file}: ${errors[0].message}`)
    new Visitor({
      CallExpression({ callee, arguments: args }) {
        if (callee.type !== 'Identifier' || callee.name !== 't' || !args.length) return
        const first = args[0]
        for (const arm of first.type === 'ConditionalExpression' ? [first.consequent, first.alternate] : [first]) {
          const key = literal(arm)
          if (key !== undefined) found.push({ key, file, counted: args.length > 2 })
        }
      },
    }).visit(program)
  }
  return found
}

/** The strings the interface passes to t(), and a file that does. */
const usedKeys = () => new Map(calls().map((c) => [c.key, c.file]))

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

  const plain = (key: string) => key.replace(/\|\w+$/, '')
  describe.each([
    ['Chinese', zh],
    ['Italian', italian],
  ])('%s', (_, words) => {
    it('has an entry for every string the interface uses', () => {
      const missing = [...usedKeys()].filter(([key]) => !(key in words)).map(([key, file]) => `${key}  (${file})`)
      expect(missing).toEqual([])
    })

    it('has an entry for every status and catalogue name', () => {
      expect(dataKeys.filter((key) => !(key in words))).toEqual([])
    })

    it('keeps the placeholders of each string', () => {
      // A form for one may leave its count out ("Un’estensione …"), never bring in a value nobody fills.
      const broken = Object.entries(words).filter(([key, value]) => (key.includes('|') ? placeholders(value).some((p) => !placeholders(plain(key)).includes(p)) : placeholders(key).join() !== placeholders(value).join()))
      expect(broken).toEqual([])
    })

    it('has no entry that nothing uses', () => {
      const used = new Set([...usedKeys().keys(), ...dataKeys])
      expect(Object.keys(words).filter((key) => !used.has(plain(key)))).toEqual([])
    })
  })

  it('gives Italian the singular of every count English has one for', () => {
    expect(Object.keys(en).filter((key) => !(key in italian))).toEqual([])
    expect(Object.keys(italian).filter((key) => key.includes('|') && !(key in en))).toEqual([])
  })

  it('sets Italian with its own apostrophes, quotation marks and ellipses', () => {
    expect(Object.entries(italian).filter(([, value]) => /['"“”—]|\.\.\./.test(value))).toEqual([])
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

  it('gives English the singular of every count the interface shows', () => {
    // A number, or a fraction, followed by a plural noun ("{n} pallets", "{a}/{b} pallet spaces"); not a verb ("{site} is").
    const counts = [...usedKeys().keys()].filter((key) => /\{\w+\}(?:\/\{\w+\})? (?!is\b|was\b|has\b)(?:[a-z]+ )?[a-z]+s\b/.test(key))
    expect(counts.length).toBeGreaterThan(15)
    expect(counts.filter((key) => !(`${key}|one` in en))).toEqual([])
  })

  it('passes its number to every string that has an English singular', () => {
    // Without it the plural shows for one too: "Outbound today 1 trucks".
    const counted = calls().filter((c) => `${c.key}|one` in en)
    expect(counted.length).toBeGreaterThan(20)
    expect(counted.filter((c) => !c.counted).map((c) => `${c.key}  (${c.file})`)).toEqual([])
  })

  it('reads the calls in the source as the compiler does, not those in a comment', () => {
    const source = "// t('In a line comment')\n/** t('In a doc comment', {}, 1) */\nt('Counted', { n }, n)\nt('Not counted', { n })\nt(ok ? 'Yes' : 'No')"
    sources['probe.ts'] = source
    try {
      expect(calls().filter((c) => c.file === 'probe.ts').map((c) => `${c.key}:${c.counted}`)).toEqual(['Counted:true', 'Not counted:false', 'Yes:false', 'No:false'])
    } finally {
      delete sources['probe.ts']
    }
  })

  it("keeps English's forms to strings the interface uses, with no placeholder their key lacks", () => {
    const used = usedKeys()
    const forms = Object.entries(en).map(([form, text]) => ({ key: form.slice(0, form.lastIndexOf('|')), category: form.slice(form.lastIndexOf('|') + 1), text }))
    // English has two forms, and the key is the other one.
    expect(forms.filter((f) => f.category !== 'one')).toEqual([])
    expect(forms.filter((f) => !used.has(f.key)).map((f) => f.key)).toEqual([])
    // A form may leave its count out ("An extension …"), never bring in a value nobody fills.
    expect(forms.filter((f) => placeholders(f.text).some((p) => !placeholders(f.key).includes(p))).map((f) => f.key)).toEqual([])
  })

  it('words a count by the number it counts, in every language', () => {
    // English: one, and every other number, a fraction by its whole.
    expect(t('{n} pallets would stay behind', { n: 1 }, 1)).toBe('1 pallet would stay behind')
    expect(t('{n} pallets would stay behind', { n: 2 }, 2)).toBe('2 pallets would stay behind')
    expect(t('{n} pallets would stay behind', { n: 0 }, 0)).toBe('0 pallets would stay behind')
    expect(t('{n} metres to go', { n: 1.5 }, 1.5)).toBe('1.5 metres to go')
    expect(t('{a}/{b} pallets loaded', { a: 0, b: 1 }, 1)).toBe('0/1 pallet loaded')
    expect(t('{a}/{b} pallets loaded', { a: 1, b: 2 }, 2)).toBe('1/2 pallets loaded')
    expect(t('{n} extensions could not be loaded and were skipped', { n: 1 }, 1)).toBe('An extension could not be loaded and was skipped')
    // A count that is not a number has no singular.
    expect(t('{n} units', { n: NaN }, NaN)).toBe('— units')
    // Chinese has one form, kept as it was.
    setLang('zh')
    expect(t('{n} pallets would stay behind', { n: 1 }, 1)).toBe('将有 1 个托盘未装卸')
    expect(t('{n} pallets would stay behind', { n: 2 }, 2)).toBe('将有 2 个托盘未装卸')
    expect(t('{n} extensions could not be loaded and were skipped', { n: 1 }, 1)).toBe('有 1 个扩展未能加载，已跳过')
    // A language with more forms gives each its own; what it has not translated is English, and English that reads right.
    registerLanguage('pl', { label: 'PL', locale: 'pl-PL', messages: { '{n} units': '{n} sztuk', '{n} units|one': '{n} sztuka', '{n} units|few': '{n} sztuki' } })
    setLang('pl')
    expect([1, 3, 5, 22].map((n) => t('{n} units', { n }, n))).toEqual(['1 sztuka', '3 sztuki', '5 sztuk', '22 sztuki'])
    expect(t('{n} pallets staged', { n: 1 }, 1)).toBe('1 pallet staged')
  })

  it("drops English's singular of a string a deployment rewords, unless it rewords that too", async () => {
    vi.resetModules()
    const i18n = await import('./index')
    i18n.registerLanguage('en', { messages: { '{n} units': '{n} items', '{n} pallets staged': '{n} pallets ready', '{n} pallets staged|one': '{n} pallet ready' } })
    i18n.setLang('en')
    expect([1, 2].map((n) => i18n.t('{n} units', { n }, n))).toEqual(['1 items', '2 items'])
    expect([1, 2].map((n) => i18n.t('{n} pallets staged', { n }, n))).toEqual(['1 pallet ready', '2 pallets ready'])
    // The others keep theirs.
    expect(i18n.t('{n} metres to go', { n: 1 }, 1)).toBe('1 metre to go')
  })

  it('keeps the forms of a count listed unchanged, and the forms a deployment gave when it rewords the plain one', async () => {
    vi.resetModules()
    const i18n = await import('./index')
    // English exported from a translation tool maps every string to itself.
    i18n.registerLanguage('en', { messages: { '{n} units': '{n} units', '{n} metres to go': '{n} metres to go' } })
    i18n.setLang('en')
    expect([1, 2].map((n) => i18n.t('{n} units', { n }, n))).toEqual(['1 unit', '2 units'])
    expect(i18n.t('{n} metres to go', { n: 1 }, 1)).toBe('1 metre to go')
    // A later fix of a typo in the plain form keeps the forms the deployment gave, in any language.
    i18n.registerLanguage('pl', { label: 'PL', locale: 'pl-PL', messages: { '{n} units': '{n} sztk', '{n} units|one': '{n} sztuka', '{n} units|few': '{n} sztuki' } })
    i18n.registerLanguage('pl', { messages: { '{n} units': '{n} sztuk' } })
    i18n.setLang('pl')
    expect([1, 3, 5].map((n) => i18n.t('{n} units', { n }, n))).toEqual(['1 sztuka', '3 sztuki', '5 sztuk'])
    i18n.registerLanguage('en', { messages: { '{n} metres to go|one': '{n} metre left' } })
    i18n.registerLanguage('en', { messages: { '{n} metres to go': '{n} metres left' } })
    i18n.setLang('en')
    expect([1, 2].map((n) => i18n.t('{n} metres to go', { n }, n))).toEqual(['1 metre left', '2 metres left'])
  })

  it('ignores an entry that is not text, and the names every object has, rather than failing', async () => {
    // A deployment's file is not checked value by value: a null that reached .replace blanked the whole interface.
    vi.resetModules()
    const i18n = await import('./index')
    const loose = (messages: Record<string, unknown>) => messages as Record<string, string>
    i18n.registerLanguage('en', { messages: loose({ '{n} sites': null, 'Stock on hand': 42, '{n} units|one': null }) })
    i18n.registerLanguage('zh', { messages: loose({ '{n} units': null, '{n} pallets staged|other': 7 }) })
    // Such an entry changes nothing: the wording it would have replaced stays, a built-in singular included.
    i18n.setLang('en')
    expect([1, 2].map((n) => i18n.t('{n} sites', { n }, n))).toEqual(['1 site', '2 sites'])
    expect([1, 2].map((n) => i18n.t('{n} units', { n }, n))).toEqual(['1 unit', '2 units'])
    expect(i18n.t('Stock on hand')).toBe('Stock on hand')
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(i18n.t(name)).toBe(name)
    i18n.setLang('zh')
    expect([1, 2].map((n) => i18n.t('{n} units', { n }, n))).toEqual(['1 件', '2 件'])
    expect(i18n.t('{n} pallets staged', { n: 2 }, 2)).toBe('备货 2 托盘')
    expect(i18n.t('constructor')).toBe('constructor')
  })

  it('translates only strings the interface uses in the example configuration', () => {
    const used = new Set([...usedKeys().keys(), ...dataKeys])
    const config = JSON.parse(example) as { languages?: Record<string, { messages?: Record<string, string> }>; messages?: Record<string, Record<string, string>> }
    const keys = [
      ...Object.values(config.languages ?? {}).flatMap((l) => Object.keys(l.messages ?? {})),
      ...Object.values(config.messages ?? {}).flatMap((m) => Object.keys(m)),
    ]
    expect(keys.length).toBeGreaterThan(0)
    // A count's form ("{n} units|one") is its key's.
    expect(keys.filter((key) => !used.has(key.replace(/\|\w+$/, '')))).toEqual([])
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
    setLang('it')
    expect(t('{n} kg', { n: 12000 })).toBe('12.000 kg')
    expect(formatNumber(0.5, 1)).toBe('0,5')
    // Text is left as it is, numbers inside it included.
    expect(t('{n} units', { n: '1,200' })).toBe('1,200 unità')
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
