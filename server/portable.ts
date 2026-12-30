/**
 * The core and the gateway for a program of one's own, in any runtime with the web's standard `fetch`, `Request` and
 * `Response`: Node, Deno, Bun, a worker. Nothing here reads a file, opens a port or knows a business; a deployment brings
 * its model, its connectors and whatever listens (docs/MODELS.md).
 *
 *   const { model } = readModel(JSON.parse(text))
 *   const gateway = createGateway({ model })
 *   const handler = createHandler({ api: null, twins: new Map([[model.id, createApi(() => gateway)]]), cors: parseCors('*') })
 *   Deno.serve((request, info) => handler(request, { address: info.remoteAddr.hostname }))
 */
export { compile, fill, type Formula, type Scope, type Value } from '../src/twin/expression.ts'
export { minutesUntil, trendOf } from '../src/twin/forecast.ts'
export { follow, type Feed, type Follower, type Link } from '../src/twin/follow.ts'
export { httpFeed } from '../src/twin/httpFeed.ts'
export { mapMessage, type Mapping } from '../src/twin/mapping.ts'
export { Memory } from '../src/twin/memory.ts'
export { readModel, type ReadModel, type TwinModel } from '../src/twin/model.ts'
export { entitiesOf, readDxf, readGeoJson, structuresOf, type Drawn, type Plan } from '../src/twin/plan.ts'
export type { EntityPatch, Report, TwinCommand, TwinMessage, TwinSnapshot } from '../src/twin/protocol.ts'
export { Recorder, type RecordingFile } from '../src/twin/recorder.ts'
export { compare } from '../src/twin/scenario.ts'
export { advance, carryOut, prime } from '../src/twin/simulate.ts'
export { TwinState, type Entity } from '../src/twin/state.ts'
export { createApi, type Api, type Caller } from './api.ts'
export { createHandler, parseCors, parseHosts } from './http.ts'
export type { PeopleSettings, Person } from './people.ts'
export { SOURCES, type Connector, type Source, type SourceEvents, type SourceKind } from './sources.ts'
export { createGateway, type Gateway, type GatewayOptions, type Journal } from './twin.ts'
