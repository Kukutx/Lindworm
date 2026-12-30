import { CARRIERS } from '../data/catalog'
import { SITES, SITE_ORDER } from '../data/sites'
import type { Hit as DomainHit } from '../../../domain'
import type { EntityKind, EntityRef } from '../types'
import { bayName, productName } from './wording'
import { world } from './world'

export interface Hit extends DomainHit {
  ref: EntityRef
}

/**
 * Finds things in the world by any text that identifies them: an id, a site
 * name, a carrier, a driver, a shipment number, a product. Used by the search
 * box and, through the host API, by anything that needs to turn words into a
 * reference it can select.
 */
export function searchWorld(query: string, limit = 7, kind?: EntityKind): Hit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const hits: Hit[] = []
  const add = (ref: EntityRef, code: string, text: string, also = '') => {
    if (kind && ref.kind !== kind) return
    if (`${code} ${text} ${also}`.toLowerCase().includes(needle)) hits.push({ ref, code, text })
  }
  for (const id of SITE_ORDER) add({ kind: 'site', id }, id, SITES[id].name)
  for (const tr of world.trucks) {
    if (tr.phase === 'scheduled') continue
    add({ kind: 'truck', id: tr.id }, tr.id, `${CARRIERS[tr.carrier].name} · ${tr.driver} · #${tr.shipmentId}`)
  }
  for (const d of world.docks) add({ kind: 'dock', id: d.id }, bayName(d.label), d.siteId, d.label)
  for (const f of world.forklifts) add({ kind: 'forklift', id: f.id }, f.id, `${f.operator} · ${f.siteId}`)
  for (const p of world.pallets) add({ kind: 'pallet', id: p.id }, p.id, `${productName(p.product)} · ${p.siteId}`)
  for (const c of world.containers) add({ kind: 'container', id: c.id }, c.id, `${c.line} · ${c.siteId}`)
  return hits.slice(0, limit)
}
