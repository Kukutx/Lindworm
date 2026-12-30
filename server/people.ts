/**
 * Who may give which command. The gateway signs nobody in: a proxy before it does, and says in a header who asks. This reads
 * that header, believes it only from the proxy, and holds each command to the list of those who may give it.
 */
export interface PeopleSettings {
  /** The header the proxy names the person in, such as `X-Forwarded-User` or `X-Forwarded-Email`. */
  header: string
  /** The header with the groups they are in. */
  groups?: string
  /** What stands between two groups there: a comma, unless said. */
  separator?: string
  /**
   * Who may give a command, by its name (`restart`), or by the type and the name where two types have one of the same name
   * (`pump.restart`); `*` for every command that is not named. Each a list of people, `group:operators` for a group, and `*` for
   * whoever is signed in. What is in no list may be given by nobody.
   */
  may: Record<string, string[]>
}

/** What is asked of a model here: which types have which commands. */
type Model = { types: Record<string, { commands?: Record<string, unknown> }> }

/** Who asks, as the proxy said. */
export interface Person {
  name: string
  groups: string[]
}

const GROUP = 'group:'
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** What a header may be called. */
const HEADER = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/
/** Headers that say something else than who asks, or that hold a secret, which would come to stand in the log as a name. */
const TAKEN = new Set(['x-lindworm-proxy', 'authorization', 'proxy-authorization', 'cookie', 'host', 'origin', 'x-forwarded-host', 'x-forwarded-for', 'user-agent', 'content-type'])
const names = (v: unknown): v is string => typeof v === 'string' && HEADER.test(v) && !TAKEN.has(v.toLowerCase())

/** The words of a command that may be named, as `may` names them. */
const namesIn = (model: Model) => new Set(Object.entries(model.types).flatMap(([type, { commands = {} }]) => Object.keys(commands).flatMap((name) => [name, `${type}.${name}`])))

/** Whether an entry of a list could ever fit somebody: the names are compared as they are, with no spaces round them and no patterns. */
function fits(who: unknown): boolean {
  if (typeof who !== 'string') return false
  const name = who.startsWith(GROUP) ? who.slice(GROUP.length) : who
  return who === '*' || (name !== '' && name === bare(name) && !name.includes('*'))
}

/** What is wrong with the setting, each with where; `model` where it is known by then. */
export function peopleProblems(value: unknown, model?: Model): string[] {
  if (!isObject(value)) return ['people: expected "header" and "may"']
  const out: string[] = []
  for (const key of Object.keys(value)) if (!['header', 'groups', 'separator', 'may'].includes(key)) out.push(`people.${key}: there is no such setting`)
  if (!names(value.header)) out.push('people.header: expected the name of the header the proxy names the person in')
  if (value.groups !== undefined && (!names(value.groups) || value.groups.toLowerCase() === String(value.header).toLowerCase())) out.push('people.groups: expected the name of the header the proxy names the groups in, another than that of the person')
  if (value.separator !== undefined && (typeof value.separator !== 'string' || value.separator.length !== 1)) out.push('people.separator: expected one character')
  if (!isObject(value.may)) return [...out, 'people.may: expected the commands by name, each with a list of who may give it']
  const known = model && namesIn(model)
  for (const [command, who] of Object.entries(value.may)) {
    const where = `people.may.${command}`
    if (known && command !== '*' && !known.has(command)) out.push(`${where}: the model has no such command`)
    if (!Array.isArray(who) || !who.every(fits)) out.push(`${where}: expected a list of people, of "group:name" and of "*"`)
    // A list that can never fit would leave an operator wondering at the refusals.
    else if (value.groups === undefined && who.some((w: string) => w.startsWith(GROUP))) out.push(`${where}: names a group, and "people.groups" does not say which header has them`)
  }
  return out
}

/** Text from outside as it can be shown in a log: quoted, cut to 100 characters (and said so), and nothing but printable ASCII. */
export function quoted(text: string): string {
  // JSON escapes only the C0 controls; a terminal may also act on C1 controls and the like.
  const safe = JSON.stringify(text.slice(0, 100)).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return text.length > 100 ? `${safe} (the first 100 of its ${text.length} characters)` : safe
}

/** Without the spaces round it, and only those: another kind of space is part of a name, and makes it another's. */
const bare = (text: string) => text.replace(/^[ \t]+|[ \t]+$/g, '')

/** A header's text. Its bytes arrive one a letter, and a name with an accent is most likely UTF-8. */
function text(value: string | null): string {
  if (value === null || !/[\x80-\xff]/.test(value)) return bare(value ?? '')
  try {
    return bare(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(value, (c) => c.charCodeAt(0))))
  } catch {
    return bare(value)
  }
}

/** Who a request says is asking, or null where it names nobody. Whether it may be believed is for the caller to know. */
export function personOf(headers: Headers, { header, groups, separator = ',' }: PeopleSettings): Person | null {
  const name = text(headers.get(header))
  if (!name) return null
  return { name, groups: groups === undefined ? [] : text(headers.get(groups)).split(separator).map(bare).filter(Boolean) }
}

/** Whether this person may give things of a type this command. */
export function mayGive({ may }: PeopleSettings, person: Person | null, type: string, command: string): boolean {
  if (!person) return false
  const list = [`${type}.${command}`, command, '*'].find((key) => Object.hasOwn(may, key))
  return list !== undefined && may[list].some((who) => who === '*' || (who.startsWith(GROUP) ? person.groups.includes(who.slice(GROUP.length)) : who === person.name))
}

/** The commands this person may give, by the type of thing. */
export const givenTo = (settings: PeopleSettings, person: Person | null, model: Model): Record<string, string[]> =>
  Object.fromEntries(Object.entries(model.types).flatMap(([type, { commands }]) => (commands ? [[type, Object.keys(commands).filter((name) => mayGive(settings, person, type, name))]] : [])))
