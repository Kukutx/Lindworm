import type { Ref, Status } from '../../domain'
import { getLang, t } from '../../i18n'
import { fmtNum, fmtPct } from '../../i18n/format'
import { fill, formulasIn, type Value } from '../../twin/expression'
import type { KpiModel, PropertyModel } from '../../twin/model'
import type { Entity, TwinEvent } from '../../twin/state'
import type { Twin } from './twin'

/** What the model says, in the reader's language and with their figures. */

/** A model's own word: by its translations, else by what the deployment gives for it, else as it is. */
export function say(twin: Twin, text: string): string {
  const own = twin.model.messages?.[getLang()]
  return own && Object.hasOwn(own, text) ? own[text] : t(text)
}

const NBSP = '\u00a0'
/** A number with so many decimals; one that rounds to nothing without the minus sign it had. */
const rounded = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals || 0
/** A figure with its unit: percent as the language writes it, anything else after the number. */
export function figure(value: number, decimals: number, unit?: string) {
  const n = rounded(value, decimals)
  return unit === '%' ? fmtPct(n, decimals) : `${fmtNum(n, decimals)}${unit ? `${NBSP}${unit}` : ''}`
}

const written = (twin: Twin) => (value: Value, decimals: number | undefined) =>
  value === null ? '—' : typeof value === 'number' ? figure(value, decimals ?? (Number.isInteger(value) ? 0 : 1)) : typeof value === 'boolean' ? (value ? t('Yes') : t('No')) : say(twin, value)

/** Words with formulas in them, filled in for one thing, for some places or for all of it. */
export const line = (twin: Twin, template: string, about: Entity | null, within?: readonly string[] | null) => fill(say(twin, template), twin.state.scope(about, within), written(twin))

/** The same, or null while a formula in it has nothing to go by. */
export const lineKnown = (twin: Twin, template: string, within: readonly string[] | null) => (formulasIn(template).every((formula) => twin.state.answers(formula, within)) ? line(twin, template, null, within) : null)

/** A property as its row writes it. */
export function valueText(twin: Twin, p: PropertyModel, value: Value): string {
  if (value === null || value === '') return '—'
  if (p.names && Object.hasOwn(p.names, String(value))) return say(twin, p.names[String(value)])
  if (typeof value === 'number') return figure(value, p.decimals ?? (Number.isInteger(value) ? 0 : 1), p.unit && say(twin, p.unit))
  if (typeof value === 'boolean') return value ? t('Yes') : t('No')
  return p.kind === 'ref' ? value : say(twin, value)
}

/** The state something is in, in words: no news of it comes before what was last known. */
export function statusOf(twin: Twin, entity: Entity): Status {
  if (!twin.state.known(entity) || twin.silentFor(entity) !== null) return { label: t('No data'), tone: 'grey' }
  const type = twin.model.types[entity.type]
  const name = twin.state.statusOf(entity)
  const state = name === null ? null : type.status!.states[name]
  return state ? { label: say(twin, state.label), tone: state.tone } : { label: say(twin, type.label), tone: 'grey' }
}

/** The line about what something is doing: the model's, else its state. */
export const doing = (twin: Twin, entity: Entity) => {
  if (!twin.state.known(entity)) return t('Nothing reported yet')
  const { line: template } = twin.model.types[entity.type]
  return template ? line(twin, template, entity) : statusOf(twin, entity).label
}

export const placeName = (twin: Twin, id: string | null) => (id === null ? '' : say(twin, twin.model.places.find((p) => p.id === id)?.name ?? id))

/** A KPI's figure for some places, or for all of them (null): its number, and as it is written. */
export function kpiOf(twin: Twin, kpi: KpiModel, places: readonly string[] | null) {
  const value = twin.state.answers(kpi.value, places) ? twin.value(kpi.value, null, places) : null
  return { value: typeof value === 'number' ? value : null, text: typeof value === 'number' ? kpiText(twin, kpi, value) : written(twin)(value, kpi.decimals) }
}
export const kpiText = (twin: Twin, kpi: KpiModel, value: number) => (kpi.percent ? fmtPct(value * 100, kpi.decimals ?? 0) : figure(value, kpi.decimals ?? 0, kpi.unit && say(twin, kpi.unit)))

/** What a line of the feed says: a model's line with the figures it had then, or a backend's words as they came. */
export function eventText(twin: Twin, event: TwinEvent) {
  const text = say(twin, event.text)
  return event.params ? text.replace(/\{([^{}]+)\}/g, (_, key: string) => (Object.hasOwn(event.params!, key) ? say(twin, event.params![key]) : '—')) : text
}

/** What a thing goes by: the property its type names for that, else its id. */
export function nameOf(twin: Twin, entity: Entity): string {
  const { title } = twin.model.types[entity.type]
  const own = title === undefined ? null : entity.properties[title]
  return typeof own === 'string' && own.trim() ? say(twin, own) : entity.id
}

export const refOf = (entity: Entity): Ref => ({ kind: entity.type, id: entity.id })
