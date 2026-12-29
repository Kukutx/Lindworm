import type { Value } from './expression'

/**
 * What a backend of a modelled twin and the view say to each other: contract version 2, the same for every model.
 *
 *   GET  {base}/snapshot    → TwinSnapshot       everything as it stands
 *   GET  {base}/stream      → SSE of TwinMessage one JSON message per `data:` line, numbered
 *   POST {base}/commands    ← TwinCommand        → { ok: true } or { ok: false, reason }
 *   POST {base}/telemetry   ← EntityPatch | EntityPatch[]   (the gateway's own way in, `server/twin.ts`)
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
}

export interface EntityPatch {
  id: string
  /** Needed for one the model does not list. */
  type?: string
  place?: string | null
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
}

export type TwinMessage = { type: 'entity'; entity: EntityPatch } | { type: 'gone'; id: string } | { type: 'event'; event: TwinEventReport } | { type: 'clock'; clock: number }

export interface TwinSnapshot {
  version: typeof TWIN_API_VERSION
  /** The last message already in it. */
  seq: number
  /** Minutes since midnight, where the twin is. */
  clock: number
  entities: EntityPatch[]
  events: TwinEventReport[]
}

export interface TwinCommand {
  type: 'command'
  entity: string
  command: string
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
  if (value.at !== undefined && !finite(value.at)) return '"at" is a time in ms'
  if (value.properties !== undefined) {
    if (!isObject(value.properties)) return '"properties" is an object'
    for (const [key, v] of Object.entries(value.properties)) if (!isValue(v) || (typeof v === 'string' && v.length > 500)) return `"properties.${key}" is a number, a text, true, false or null`
  }
  if (value.pose !== undefined) {
    if (!isObject(value.pose) || !finite(value.pose.x) || !finite(value.pose.z)) return '"pose" needs x and z in metres'
    for (const key of ['y', 'heading']) if (value.pose[key] !== undefined && !finite(value.pose[key])) return `"pose.${key}" is a number`
  }
  return null
}
