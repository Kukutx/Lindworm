import { describe, expect, it } from 'vitest'
import { FormulaError, compile, fill, formulasIn, type Scope, type Value } from './expression'

const scope = (names: Record<string, Value> = {}): Scope => ({
  name: (n) => (Object.hasOwn(names, n) ? names[n] : null),
  member: (n, p) => (n === 'pump' && p === 'flow' ? 12 : null),
  call: (n, args) => (n === 'sum' && args[0] === 'pump.flow' ? 40 : undefined),
})
const run = (source: string, names?: Record<string, Value>) => compile(source)(scope(names))

describe('a formula', () => {
  it.each<[string, Value]>([
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['10 - 4 - 3', 3],
    ['2 * -3', -6],
    ['7 % 4', 3],
    ['1 < 2 && 2 < 1', false],
    ['1 < 2 || 2 < 1', true],
    ['!false', true],
    ["'a' + 1", 'a1'],
    ["1 > 0 ? 'yes' : 'no'", 'yes'],
    ['1 > 2 ? 1 : 2 > 1 ? 3 : 4', 3],
    ['clamp(140, 0, 100)', 100],
    ['round(3.14159, 2)', 3.14],
    ['approach(10, 0, 3)', 7],
    ['approach(1, 0, 3)', 0],
    ['ramp(15, 10, 20)', 0.5],
    ['pump.flow / 2', 6],
    ["sum('pump.flow')", 40],
    ['.5 + 0.25', 0.75],
  ])('%s is %s', (source, value) => expect(run(source)).toBe(value))

  it('reads names, and a missing one counts as nothing rather than NaN', () => {
    expect(run('level > 80', { level: 81 })).toBe(true)
    expect(run('level > 80', { level: 80 })).toBe(false)
    expect(run('missing + 5')).toBe(5)
    expect(run('5 / missing')).toBe(0)
    // Nothing is neither under nor over a limit: a sensor that is silent raises no alarm.
    expect(run('missing < 10')).toBe(false)
    expect(run('missing >= 0')).toBe(false)
    expect(run('missing == null')).toBe(true)
    expect(run("status == 'on'", { status: 'on' })).toBe(true)
    expect(run("status == 'on'", { status: 1 })).toBe(false)
  })

  it.each([
    ['1 +', 'the end'],
    ['(1 + 2', 'expected ")"'],
    ['1 2', '"2" does not belong here'],
    ["'open", 'a text that does not end'],
    ['nope(1)', 'no function "nope"'],
    ['a = 1', '"=" does not belong here'],
    ['a[0]', '"[" does not belong here'],
    ['`x`', 'does not belong here'],
    ['', 'the end'],
    [`${'('.repeat(80)}1${')'.repeat(80)}`, 'nested too deeply'],
    ['-'.repeat(300) + '1', 'nested too deeply'],
    ['1+'.repeat(400) + '1', 'longer than'],
  ])('%j is refused, saying why', (source, why) => {
    expect(() => compile(source)).toThrow(FormulaError)
    expect(() => compile(source)).toThrow(why)
  })

  it('reaches nothing of the page or of JavaScript', () => {
    for (const source of ['constructor', '__proto__', 'window', 'globalThis', 'toString']) expect(run(source), source).toBeNull()
    for (const source of ["constructor('x')", 'toString()', 'hasOwnProperty(1)']) expect(() => run(source), source).toThrow('there is no function')
    expect(run('a.constructor')).toBeNull()
  })

  it('goes into words, with its decimals', () => {
    const write = (v: Value, d?: number) => (typeof v === 'number' ? v.toFixed(d ?? 0) : String(v))
    expect(fill('{id} holds {level * 100 | 1} %, {a || b} on', scope({ id: 'T-1', level: 0.456, b: true }), write)).toBe('T-1 holds 45.6 %, true on')
    expect(formulasIn('{id} at {t | 1} °C')).toEqual(['id', 't '])
  })
})
