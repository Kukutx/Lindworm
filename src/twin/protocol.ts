import type { Value } from './expression'

/**
 * What a backend of a modelled twin and the view say to each other: contract version 2, the same for every model.
 *
 *   GET  {base}/snapshot    → TwinSnapshot       everything as it stands
 *   GET  {base}/stream      → SSE of TwinMessage one JSON message per `data:` line, numbered
 *   POST {base}/commands    ← TwinCommand        → { ok: true } or { ok: false, reason }
 *   POST {base}/telemetry   ← Report | Report[]  the gateway's own way in (`server/twin.ts`)
 *   GET  {base}/history     → RecordingFile      what the gateway has kept
 *
 * A thing is told of by what has changed: properties and a pose left out stay as they were, so a sensor that knows one
 * figure sends that figure. The same message twice changes nothing.
 */
export const TWIN_API_VERSION = 'v2'

/** Where something is: metres from its place's origin; `heading` in degrees, 0 facing +z and 90 facing +x. */
export interface PoseReport {
  x: number
  z: number
  y?: number
  heading?: number
  /** Metres a minute. Worked out from the positions where it is left out, and the heading with it. */
  pace?: number
  /** Metres the position may be off: 0.3 unless said. A way no longer than that is not taken for one. */
  within?: number
}

export interface EntityPatch {
  id: string
  /** Needed for one the model does not list. */
  type?: string
  place?: string | null
  /** The storey, by the id its place gives it. */
  floor?: string | null
  properties?: Record<string, Value>
  pose?: PoseReport
  /** When it was measured, in ms since 1970. */
  at?: number
}

export interface TwinEventReport {
  at?: number
  text: string
  tone?: 'green' | 'blue' | 'amber' | 'red'
  entity?: string
  /** What stands in the text's braces, for one that is the model's own line: it can then be said in another language. */
  params?: Record<string, string>
}

export type TwinMessage = { type: 'entity'; entity: EntityPatch } | { type: 'gone'; id: string } | { type: 'event'; event: TwinEventReport } | { type: 'clock'; clock: number }

export interface TwinSnapshot {
  version: typeof TWIN_API_VERSION
  /** The last message already in it. */
  seq: number
  /** Minutes since midnight, where the twin is. */
  clock: number
  entities: EntityPatch[]
  /**
   * Things the model lists that are there no longer. One that is in neither list has only not been heard of yet, and a
   * view shows it with no data.
   */
  gone?: string[]
  events: TwinEventReport[]
  /**
   * What the model's rules have been watching, by rule and thing (`Finding.id`): for how many minutes, and whether it has been
   * told of. A view that opens now would otherwise begin to count, and a cause that has to last for hours would be news then.
   */
  watch?: Record<string, { minutes: number; told: boolean }>
  /**
   * The commands whoever asked may give, by the type of thing: a view offers no others. Left out by a backend that does not
   * tell people apart.
   */
  may?: Record<string, string[]>
}

export interface TwinCommand {
  type: 'command'
  entity: string
  command: string
  /** What it has to be told, by the names the model gives (`CommandModel.inputs`). */
  inputs?: Record<string, Value>
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isValue = (v: unknown): v is Value => v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))
const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** What is wrong with a patch from outside, or null. A text longer than 500 characters is no reading. */
export function patchProblem(value: unknown): string | null {
  if (!isObject(value)) return 'expected an object'
  if (typeof value.id !== 'string' || !value.id || value.id.length > 80) return '"id" is required'
  if (value.type !== undefined && typeof value.type !== 'string') return '"type" is a text'
  if (value.place !== undefined && value.place !== null && typeof value.place !== 'string') return '"place" is a text'
  if (value.floor !== undefined && value.floor !== null && typeof value.floor !== 'string') return '"floor" is a text'
  if (value.at !== undefined && !finite(value.at)) return '"at" is a time in ms'
  if (value.properties !== undefined) {
    if (!isObject(value.properties)) return '"properties" is an object'
    for (const [key, v] of Object.entries(value.properties)) if (!isValue(v) || (typeof v === 'string' && v.length > 500)) return `"properties.${key}" is a number, a text, true, false or null`
  }
  if (value.pose !== undefined) {
    if (!isObject(value.pose) || !finite(value.pose.x) || !finite(value.pose.z)) return '"pose" needs x and z in metres'
    for (const key of ['y', 'heading']) if (value.pose[key] !== undefined && !finite(value.pose[key])) return `"pose.${key}" is a number`
    for (const key of ['pace', 'within']) if (value.pose[key] !== undefined && !(finite(value.pose[key]) && (value.pose[key] as number) >= 0)) return `"pose.${key}" is a number, 0 or more`
  }
  return null
}

/** What the gateway is told: a patch of one thing, that one is gone, or a line for the feed. */
export type Report = EntityPatch | { type: 'gone'; id: string } | { type: 'event'; event: TwinEventReport }

export const isGone = (r: Report): r is { type: 'gone'; id: string } => r.type === 'gone'
export const isEvent = (r: Report): r is { type: 'event'; event: TwinEventReport } => r.type === 'event' && 'event' in r

/** What is wrong with a report from outside, or null. */
export function reportProblem(value: unknown): string | null {
  if (!isObject(value)) return 'expected an object'
  if (value.type === 'event' && 'event' in value) {
    const { event } = value
    if (!isObject(event) || typeof event.text !== 'string' || !event.text.trim() || event.text.length > 300) return '"event.text" is a line of at most 300 characters'
    if (event.tone !== undefined && !['green', 'blue', 'amber', 'red'].includes(event.tone as string)) return '"event.tone" is green, blue, amber or red'
    if (event.entity !== undefined && typeof event.entity !== 'string') return '"event.entity" is an id'
    if (event.at !== undefined && !finite(event.at)) return '"event.at" is minutes since midnight'
    return null
  }
  return patchProblem(value)
}
