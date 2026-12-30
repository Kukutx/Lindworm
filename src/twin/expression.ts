/**
 * The formulas of a model: what a rule watches for, how a figure is worked out, what a property does next.
 *
 *   temperature > 80 && status == 'running'
 *   sum('machine.output') / count('machine')
 *   sum('pump[feeds].flow')
 *   clamp(level + (inflow - outflow) * dt, 0, capacity)
 *
 * A small language of its own rather than JavaScript: a model file is data that may come from elsewhere, and nothing
 * written in one can reach the page. A formula reads names through a `Scope` and calls the functions it lists; there is
 * no assignment, no loop and nothing to look inside. Every formula is read once, when its model is, so a mistake is
 * reported where it stands and not when a rule first runs.
 *
 * What is missing counts as nothing: an unknown property is null, null is 0 in arithmetic, and a division by zero is 0,
 * so one sensor that has not reported yet leaves a gap in a total and not a NaN on the screen.
 */
export type Value = number | string | boolean | null

export interface Scope {
  /** A bare name: a property of what the formula is about, or a word such as `clock`. */
  name(name: string): Value
  /** `machine.output`: a property of what the first name refers to; `input.speed`: what a command was given. */
  member(name: string, property: string): Value
  /** A function that depends on the world: `sum`, `count`, `rand`. Undefined where there is none of that name. */
  call(name: string, args: Value[]): Value | undefined
}

export type Formula = (scope: Scope) => Value

export class FormulaError extends Error {
  constructor(message: string, source: string, at: number) {
    super(`${message} at ${at + 1} in "${source}"`)
    this.name = 'FormulaError'
  }
}

export const num = (v: Value | undefined): number => (typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : v === true ? 1 : 0)
export const truthy = (v: Value | undefined): boolean => v !== null && v !== undefined && v !== false && v !== 0 && v !== ''

/** Functions that need nothing but their arguments. */
const PURE: Record<string, (...args: Value[]) => Value> = {
  min: (...a) => (a.length ? Math.min(...a.map(num)) : 0),
  max: (...a) => (a.length ? Math.max(...a.map(num)) : 0),
  clamp: (v, lo, hi) => Math.min(num(hi), Math.max(num(lo), num(v))),
  abs: (v) => Math.abs(num(v)),
  round: (v, digits = 0) => {
    const k = 10 ** Math.max(0, Math.min(6, num(digits)))
    return Math.round(num(v) * k) / k
  },
  floor: (v) => Math.floor(num(v)),
  ceil: (v) => Math.ceil(num(v)),
  sqrt: (v) => Math.sqrt(Math.max(0, num(v))),
  pow: (v, by) => num(num(v) ** num(by)),
  exp: (v) => num(Math.exp(num(v))),
  /** Of an angle in degrees. */
  sin: (v) => Math.sin((num(v) * Math.PI) / 180),
  cos: (v) => Math.cos((num(v) * Math.PI) / 180),
  /** `v` moved towards `to` by at most `by`. */
  approach: (v, to, by) => (num(v) < num(to) ? Math.min(num(to), num(v) + Math.abs(num(by))) : Math.max(num(to), num(v) - Math.abs(num(by)))),
  /** 0 below `from`, 1 above `to`, straight in between. */
  ramp: (v, from, to) => (num(to) === num(from) ? (num(v) >= num(to) ? 1 : 0) : Math.min(1, Math.max(0, (num(v) - num(from)) / (num(to) - num(from))))),
}

/** Functions a scope over a world answers (`state.ts`): checked for by name as a formula is read. */
export const WORLD_FUNCTIONS = ['sum', 'avg', 'count', 'highest', 'lowest', 'total', 'rand', 'chance', 'lever', 'next', 'nearest', 'distance', 'near', 'inside', 'area'] as const
/** Those that ask where other things of a type are, each with which of its arguments may name a state of theirs. */
export const SPACE_FUNCTIONS: Readonly<Record<string, number>> = { nearest: 1, distance: 1, near: 2, inside: 1, area: 1 }

/** What a function over many things is asked of. */
export interface Path {
  type: string
  /** `pump[feeds]`: only the pumps whose `feeds` names the thing that asks, wherever they stand. */
  by: string | null
  property: string | null
}
const PATH = /^([A-Za-z][A-Za-z0-9_]*)(?:\[([A-Za-z][A-Za-z0-9_]*)\])?(?:\.([A-Za-z][A-Za-z0-9_]*))?$/
const NOWHERE: Path = { type: '', by: null, property: null }
const pathsRead = new Map<string, Path>()
/** `pump.flow`, `pump[feeds].flow`, `pump`; of no type at all where it is none of these. */
export function readPath(text: string): Path {
  let path = pathsRead.get(text)
  if (!path) {
    const [, type, by = null, property = null] = PATH.exec(text) ?? []
    path = type === undefined ? NOWHERE : { type, by, property }
    // Paths are written in formulas, of which there are so many; one put together as it goes is not kept for good.
    if (pathsRead.size < 5000) pathsRead.set(text, path)
  }
  return path
}

const MAX_LENGTH = 600
const MAX_DEPTH = 48

