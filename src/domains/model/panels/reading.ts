import type { Alert, ListTab, Status } from '../../../domain'
import { t } from '../../../i18n'
import { num } from '../../../twin/expression'
import type { TypeModel } from '../../../twin/model'
import type { Entity } from '../../../twin/state'
import { onScreen } from '../storeys'
import type { Twin } from '../twin'
import { lineKnown, say } from '../words'

/** What the panels read off a model and its state; `lists.tsx` and `details.tsx` draw it. */

/** Whether a type has a list: where its model does not say, one whose things have a state or a figure to show. */
export const listed = (type: TypeModel) => (type.list === undefined ? !!type.status || Object.values(type.properties ?? {}).some((p) => !p.hidden) : type.list !== false)

export const thingsIn = (twin: Twin, type: string, places: readonly string[]) => {
  const all = twin.state.ofType(type)
  // Of one building, what is on the storey shown.
  if (places.length === 1 && twin.levels.has(places[0])) return all.filter((e) => e.place === places[0] && onScreen(twin, e))
  return places.length === twin.model.places.length ? all : all.filter((e) => e.place !== null && places.includes(e.place))
}

/** The state a thing is in, by the name its type gives it; an empty one where nothing is known of it, or no longer. */
export const stateOf = (twin: Twin, e: Entity) => (twin.silentFor(e) === null ? (twin.state.statusOf(e) ?? '') : '')

/** The lists of some places: those of the types that stand there, or all of them where nothing does. */
export function tabsOf(twin: Twin, places: readonly string[]): ListTab[] {
  const tabs = Object.entries(twin.model.types)
    .filter(([, type]) => listed(type))
    .map(([key, type]) => ({ key, label: say(twin, type.plural ?? type.label), count: thingsIn(twin, key, places).length }))
  const filled = tabs.filter((tab) => tab.count)
  return filled.length ? filled : tabs
}

/** The columns of a type's list: the model's own choice, or its first figure with a scale. */
export const columnsOf = (type: TypeModel) => (type.list ? type.list.columns : Object.entries(type.properties ?? {}).filter(([, p]) => !p.hidden && p.max !== undefined).map(([key]) => key).slice(0, 1))

/** Where a figure lies on its scale, 0 to 1. */
export function share(type: TypeModel, key: string, value: number) {
  const { min = 0, max = 1 } = type.properties![key]
  return max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0
}

export const accentOf = (twin: Twin, place: string) => twin.model.places.find((p) => p.id === place)?.accent ?? '#2f5cea'

/** How a place stands, by what is found in it. */
export function placeStatus(twin: Twin, alerts: readonly Alert[], place: string | null): Status {
  if (twin.link === 'offline' || twin.link === 'connecting') return { label: t('Status unknown'), tone: 'grey' }
  if (![...twin.state.entities.values()].some((e) => twin.state.known(e) && (place === null || e.place === place))) return { label: t('No data'), tone: 'grey' }
  const own = alerts.filter((a) => place === null || a.siteId === place)
  if (own.some((a) => a.severity === 'critical')) return { label: t('Action needed'), tone: 'red' }
  if (own.some((a) => a.severity === 'warning')) return { label: t('Needs attention'), tone: 'amber' }
  // Where nothing reports and nothing goes on, nothing can be said to run well.
  // Nor where only some figures of it are read off public interfaces.
  if (twin.state.told) return { label: t('Open data'), tone: 'blue' }
  return twin.still && !twin.live ? { label: t('Static data'), tone: 'grey' } : { label: t('Operational'), tone: 'green' }
}

/** The one figure of a place's plate, 0 to 100; undefined where it has none. */
export function measureOf(twin: Twin, id: string): number | undefined {
  const { measure } = twin.model.places.find((p) => p.id === id)!
  if (!measure || !twin.state.answers(measure.value, [id])) return undefined
  return Math.min(100, Math.max(0, num(twin.value(measure.value, null, [id]))))
}

/** The line under a place's name on its plate; what stands there, while the line has nothing to go by. */
export function lineOf(twin: Twin, id: string, otherwise: string): string {
  const { line: template } = twin.model.places.find((p) => p.id === id)!
  return (template && lineKnown(twin, template, [id])) || otherwise
}
