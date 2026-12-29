import type { Domain } from './types'

export type * from './types'

let active: Domain | null = null
const listeners = new Set<(domain: Domain) => void>()

/** The business being shown. Set once at start-up, before anything asks. */
export function domain(): Domain {
  if (!active) throw new Error('no domain is active: call setDomain() first')
  return active
}

export const hasDomain = () => active !== null

export function setDomain(next: Domain) {
  active = next
  for (const listener of listeners) listener(next)
}

/** Runs now if a domain is active, and again whenever another becomes so. */
export function onDomain(listener: (domain: Domain) => void) {
  listeners.add(listener)
  if (active) listener(active)
}

/** The kind every domain calls its places by. */
export const SITE = 'site'
export const isSite = (ref: { kind: string } | null | undefined) => ref?.kind === SITE
export const hasPlace = (id: unknown): id is string => typeof id === 'string' && domain().places.includes(id)
