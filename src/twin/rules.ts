import { truthy } from './expression'
import type { RuleModel, TwinModel } from './model'
import type { Entity, TwinState } from './state'

/** Something a model's rule has found, for as long as it lasts. */
export interface Finding {
  /** Stable while the cause lasts. */
  id: string
  rule: RuleModel
  entity: Entity
  /** Clock minutes the cause was first seen at. */
  since: number
}

const RANK = { critical: 0, warning: 1, info: 2 } as const

/**
 * Watches a twin by its model's rules. A cause has to last as long as its rule says before anyone is told; one that
 * has been told of goes on until the rule's `until` says it is over, so a figure that hovers about its limit is one
 * finding and not twenty.
 */
export class Watch {
  /** When each cause that lasts was first seen, and whether it has been told of. */
  private seen = new Map<string, { since: number; told: boolean }>()
  private rules: readonly RuleModel[]
  constructor(model: TwinModel) {
    this.rules = model.rules ?? []
  }

  look(state: TwinState): Finding[] {
    const now = state.clock
    const out: Finding[] = []
    const lasting = new Set<string>()
    for (const rule of this.rules) {
      for (const entity of state.ofType(rule.type)) {
        if (!state.known(entity)) continue
        const id = `${rule.id}:${entity.id}`
        const was = this.seen.get(id)
        const holds = truthy(state.value(rule.when, entity)) || (!!was?.told && rule.until !== undefined && !truthy(state.value(rule.until, entity)))
        if (!holds) continue
        lasting.add(id)
        // A clock put back starts the wait again.
        const cause = was && was.since <= now ? was : { since: now, told: false }
        cause.told ||= now - cause.since >= (rule.for ?? 0)
        this.seen.set(id, cause)
        if (cause.told) out.push({ id, rule, entity, since: cause.since })
      }
    }
    for (const id of this.seen.keys()) if (!lasting.has(id)) this.seen.delete(id)
    return out.sort((a, b) => RANK[a.rule.severity] - RANK[b.rule.severity] || a.since - b.since || a.id.localeCompare(b.id))
  }

  reset() {
    this.seen.clear()
  }
  read(): Record<string, { since: number; told: boolean }> {
    return Object.fromEntries([...this.seen].map(([id, cause]) => [id, { ...cause }]))
  }
  write(seen: Record<string, { since: number; told: boolean }>) {
    this.seen = new Map(Object.entries(seen).map(([id, cause]) => [id, { ...cause }]))
  }
}