interface Token {
  kind: 'number' | 'string' | 'name' | 'op' | 'end'
  text: string
  at: number
}

const OPS = ['&&', '||', '==', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '%', '!', '?', ':', '(', ')', ',', '.']

function tokens(source: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    const rest = source.slice(i)
    const number = /^(\d+(\.\d+)?|\.\d+)/.exec(rest)
    if (number) {
      out.push({ kind: 'number', text: number[0], at: i })
      i += number[0].length
      continue
    }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest)
    if (name) {
      out.push({ kind: 'name', text: name[0], at: i })
      i += name[0].length
      continue
    }
    if (c === "'" || c === '"') {
      const end = source.indexOf(c, i + 1)
      if (end < 0) throw new FormulaError('a text that does not end', source, i)
      out.push({ kind: 'string', text: source.slice(i + 1, end), at: i })
      i = end + 1
      continue
    }
    const op = OPS.find((o) => rest.startsWith(o))
    if (!op) throw new FormulaError(`"${c}" does not belong here`, source, i)
    out.push({ kind: 'op', text: op, at: i })
    i += op.length
  }
  out.push({ kind: 'end', text: 'the end', at: source.length })
  return out
}

/** Lowest first: each level's operators bind less tightly than the next one's. */
const LEVELS: string[][] = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']]

/** Each operator has a function of its own, so that the engine can make each one fast for what it is given. */
const compared = (a: Value, b: Value, text: (a: string, b: string) => boolean, number: (a: number, b: number) => boolean) =>
  typeof a === 'string' && typeof b === 'string' ? text(a, b) : a !== null && b !== null && number(num(a), num(b))
const BINARY: Record<string, (a: Formula, b: Formula) => Formula> = {
  '&&': (a, b) => (s) => truthy(a(s)) && truthy(b(s)),
  '||': (a, b) => (s) => truthy(a(s)) || truthy(b(s)),
  '==': (a, b) => (s) => a(s) === b(s),
  '!=': (a, b) => (s) => a(s) !== b(s),
  '<': (a, b) => (s) => compared(a(s), b(s), (x, y) => x < y, (x, y) => x < y),
  '<=': (a, b) => (s) => compared(a(s), b(s), (x, y) => x <= y, (x, y) => x <= y),
  '>': (a, b) => (s) => compared(a(s), b(s), (x, y) => x > y, (x, y) => x > y),
  '>=': (a, b) => (s) => compared(a(s), b(s), (x, y) => x >= y, (x, y) => x >= y),
  '+': (a, b) => (s) => {
    const x = a(s)
    const y = b(s)
    return typeof x === 'string' || typeof y === 'string' ? `${x ?? ''}${y ?? ''}` : num(x) + num(y)
  },
  '-': (a, b) => (s) => num(a(s)) - num(b(s)),
  '*': (a, b) => (s) => num(a(s)) * num(b(s)),
  '/': (a, b) => (s) => {
    const x = num(a(s))
    const by = num(b(s))
    return by === 0 ? 0 : x / by
  },
  '%': (a, b) => (s) => {
    const x = num(a(s))
    const by = num(b(s))
    return by === 0 ? 0 : x % by
  },
}

/** A call of a function of so many arguments, without a list made of them each time. */
function calling(f: (...args: Value[]) => Value, args: Formula[]): Formula {
  const [a, b, c] = args
  switch (args.length) {
    case 1:
      return (s) => f(a(s))
    case 2:
      return (s) => f(a(s), b(s))
    case 3:
      return (s) => f(a(s), b(s), c(s))
    default:
      return (s) => f(...args.map((arg) => arg(s)))
  }
}

/** What a formula speaks of, for whoever checks that there is such a thing. */
export interface References {
  names: Set<string>
  /** `machine.output`: [the name, the property]. */
  members: [string, string][]
  /** Calls whose first argument is written out: the function, that argument, and each of them, undefined where it is not. */
  calls: [name: string, first: string, args: (string | undefined)[]][]
}

