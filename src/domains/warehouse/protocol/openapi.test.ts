import { describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { CARRIERS, PRODUCTS } from '../data/catalog'
import { SITE_ORDER } from '../data/sites'

// The published description of the API, checked against the code it describes.
const [source] = Object.values(import.meta.glob<string>('../../../../docs/openapi.yaml', { query: '?raw', import: 'default', eager: true }))

interface Schema {
  type?: string | string[]
  enum?: string[]
  required?: string[]
  properties?: Record<string, Schema>
  items?: Schema
  $ref?: string
  oneOf?: Schema[]
}

describe('docs/openapi.yaml', () => {
  const doc = parse(source) as { openapi: string; paths: Record<string, Record<string, { responses: Record<string, unknown> }>>; components: { schemas: Record<string, Schema> } }
  const schemas = doc.components.schemas
  const sorted = (list: readonly string[] | undefined) => [...(list ?? [])].sort()

  it('parses, and describes the four routes of the contract', () => {
    expect(doc.openapi).toMatch(/^3\.1/)
    for (const path of ['/api/v1/snapshot', '/api/v1/stream', '/api/v1/health']) expect(doc.paths[path]?.get, path).toBeDefined()
    expect(doc.paths['/api/v1/commands']?.post).toBeDefined()
  })

  it('answers a command with the status codes the server really uses', () => {
    const responses = Object.keys(doc.paths['/api/v1/commands'].post.responses)
    for (const code of ['200', '400', '403', '404', '409', '413', '415']) expect(responses, code).toContain(code)
  })

  it('lists the same identifiers and states as the code', () => {
    expect(sorted(schemas.SiteId.enum)).toEqual(sorted(SITE_ORDER))
    expect(sorted(schemas.CarrierId.enum)).toEqual(sorted(Object.keys(CARRIERS)))
    expect(sorted(schemas.ProductKey.enum)).toEqual(sorted(Object.keys(PRODUCTS)))
    expect(sorted(schemas.TruckStatus.enum)).toEqual(sorted(['enroute', 'gate', 'docking', 'docked', 'departed']))
    expect(sorted(schemas.RejectReason.enum)).toEqual(sorted(['not_found', 'invalid_state', 'invalid', 'forbidden', 'network']))
  })

  it('resolves every reference', () => {
    const refs = [...source.matchAll(/\$ref:\s*'?#\/components\/schemas\/(\w+)'?/g)].map((m) => m[1])
    expect(refs.length).toBeGreaterThan(20)
    expect(refs.filter((name) => !(name in schemas))).toEqual([])
  })

  it('requires nothing of a snapshot that the reference backend does not send', async () => {
    vi.resetModules()
    const { createMockBackend } = await import('../backend/mockBackend')
    const backend = createMockBackend()
    for (let i = 0; i < 300; i++) backend.step(0.1)
    const snapshot = JSON.parse(JSON.stringify(backend.snapshot())) as Record<string, unknown>

    const resolve = (s: Schema): Schema => (s.$ref ? schemas[s.$ref.split('/').pop()!] : s)
    /** Walks a value against a schema and reports every required field that is missing. */
    const missing = (value: unknown, schema: Schema, at: string): string[] => {
      const s = resolve(schema)
      if (Array.isArray(value)) return s.items ? value.slice(0, 3).flatMap((item, i) => missing(item, s.items!, `${at}[${i}]`)) : []
      if (!value || typeof value !== 'object') return []
      const record = value as Record<string, unknown>
      const here = (s.required ?? []).filter((key) => record[key] === undefined).map((key) => `${at}.${key}`)
      return [...here, ...Object.entries(s.properties ?? {}).flatMap(([key, child]) => (record[key] === undefined ? [] : missing(record[key], child, `${at}.${key}`)))]
    }
    expect(missing(snapshot, schemas.Snapshot, 'snapshot')).toEqual([])
    // And the other way round: the top level sends nothing the description leaves out.
    expect(Object.keys(snapshot).filter((key) => !(key in (schemas.Snapshot.properties ?? {})))).toEqual([])
  })
})
