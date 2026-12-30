import { SITE, domain, type Ref } from '../domain'
import type { HostApi } from '../embed/api'

/**
 * What a deployment adds to the cards: a section of its own under what the view says of a thing, with lines it
 * answers or something it draws. `components/ui/Sections.tsx` shows them, on every card of every domain.
 */
export interface CardSection {
  /** Its name; another one added under it takes its place. */
  id: string
  /** The kinds of thing it is for, `site` for the places; every kind where it is left out. */
  kinds?: readonly string[]
  /** Its heading, looked up in the language shown. */
  title?: string
  /** The lines to show about a thing, now or as a promise; none, and the section is not there. */
  rows?: (ref: Ref, api: HostApi) => unknown
  /** Seconds between one asking of `rows` and the next while the card is open. */
  every?: number
  /** Draws in an element of its own, and may answer with what to do when it goes: a function. */
  draw?: (element: HTMLElement, ref: Ref, api: HostApi) => unknown
}

/** One line of a section: a label and its value, which leads to a thing where `to` names one. */
export interface CardRow {
  label: string
  value: string
  to?: Ref
}

/** Seconds between askings where a section does not say, and the least it can ask for. */
const EVERY = 5
const SOONEST = 1

const sections = new Map<string, CardSection>()
const warn = (id: unknown, why: string) => console.warn(`[lindworm] the section ${JSON.stringify(id)} was left out: ${why}`)

export function addSection(section: CardSection) {
  const { id, kinds, rows, draw } = section ?? {}
  if (typeof id !== 'string' || !id) return warn(id, 'it needs an id')
  if (typeof rows !== 'function' && typeof draw !== 'function') return warn(id, 'it needs rows or draw, a function')
  if (kinds !== undefined) {
    const known = [...Object.keys(domain().kinds), SITE]
    const strange = Array.isArray(kinds) ? kinds.filter((kind) => !known.includes(kind)) : [kinds]
    if (strange.length) return warn(id, `there is no kind ${strange.map((kind) => JSON.stringify(kind)).join(', ')}; there are ${known.join(', ')}`)
  }
  sections.set(id, section)
}

/** The sections of a thing's card, in the order they were added. */
export const sectionsOf = (kind: string) => [...sections.values()].filter((section) => !section.kinds || section.kinds.includes(kind))

export const everyMs = ({ every }: CardSection) => (typeof every === 'number' && every > 0 ? Math.max(SOONEST, every) : EVERY) * 1000

/** The lines of an answer that can be shown: what is not one is passed over, as is a link to what is not there. */
export function readRows(answer: unknown): CardRow[] {
  if (!Array.isArray(answer)) return []
  return answer.flatMap((row) => {
    if (typeof row?.label !== 'string' || !['string', 'number'].includes(typeof row.value)) return []
    const to = typeof row.to?.kind === 'string' && typeof row.to.id === 'string' && domain().exists(row.to) ? { kind: row.to.kind, id: row.to.id } : undefined
    return [{ label: row.label, value: String(row.value), ...(to ? { to } : {}) }]
  })
}

const told = new Set<string>()

/** Says once on the console what went wrong in a section; the card goes on without it. */
export function sectionFailed({ id }: CardSection, error: unknown) {
  if (told.has(id)) return
  told.add(id)
  console.error(`[lindworm] the section "${id}" failed and is left out of the card`, error)
}