function parse(source: string, seen?: References): Formula {
  if (source.length > MAX_LENGTH) throw new FormulaError(`a formula longer than ${MAX_LENGTH} characters`, `${source.slice(0, 40)}…`, MAX_LENGTH)
  const list = tokens(source)
  let i = 0
  let depth = 0
  const peek = () => list[i]
  const is = (text: string) => list[i].kind === 'op' && list[i].text === text
  const take = (text: string) => {
    if (!is(text)) throw new FormulaError(`expected "${text}" but found ${list[i].kind === 'end' ? 'the end' : `"${list[i].text}"`}`, source, list[i].at)
    i++
  }

  function choice(): Formula {
    if (++depth > MAX_DEPTH) throw new FormulaError('nested too deeply', source, peek().at)
    const test = level(0)
    let out = test
    if (is('?')) {
      i++
      const yes = choice()
      take(':')
      const no = choice()
      out = (s) => (truthy(test(s)) ? yes(s) : no(s))
    }
    depth--
    return out
  }
  function level(n: number): Formula {
    if (n === LEVELS.length) return unary()
    let left = level(n + 1)
    while (list[i].kind === 'op' && LEVELS[n].includes(list[i].text)) {
      const op = list[i++].text
      left = BINARY[op](left, level(n + 1))
    }
    return left
  }
  function unary(): Formula {
    if (++depth > MAX_DEPTH) throw new FormulaError('nested too deeply', source, peek().at)
    try {
      if (is('!')) {
        i++
        const of = unary()
        return (s) => !truthy(of(s))
      }
      if (is('-')) {
        i++
        const of = unary()
        return (s) => -num(of(s))
      }
      return primary()
    } finally {
      depth--
    }
  }
  function primary(): Formula {
    const token = list[i++]
    if (token.kind === 'number') {
      const value = Number(token.text)
      return () => value
    }
    if (token.kind === 'string') return () => token.text
    if (token.kind === 'op' && token.text === '(') {
      const inner = choice()
      take(')')
      return inner
    }
    if (token.kind !== 'name') throw new FormulaError(`expected a value but found ${token.kind === 'end' ? 'the end' : `"${token.text}"`}`, source, token.at)
    const name = token.text
    if (name === 'true') return () => true
    if (name === 'false') return () => false
    if (name === 'null') return () => null
    if (is('(')) {
      i++
      const args: Formula[] = []
      const written: (string | undefined)[] = []
      const argument = () => {
        const from = i
        args.push(choice())
        written.push(i === from + 1 && list[from].kind === 'string' ? list[from].text : undefined)
      }
      if (!is(')')) {
        argument()
        while (is(',')) {
          i++
          argument()
        }
      }
      take(')')
      if (written[0] !== undefined) seen?.calls.push([name, written[0], written])
      if (Object.hasOwn(PURE, name)) return calling(PURE[name], args)
      if (!(WORLD_FUNCTIONS as readonly string[]).includes(name)) throw new FormulaError(`there is no function "${name}"`, source, token.at)
      return (s) => s.call(name, args.map((a) => a(s))) ?? null
    }
    if (is('.')) {
      i++
      const property = list[i++]
      if (property.kind !== 'name') throw new FormulaError('expected a property after "."', source, property.at)
      seen?.members.push([name, property.text])
      return (s) => s.member(name, property.text)
    }
    seen?.names.add(name)
    return (s) => s.name(name)
  }

  const formula = choice()
  if (peek().kind !== 'end') throw new FormulaError(`"${peek().text}" does not belong here`, source, peek().at)
  return formula
}

const read = new Map<string, Formula>()

/** Reads a formula, or throws a `FormulaError` that says where it goes wrong. The same text is read once. */
export function compile(source: string | number | boolean): Formula {
  if (typeof source !== 'string') return () => source
  let formula = read.get(source)
  if (!formula) read.set(source, (formula = parse(source)))
  return formula
}

export function referencesOf(source: string): References {
  const seen: References = { names: new Set(), members: [], calls: [] }
  parse(source, seen)
  return seen
}

/**
 * Words with formulas in them: `{id} holds {level * 100 | 0} %`. After `|`, how many decimals a number keeps. `write`
 * puts a value into words, in the reader's own way with numbers.
 */
export function fill(template: string, scope: Scope, write: (value: Value, decimals: number | undefined) => string): string {
  return template.replace(/\{([^{}]+)\}/g, (_, inner: string) => {
    const cut = /^(.*[^|])\|\s*(\d)\s*$/.exec(inner)
    return write(compile(cut ? cut[1] : inner)(scope), cut ? Number(cut[2]) : undefined)
  })
}

/** What a formula adds up or counts over many things. */
export interface Tally extends Path {
  /** As written: `pump[feeds].flow`. */
  path: string
  /** `count('pump', …)`: how many are in each state is wanted. */
  states: boolean
  /** Of all of them, whatever place asks (`total`, and what is tied to the one that asks). */
  everywhere: boolean
}
const TALLIES = ['sum', 'avg', 'count', 'highest', 'lowest', 'total']
const tallied = new Map<string, Tally[]>()
export function talliesOf(source: string): readonly Tally[] {
  let list = tallied.get(source)
  if (!list) {
    list = referencesOf(source)
      .calls.filter(([name]) => TALLIES.includes(name))
      .map(([name, text, args]) => {
        const path = readPath(text)
        return { ...path, path: text, property: name === 'count' ? null : path.property, states: name === 'count' && args.length > 1, everywhere: name === 'total' || path.by !== null }
      })
    tallied.set(source, list)
  }
  return list
}

/** The types whose whereabouts a formula asks for, and whether it asks for those in a state. */
export function whereaboutsOf(source: string): { type: string; states: boolean }[] {
  return referencesOf(source)
    .calls.filter(([name]) => Object.hasOwn(SPACE_FUNCTIONS, name))
    .map(([name, type, args]) => ({ type, states: args.length > SPACE_FUNCTIONS[name] }))
}

/** The formulas in a template, to be read with the model. */
export const formulasIn = (template: string): string[] => [...template.matchAll(/\{([^{}]+)\}/g)].map(([, inner]) => /^(.*[^|])\|\s*\d\s*$/.exec(inner)?.[1] ?? inner)
