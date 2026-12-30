import { readPath, truthy } from './expression'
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
  /** What else it has a hold on, by the ties its rule names. */
  affects: readonly Entity[]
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
  /** What was told of for the first time when last looked at. */
  fresh: Finding[] = []
  constructor(model: TwinModel) {
    this.rules = model.rules ?? []
  }

  /** The things tied to `entity` by a path of `RuleModel.affects`. `ties`: who names whom, worked out once a look. */
  private tied(state: TwinState, entity: Entity, path: string, ties: Map<string, Map<string, Entity[]>>): readonly Entity[] {
    const { type, by } = readPath(path)
    if (by === null) {
      const to = state.entities.get(String(entity.properties[type] ?? ''))
      return to ? [to] : []
    }
    let named = ties.get(path)
    if (!named) {
      ties.set(path, (named = new Map()))
      for (const e of state.ofType(type)) {
        const to = String(e.properties[by] ?? '')
        const list = named.get(to)
        if (list) list.push(e)
        else named.set(to, [e])
      }
    }
    return named.get(entity.id) ?? []
  }

  look(state: TwinState): Finding[] {
    const now = state.clock
    this.fresh = []
    const out: Finding[] = []
    const lasting = new Set<string>()
    const ties = new Map<string, Map<string, Entity[]>>()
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
        const before = cause.told
        cause.told ||= now - cause.since >= (rule.for ?? 0)
        this.seen.set(id, cause)
        if (!cause.told) continue
        out.push({ id, rule, entity, since: cause.since, affects: (rule.affects ?? []).flatMap((path) => this.tied(state, entity, path, ties)) })
        if (!before) this.fresh.push(out[out.length - 1])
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
