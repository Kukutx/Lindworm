# Integration guide

Lindworm is built to be a module of something larger. There are three ways to connect it to that something,
and they are independent of each other.

- [Part A](#part-a-backend-contract) is for a team that owns operational data and wants the view to show it:
  the backend contract.
- [Part B](#part-b-embedding) is for a team that owns a product and wants the view inside it: configuration,
  the embedding SDK, the host API and its tools for an assistant.
- [Part C](#part-c-use-it-from-an-mcp-client) is for an assistant that has no view at all: an MCP server over
  the same backend contract.

The types quoted here are in `src/domains/warehouse/protocol/contract.ts` (Part A), `src/app/config.ts`, `src/embed/api.ts`,
`src/embed/toolSpec.ts` and `sdk/index.ts` (Part B), and `server/mcpWarehouse.ts` and `server/mcpTwin.ts` (Part C). When this document and
the code disagree, the code is right. What a deployment can add of its own (carriers, products, languages,
alert rules, tools) is in [EXTENDING.md](EXTENDING.md).

## Part A: backend contract

This part is the warehouse's contract, version 1. A business described by a model file has a contract of its own,
version 2, the same for every model, and a gateway that speaks it for you: see
[MODELS.md](MODELS.md#connect-it-to-real-systems).

### The idea

The backend owns *business state*: which truck is booked on which dock, how far its loading has got, whether
a bay is closed, which forklift is assigned to which truck. It does not need to know where anything is in
the yard. The client owns the choreography and animates vehicles along its own routes until the picture
matches what was reported. A backend that does know where its vehicles are, from telematics or an indoor
positioning system, may say so, and they are then drawn where it says.

Four rules follow from that.

1. **Business state first.** Positions are optional: a truck or forklift reported with a `position` is drawn there;
   one without is animated.
2. **Whole entities.** Every message carries the full current state of one truck, dock, forklift, charger or
   site, never a field-level diff. A repeated, late or coalesced message is harmless.
3. **Commands are requests.** The client changes nothing locally. The answer says whether the request was
   accepted; the change itself arrives on the stream.
4. **Events are a code plus parameters**, not prose. The client words them in the operator's language.

Times are minutes since local midnight at the site (09:40 is `580`) and may be fractional.

### Endpoints

All paths are under one base, `/api/v1` by default. A machine-readable description is in
[openapi.yaml](openapi.yaml); `src/domains/warehouse/protocol/openapi.test.ts` checks it against the code.

| Method and path | Purpose | Response |
| --- | --- | --- |
| `GET /api/v1/snapshot` | Full state, taken on connect and after every reconnect | `200` with a `Snapshot` |
| `GET /api/v1/stream` | Changes as they happen | `200`, `text/event-stream`, one `Sequenced` message per `data:` line |
| `POST /api/v1/commands` | An operator action | `200`, `400`, `403`, `404`, `409`, `413` or `415` with a `CommandResult` |
| `GET /api/v1/health` | Liveness, for a load balancer or a script | `200` with `{ ok, clients, seq }` |

`health` is a convenience of the reference server; the client never calls it. The reference server also has
`POST /api/v1/debug/drop`, which closes every open stream so that reconnection can be exercised. It is not
part of the contract.

### Snapshot

```ts
interface Snapshot {
  version: 'v1'
  seq: number          // sequence number of the last stream message already reflected in this snapshot
  clock: number        // minutes since midnight
  sites: SiteState[]
  docks: DockState[]
  chargers: ChargerState[]
  forklifts: ForkliftState[]
  trucks: TruckState[] // every visit that has not departed
  events: EventState[] // most recent first
}
```

A fragment, with the values the reference backend starts from (arrays shortened):

```json
{
  "version": "v1",
  "seq": 0,
  "clock": 580,
  "sites": [
    {
      "id": "WH-01",
      "stock": 1412,
      "capacity": 1800,
      "outboundToday": 23,
      "putAwaysToday": 15,
      "onTime": 96.6,
      "inventory": [
        { "product": "cardboard", "units": 1906, "status": "In Stock" },
        { "product": "helmet", "units": 212, "status": "Low Stock" }
      ]
    }
  ],
  "docks": [{ "id": "WH-01:Bay 1", "closed": false, "trucksToday": 6 }],
  "chargers": [{ "id": "WH-01:C1", "sessionsToday": 7, "energyToday": 31.4 }],
  "forklifts": [
    { "id": "FL-01", "battery": 75, "movesToday": 28, "status": "working", "truckId": "TRK-2051", "operator": "Sam Haddad", "siteId": "WH-01" }
  ],
  "trucks": [
    {
      "id": "TRK-2051",
      "siteId": "WH-01",
      "dockId": "WH-01:Bay 1",
      "carrier": "lindworm",
      "driver": "Maya Reyes",
      "plate": "KTR-4410",
      "flow": "outbound",
      "status": "docked",
      "held": false,
      "palletsDone": 2,
      "palletsTotal": 6,
      "capacity": 7,
      "shipment": {
        "id": "SHP-78442",
        "customer": "Northwind Supply",
        "destination": "Philadelphia, PA",
        "confirmedAt": 412,
        "pickedAt": 503,
        "loadedAt": 551,
        "transitAt": 572
      }
    }
  ],
  "events": [
    {
      "id": 6,
      "at": 579,
      "code": "truck.inbound",
      "params": { "truck": "TRK-2287", "carrier": "bluepeak", "site": "WH-01", "dock": "Bay 2" },
      "tone": "blue",
      "ref": { "kind": "truck", "id": "TRK-2287" }
    }
  ]
}
```

The counters (`trucksToday`, `sessionsToday`, `energyToday`) and the shipment times above are illustrative.

Field notes:

| Field | Meaning |
| --- | --- |
| `TruckState.status` | `enroute`, `gate`, `docking`, `docked`, `departed`. `departed` is terminal: it is sent once on the stream so the client can play the drive-off, and a departed visit is left out of snapshots |
| `TruckState.dockId` | The bay this visit is booked on. One live visit per dock at a time |
| `TruckState.flow` | `inbound` trucks are unloaded at the site, `outbound` trucks are loaded |
| `TruckState.held` | Held at the gate by an operator |
| `TruckState.etaMinutes` | Optional, minutes until the gate while `enroute`, which places a truck along its approach; minutes until the work on it is done while `docked`, which the view then shows in place of its own estimate |
| `TruckState.plannedAt` | Optional: when it is due at the gate by the plan, in minutes since midnight. The view then says how late or early the truck is, and raises an alert for one on the road that is expected 15 minutes late or more. How late it is comes from `etaMinutes`, never from the view's own animation; without `etaMinutes` only a truck already past its time counts as late |
| `TruckState.arrivedAt` | Optional: when it got to the gate, in minutes since midnight. Keep sending it for the rest of the visit: without it, nothing is said of how late the truck was once it is there |
| `TruckState.delayReason` | Optional: why it is late. `traffic`, `weather`, `breakdown`, `customs`, `loading` and `earlier_stop` are shown in the reader's language, any other text as it is |
| `TruckState.position`, `ForkliftState.position` | Optional: `{ x, z, heading? }`, in metres from the middle of the site's block, `x` to the right along the dock wall and `z` out of the doors into the yard. `heading` is in degrees, 0 pointing out of the doors and 90 to the right; without it, it is taken from the movement. The vehicle glides from one report to the next. As every message is the whole entity, one without a `position` says it is no longer known |
| `ForkliftState.status` | `charging`, `working` or `resting` (sent by an operator to charge until full) |
| `ForkliftState.truckId` | The truck it serves while `working`, otherwise `null`. The client treats this as the assignment |
| `ForkliftState.siteId` | Optional: the site it works at. The view knows its own layout and does not need it; a one-site `get_yard_overview` uses it to list that site's idle forklifts, and without it leaves idle forklifts out |
| `SiteState.onTime` | On-time delivery over the last 30 days, percent. The contract carries no trends: the change shown beside a KPI is what the view saw move |
| `EventState.id` | Monotonically increasing; the client de-duplicates on it and keeps the 40 most recent |
| `EventState.ref` | What the entry is about; clicking the entry selects it |

### Identifiers

Ids are stable strings chosen by the backend, with one constraint for now: site, dock, forklift and charger
ids must match the layout the client is configured with (the built-in sites or the deployment's own, see
[what the contract does not cover](#what-the-contract-does-not-cover-yet)). A message about an id the client
does not know is ignored.

| Entity | Form used by the client's layout | Example |
| --- | --- | --- |
| Site | `WH-01` to `WH-05`, or the id the deployment gave a [site of its own](#sites) | `WH-03` |
| Dock | `<site>:<bay label>` | `WH-01:Bay 1`, `WH-04:Out 2` |
| Charger | `<site>:C<n>` | `WH-02:C3` |
| Forklift | `FL-<nn>`, numbered across sites in order | `FL-07` |
| Truck, shipment | Free; the backend's own | `TRK-2148`, `SHP-78448` |

`carrier` and `product` are open strings. The view draws the ones in its catalogue: the built-in carriers
(`lindworm`, `nordline`, `cargoviva`, `bluepeak`) and products in `src/domains/warehouse/data/catalog.ts`, plus any that the
deployment has added through `catalog` in its config file, which needs no rebuild (see
[EXTENDING.md](EXTENDING.md#carriers-and-products)). The view does not fail on anything still unknown: a
truck with an unknown carrier is drawn in the first carrier's livery, an inventory line with an unknown
product is left out of the list, and each is reported once on the browser console (`src/domains/warehouse/sim/remote.ts`).

### Stream messages

The stream is server-sent events. Each event is one JSON message on a `data:` line.

```ts
type Message =
  | { type: 'clock'; clock: number }
  | { type: 'truck'; truck: TruckState }
  | { type: 'dock'; dock: DockState }
  | { type: 'forklift'; forklift: ForkliftState }
  | { type: 'charger'; charger: ChargerState }
  | { type: 'site'; site: SiteState }
  | { type: 'event'; event: EventState }

type Sequenced = Message & { seq: number }
```

As it looks on the wire from the reference server:

```
retry: 2000
: connected

data: {"type":"clock","clock":584.01,"seq":118}

data: {"type":"forklift","forklift":{"id":"FL-01","battery":74,"movesToday":29,"status":"working","truckId":"TRK-2051","operator":"Sam Haddad"},"seq":119}

data: {"type":"truck","truck":{"id":"TRK-2051","siteId":"WH-01","dockId":"WH-01:Bay 1","carrier":"lindworm","driver":"Maya Reyes","plate":"KTR-4410","flow":"outbound","status":"docked","held":false,"palletsDone":3,"palletsTotal":6,"capacity":7,"shipment":{"id":"SHP-78442","customer":"Northwind Supply","destination":"Philadelphia, PA","confirmedAt":412,"pickedAt":503,"loadedAt":551,"transitAt":572}},"seq":120}

: keep-alive
```

The sequence numbers and values in this example are illustrative.

Lines that start with a colon are comments. The reference server sends one every 15 seconds so that proxies
do not close a quiet stream, and `retry: 2000` asks the browser to reconnect after two seconds. It publishes
at most every 250 ms, sends a `clock` message once per simulated minute, and sends an entity only when its
state has actually changed.

### Sequencing, idempotency and reconnection

- `seq` increases by one per message on the stream. `Snapshot.seq` is the sequence number of the last message
  the snapshot already reflects.
- The client subscribes first and then loads a snapshot. Messages that arrive while the snapshot is loading
  are held back. Once the snapshot is applied, held messages with `seq` greater than `snapshot.seq` are
  replayed and the rest are dropped. After that any message with `seq` at or below the last one applied is
  ignored, so delivering a message twice is safe.
- Every time the stream opens, including after a dropped connection, the client takes a fresh snapshot.
  Messages missed while offline are not requested again; the snapshot replaces them. The stream therefore
  needs no replay buffer and no `Last-Event-ID` support.
- Only the answer to the latest snapshot request is applied. A snapshot that arrives after a newer one was
  asked for, or after the stream went down again, is dropped. Each request starts with nothing held back, so
  messages from before a backend restart (whose numbering starts again) are never replayed over the new state.
  At most 5,000 messages are held back while a snapshot loads; past that the snapshot is asked for again.
- A snapshot that fails while the stream stays up is asked for again after 1 s, then 2 s, 4 s and so on, up
  to 30 s.
- Sequence numbers only need to be consistent between a snapshot and the stream that follows it, because the
  client resets its position from each snapshot.
- While the link is down the status chip shows Offline and an alert is raised. The yard keeps animating from
  the last known state.

### Commands

```ts
type Command =
  | { type: 'dock.setClosed'; dockId: string; closed: boolean }
  | { type: 'truck.setHeld'; truckId: string; held: boolean }
  | { type: 'truck.departNow'; truckId: string }
  | { type: 'forklift.setResting'; forkliftId: string; resting: boolean }

type RejectReason = 'not_found' | 'invalid_state' | 'invalid' | 'forbidden' | 'network'
type CommandResult = { ok: true } | { ok: false; reason: RejectReason }
```

`ok: true` means accepted, not done. The response body is a `CommandResult` in every case:

| HTTP status | Body | Meaning |
| --- | --- | --- |
| `200` | `{ "ok": true }` | Accepted. The change will arrive on the stream |
| `400` | `{ "ok": false, "reason": "invalid" }` | The request is malformed: not JSON, an unknown `type`, or a field that is missing or of the wrong type (the id included: this is checked before anything is looked up) |
| `403` | `{ "ok": false, "reason": "forbidden" }` | Whoever asked is not allowed to do this, by the backend's own access rules |
| `404` | `{ "ok": false, "reason": "not_found" }` | The dock, truck or forklift does not exist, or no longer does |
| `409` | `{ "ok": false, "reason": "invalid_state" }` | It exists, but the action does not apply right now |

The reference backend has no access rules. It answers `403` only to a browser request sent from a page on
another origin that `CORS_ORIGIN` does not name (see below). The status and the reason exist so that a real
backend can refuse a command and have the view show it as a refusal ("You are not allowed to do that here")
instead of a broken link. A view that was set up read-only answers its own callers with `forbidden` too,
without sending anything; see [read-only mode](#read-only-mode).

`network` is never sent by a server. The client produces it when the request did not get an answer within
ten seconds, and it treats any status other than the five above as that case. The reference server also answers `413` to a body
over 16 KiB (counted in bytes; it stops reading and closes the connection), `415` to a body that is not sent
as `application/json`, and `500` with `{ "ok": false, "error": "..." }` if it fails internally. A real
backend does not need these three.

What each command does in the reference backend (`src/domains/warehouse/sim/commands.ts`), which is the behaviour a real
backend should match:

| Command | Effect | `invalid_state` when |
| --- | --- | --- |
| `dock.setClosed` | Closes a bay to new bookings, or reopens it. A truck already assigned still finishes | never |
| `truck.setHeld` | Holds a truck at the gate until released | the truck has passed the gate |
| `truck.departNow` | Sends a docked truck away with what it has: the remaining pallets are dropped from the visit | the truck is not docked, or has nothing left to do |
| `forklift.setResting` | Sends a forklift to charge until full, taking no new jobs meanwhile (its truck is handed to another), or puts it back on call | never |

Asking for a state that already holds, such as closing a closed bay, is accepted and changes nothing, so a
retried command is harmless. `truck.departNow` is the exception by nature: once it has been carried out a
second request is `invalid_state`.

A complete exchange. The operator holds an inbound truck:

```http
POST /api/v1/commands HTTP/1.1
Content-Type: application/json

{ "type": "truck.setHeld", "truckId": "TRK-2287", "held": true }
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{ "ok": true }
```

Shortly afterwards, on the stream:

```
data: {"type":"truck","truck":{"id":"TRK-2287","siteId":"WH-01","dockId":"WH-01:Bay 2","carrier":"bluepeak","driver":"Omar Novak","plate":"BPK-7731","flow":"inbound","status":"enroute","held":true,"palletsDone":0,"palletsTotal":6,"capacity":8,"etaMinutes":2,"shipment":{"id":"SHP-78447","customer":"Fairway Foods","destination":"WH-01 Riverside Hub","confirmedAt":405,"pickedAt":498,"loadedAt":552,"transitAt":570}},"seq":41}

data: {"type":"event","event":{"id":7,"at":580.4,"code":"truck.held","params":{"truck":"TRK-2287","site":"WH-01"},"tone":"amber","ref":{"kind":"truck","id":"TRK-2287"}},"seq":42}
```

The same request for a truck that is already on its bay:

```http
HTTP/1.1 409 Conflict
Content-Type: application/json

{ "ok": false, "reason": "invalid_state" }
```

In the interface a rejection is shown as a short message that says why; nothing else changes.

### Events

An activity-feed entry is a code and its parameters. `tone` is `green`, `blue` or `amber` and colours the
entry's marker, as the view uses them: `blue` for work going ahead (a truck at the gate), `green` for work done
or something ready again, `amber` for what asks someone to act (a hold, low stock).

| Code | Parameters |
| --- | --- |
| `truck.inbound` | `truck`, `carrier` (carrier id), `site`, `dock` (bay label) |
| `truck.gate` | `truck`, `site` |
| `truck.docked` | `truck`, `dock`, `site` |
| `truck.left` | `truck`, `dock`, `site`, `done` (pallets), `flow` |
| `truck.held`, `truck.released` | `truck`, `site` |
| `truck.early` | `truck`, `done`, `total` |
| `stock.low` | `product` (product key), `site`, `units` |
| `dock.closed`, `dock.reopened` | `dock`, `site` |
| `forklift.rest`, `forklift.recall` | `forklift`, `site` |

Parameters that name something (`truck`, `dock`, `site`, `forklift`, `carrier`, `product`, `flow`) are strings,
as ids are everywhere in the contract; counts (`done`, `total`, `units`) are numbers, which the view writes in
the reader's language (`1,200` in English, `1.200` in German). An id sent as a number is written as one: a
truck `2104` would read `2,104`.

The wording for each code is in `eventText` in `src/domains/warehouse/sim/wording.ts`. Alerts are not sent by the backend at
all: the client derives them from state (see [ARCHITECTURE.md](ARCHITECTURE.md#derived-state)).

### Pointing the app at a backend

| Setting | Where | Effect |
| --- | --- | --- |
| `?source=live` | URL | Follow a backend for this page load (`?source=demo` does the opposite). Ignored when the deployment config sets `source` |
| `"source": "live"` | `lindworm.config.json` | Follow a backend by default in this deployment |
| `"apiBase"` | `lindworm.config.json` | Base URL of the contract endpoints for this deployment |
| `VITE_WORLD_SOURCE=live` | Build time | Follow a backend by default in this build |
| `VITE_API_BASE` | Build time | Base URL of the contract endpoints. Default `/api/v1`, the same origin as the app |

For `source`, the deployment config wins over the URL, and the URL over the build; see
[Configuration](#configuration). The base URL cannot be set from the URL of the page.

Build-time settings are ordinary Vite environment variables, for example in a `.env.local` file:

```
VITE_WORLD_SOURCE=live
VITE_API_BASE=https://logistics.example.com/api/v1
```

Three ways to try it with what is in the repository:

```bash
npm run dev      # http://localhost:5173/?source=live      the dev server serves the reference API itself
npm run serve    # http://localhost:8787/?source=live      built app and reference API from one Node process
npm run api      # http://localhost:8787/api/v1            the reference API alone
```

The standalone server takes these options, as flags or environment variables:

| Flag | Environment variable | Default | Effect |
| --- | --- | --- | --- |
| `--port` | `PORT` | 8787 | Port to listen on |
| `--host` | `LINDWORM_HOST` | `127.0.0.1` | Address to listen on. The default lets only this machine in; `0.0.0.0` (or `::`) accepts other machines. The Docker image uses `0.0.0.0` inside the container. `HOST` is not read: some shells and CI images set it to the machine's name |
| `--allowed-hosts` | `ALLOWED_HOSTS` | none | Host names the server answers to besides `localhost`, `*.localhost` and any IP address, comma or space separated; `.example.com` (or `*.example.com`) for a domain and every name under it; `*` for any. A request for another name gets `403`, so a site that points its own name at the server's address cannot reach it. Behind a proxy, the name the browser used (in `X-Forwarded-Host`) must be allowed too. A refused page names the host it was asked for; an API request for it is answered `{ "ok": false, "reason": "forbidden" }`. Each refused name is logged once an hour, fifty names an hour at most |
| `--static` | `STATIC_DIR` | none | A folder of static files to serve as well, such as `dist` |
| `--frame-ancestors` | `FRAME_ANCESTORS` | not sent | Who may put the app in a frame, as a CSP source list; see [Origin trust](#origin-trust) |
| | `CORS_ORIGIN` | `*` | Who may use the API from a page on another origin: `*` lets any page read it; a list of origins (comma or space separated) lets those pages read it and send commands. Each is read as a browser sends it (`https://ERP.example.com/` is `https://erp.example.com`); anything that is not an `http` or `https` origin is reported at start-up and ignored |

If the backend is on another origin it must allow cross-origin `GET` requests and a `POST` with
`Content-Type: application/json`, which is preflighted. The reference server accepts commands from a page on
another origin only when `CORS_ORIGIN` names that origin; its own pages and programs that are not browsers
are accepted. The client sends no cookies, tokens or other credentials. Until it does, the practical
way to put it in front of an authenticated backend is to serve the app and the API from one origin behind
something that handles sign-in.

Behind a reverse proxy on the same machine:

- The public name goes in `ALLOWED_HOSTS`. The server checks the name in `Host` and every name in
  `X-Forwarded-Host`; nginx passes its upstream (`127.0.0.1:8787`) as `Host` by default, Caddy and Traefik
  the public name.
- A proxy that rewrites `Host` must pass the browser's name on: `proxy_set_header X-Forwarded-Host $host;`
  (or `proxy_set_header Host $host;`), always. Without it the server cannot see the name a page used, so a
  site that points its own name at the proxy (DNS rebinding) can read the state through it; Chrome blocks
  that by default, Firefox and Safari do not. Commands stay refused either way.
- Over plain HTTP to a name other than `localhost`, browsers do not send `Sec-Fetch-Site`, so the server
  tells the app's own pages from other sites by comparing `Origin` with the host the page asked for, which
  is the forwarded name behind a proxy. Without it the app's own commands are refused with `403`. Over HTTPS
  this does not arise.

### Writing another transport

The live source does not know about HTTP. It talks to a `Feed`:

```ts
interface Feed {
  snapshot(): Promise<Snapshot>
  subscribe(onMessage: (m: Sequenced) => void, onLink?: (up: boolean) => void): () => void
  send(command: Command): Promise<CommandResult>
}
```

`httpFeed` in `src/twin/httpFeed.ts` is the implementation over `fetch` and `EventSource`. It gives a snapshot or a
command ten seconds, answer included. The browser reconnects a stream that drops by itself, but gives up for
good when the server answers it with an error (a proxy's `502` while the backend restarts, say); `httpFeed`
then opens it again after 1 s, then 2 s, 4 s and so on, up to 30 s, starting from 1 s again once it is up.
To use WebSocket, MQTT or anything else, write another function that returns a `Feed` next to it and pass it
to `createLiveSource` in `src/main.tsx` in place of `httpFeed(...)`.

What an implementation must do:

- `subscribe` starts delivering messages and returns a function that stops. It must call `onLink(true)`
  every time the connection comes up, including the first time, because that call is what makes the source
  take a snapshot. It should call `onLink(false)` when the connection drops, and reconnect by itself.
- `snapshot` resolves with the full state or rejects. A rejection marks the link offline, and the source asks
  again while the link stays up. It should not take forever: give it a timeout.
- `send` resolves with the backend's `CommandResult` whenever the backend answered with one, including a
  rejection. It rejects when no such answer came: the backend could not be reached, did not answer in time, or
  answered with another status (a proxy's 502, say); the source turns that into `{ ok: false, reason: 'network' }`.
  Such a command may still have been carried out, so the view asks the operator to try again only if nothing
  changes. A backend should make that harmless, as the reference backend does: a command for the state that
  already holds is accepted and changes nothing, and `truck.departNow` for a truck already sent off is refused
  with `invalid_state`.

A sketch of a WebSocket feed (not part of the repository, and untested):

```ts
import type { Feed } from '../protocol/contract'

export function wsFeed(socketUrl: string, base = '/api/v1'): Feed {
  const http = (path: string, init?: RequestInit) => fetch(`${base}${path}`, init)
  return {
    async snapshot() {
      const res = await http('/snapshot', { cache: 'no-store' })
      if (!res.ok) throw new Error(`snapshot failed: ${res.status}`)
      return res.json()
    },
    subscribe(onMessage, onLink) {
      let socket: WebSocket | undefined
      let stopped = false
      const open = () => {
        socket = new WebSocket(socketUrl)
        socket.onopen = () => onLink?.(true)
        socket.onmessage = (e) => onMessage(JSON.parse(e.data))
        socket.onclose = () => {
          onLink?.(false)
          if (!stopped) setTimeout(open, 2000)
        }
      }
      open()
      return () => {
        stopped = true
        socket?.close()
      }
    },
    async send(command) {
      const res = await http('/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) })
      if (res.ok || [400, 403, 404, 409, 413, 415].includes(res.status)) return res.json()
      throw new Error(`command failed: ${res.status}`)
    },
  }
}
```

`src/domains/warehouse/sim/source.test.ts` shows a third feed: an in-process one that connects a client to the reference
backend without any network, which is also a convenient way to test a backend adapter.

### What the contract does not cover yet

- **Site geometry and layout.** Where the doors, bays and chargers are, and what each building looks like, is
  the client's: the built-in sites or those the deployment lays out in its config file ([Sites](#sites)). The
  contract refers to them by id.
- **Pallets and containers.** Staged pallets in the yard and sea containers are seeded locally in
  `src/domains/warehouse/sim/world.ts`. The backend reports pallet counts per truck and stock per site, not individual pallets.
- **Authentication.** The client sends no credentials and has no login, and the reference server accepts
  commands from anyone who can reach it. A backend with its own access rules can answer `403` with
  `forbidden`, which the view understands.
- **History.** A snapshot carries the recent activity feed and nothing older. The dock timeline's record and
  what can be replayed start when the view connects. The gateway of a modelled twin does keep a history
  ([MODELS.md](MODELS.md#connect-it-to-real-systems)).
- **Time scale.** There is nothing to set. Between `clock` messages the client's clock runs at the pace those
  messages keep: a real one until they show otherwise, five real seconds a minute for the reference backend.
- **Carriers and products.** The contract carries their ids only. Names, liveries and pallet looks come from
  the view's catalogue, which a deployment extends in its config file; anything not in it is shown with the
  fallbacks described under [Identifiers](#identifiers).

## Part B: embedding

A host product puts the view in an iframe. That keeps the view's WebGL context, styles and globals out of
the host page, and it means there is exactly one world per page: one view per iframe, and several iframes for
several views. Around that frame there are four things to know: how the deployment is configured, the SDK
that makes and drives the frame, the host API the SDK calls, and the tools that API offers to an assistant.

### Configuration

What a deployment shows and what it lets people do is configuration, not code (`src/app/config.ts`). Settings
come from four places, each overriding the one before:

| Layer | Where it is set | When | What it can set |
| --- | --- | --- | --- |
| 1. Defaults | Built in | | Everything on, the demo, `/api/v1`, brand "Lindworm" |
| 2. Build | `VITE_WORLD_SOURCE`, `VITE_API_BASE`, `VITE_EMBED_ORIGINS` | `npm run build` | Source, API base, trusted origins |
| 3. Deployment | `lindworm.config.json` beside `index.html`, or a `window.LINDWORM_CONFIG` object set before the app loads | Each page load | Every field below |
| 4. URL | `?source=`, `?ui=`, `?features=`, `?quality=`, `?stats` | Each page load | Source where the deployment has not set it, less interface, features to switch off, rendering quality, the frame-rate readout |

The deployment config is the layer to use for anything that differs per customer or per environment, because
it needs no rebuild. The app fetches `lindworm.config.json` once at start-up, before anything is drawn. A
missing file (a `404`, or the app itself served in its place) is not an error: the defaults stand. A file that
is there but cannot be used is: an error status, content that is not a JSON object, or no answer within 10
seconds. A host must answer a missing file with `404`: S3 behind CloudFront answers `403` for a key that is
not there unless the bucket grants `s3:ListBucket`, so grant it or map `403` to `404` for this path. A `403`
is not taken as "missing", since that would hide a file whose permissions are wrong. The view then runs on the defaults and says so on screen until the notice is dismissed, in the
console, and in `getState().startup`; a field of the wrong type is ignored on its own and the rest of the
file applies. The content decides, not the content type, so a host that labels `.json` as `text/plain` is
fine. If `window.LINDWORM_CONFIG` is set, the file is not fetched.

`public/lindworm.config.example.json` is an example and `public/lindworm.config.schema.json` is a JSON
Schema for the file, which an editor can validate against through the `$schema` line. Both are copied into
the build. To start from the example, save a copy as `lindworm.config.json` in the folder that serves
`index.html` (`dist/` after a build, or `public/` before one). With the Docker image, mount the file at
`/app/dist/lindworm.config.json`.

```json
{
  "$schema": "./lindworm.config.schema.json",
  "brand": { "name": "Acme Yard" },
  "user": { "name": "Li Wei", "role": "Dispatch Lead" },
  "language": "zh",
  "theme": "light",
  "source": "live",
  "apiBase": "/api/v1",
  "ui": "full",
  "features": { "tour": false, "actions": false },
  "sites": {
    "WH-01": { "name": "Riverside Hub", "address": "12 Riverside Dr, Newark NJ" }
  },
  "embedOrigins": ["https://erp.example.com"],
  "quality": "auto",
  "alerts": { "batteryWarning": 25 }
}
```

Every field is optional:

| Field | Value | Effect |
| --- | --- | --- |
| `brand.name` | string | Product name in the top bar and the page title. The logo mark and the lettering painted in the scene do not change |
| `user` | `{ name, role? }` or `null` | Who the account chip in the top bar shows. `null` hides the chip. The default is a placeholder, shown in a demo only |
| `language` | `en`, `zh`, `it`, or a code added under `languages` | Starting language. Used only if the reader has not already chosen one in this browser |
| `theme` | `light`, `dark` | Starting theme, on the same condition |
| `domain` | `warehouse`, `model`, or a built-in model's name | The business the view shows. The warehouse, without one |
| `model` | name, address of a file, or the model itself | The model to show; see [MODELS.md](MODELS.md) |
| `source` | `demo`, `live` | Run the demo, or follow a backend |
| `apiBase` | string | Base URL of the backend contract. Overrides `VITE_API_BASE`. Default `/api/v1` for the warehouse and `/api/v2/{model id}` for a model |
| `ui` | `full`, `compact`, `none` | Default [preset](#presets) |
| `features` | `{ name: boolean }` | Switches features off; see below |
| `sites` | `{ "WH-01": { name?, address?, kind?, enabled?, building?, … } }` | The sites: names, which ones there are, and whole sites of the deployment's own; see [Sites](#sites) |
| `region` | string | Where the sites are, as the card of them all names it |
| `embedOrigins` | string array | Origins allowed to drive the view from a frame, added to those in `VITE_EMBED_ORIGINS` |
| `quality` | `auto`, `high`, `medium`, `low` | Rendering tier. `auto`, the default, adapts to the device; a tier name pins it. `?quality=` overrides it for one page load. See [PERFORMANCE.md](PERFORMANCE.md) |
| `catalog` | `{ carriers: { id: {...} }, products: { key: {...} } }` | Carriers and products of the deployment's own, beside the built-in ones |
| `languages` | `{ code: { label?, locale?, messages? } }` | Languages beyond English, Chinese and Italian. `locale` also decides how numbers and times are written (`7.200 kg` for `de-DE`) |
| `messages` | `{ code: { "English string": "replacement" } }` | Rewording for a language that exists |
| `alerts` | `{ name: number }` | Thresholds of the built-in alert rules |
| `extensions` | array of URLs | ES modules loaded at start-up, each default-exporting an extension function. See [EXTENDING.md](EXTENDING.md#loading-a-script) |

Values the app does not recognise are ignored. The last four fields, what each accepts and what is checked,
are described in [EXTENDING.md](EXTENDING.md).

#### Sites

The build comes with five sites, `WH-01` to `WH-05`. `sites` renames them, switches off the ones a deployment does
not have, and lays out sites of its own:

```json
{
  "region": "Lombardy",
  "sites": {
    "*": { "enabled": false },
    "MI-1": { "name": "Milano Nord", "building": "dc", "bays": 6, "chargers": 4, "capacity": 5200, "stock": 3900 },
    "BG-2": { "name": "Bergamo Freddo", "kind": "Cold store", "building": "cold", "bays": ["A", "B", "C"], "accent": "#17a79d" }
  }
}
```

- An entry with a `building` is a site of the deployment's own: `dc`, `cold`, `sawtooth` (a cross-dock, which can
  have `sideBays`) or `highbay`. Its size, bays, chargers and place in the city are worked out from the few things the
  entry says; doors, trucks' ways in and the hall inside follow. Under the id of a built-in site it takes that
  site's place.
- `"*"` speaks for every built-in site the file does not name; `"*": { "enabled": false }` leaves only the
  deployment's own.
- What each field may be is in `public/lindworm.config.schema.json`. What is out of range is brought into it, and what
  cannot be used is reported on the console.
- Up to fifteen sites fit in the city's blocks (three columns and five rows). `block` chooses one.
- The ids of the bays and chargers follow the form under [Identifiers](#identifiers): `MI-1:Bay 1`, `BG-2:A`, `MI-1:C1`.

A site that is switched off is gone for every part of the view. Its block is drawn as ordinary city; the world is
built without its docks, forklifts, trucks and pallets; the site selector, minimap, KPI cards, network overview, tour
and search do not include it; `?site=` and `?inside=` for it are ignored; and `goToSite()` and `enterSite()` return
`false` for it. The view opens on the first site that remains. Messages from a backend about it are ignored. Switching
every site off keeps them all.

The built-in sites and their entities keep their ids whichever are on, so a backend's ids keep their meaning:
forklift and pallet numbering skips the missing sites.

Under a model, `sites` names the model's places by their ids and can switch some off.

#### Features

Every part of the interface and every capability that can be switched off has a name (`FEATURES` in
`src/app/config.ts`):

| Feature | What it is |
| --- | --- |
| `topbar` | The top bar: brand, search, site selector, clock and connection status, language and theme switches, bell, account chip |
| `search` | The search box in the top bar, and the `/` shortcut |
| `notifications` | The bell, with its Alerts and Activity lists |
| `account` | The account chip in the top bar |
| `kpi` | The KPI cards. The small change beside a number is measured by the view itself, over the last hour of the clock it has watched; it is hidden when nothing changed and its tooltip says since when |
| `detail` | The detail card for the active site or the selection |
| `controls` | The camera controls |
| `minimap` | The network minimap, and the `M` shortcut |
| `tracker` | The shipment tracker |
| `operations` | The operations panel (Docks, Forklifts, Trucks, Timeline) |
| `timeline` | The Timeline tab of the operations panel |
| `interior` | Stepping inside a building, by any route: the buttons, a double-click, the `I` shortcut, `?inside=`, `enterSite()` |
| `tour` | The unattended tour: the button, the `T` shortcut, `?tour=1` and `setTour()` |
| `capture` | The screenshot and full-screen buttons |
| `replay` | Going back through what the view has watched, saving that as a file and opening one; in live mode of a model, also what its gateway has kept |
| `trail` | The way a picked thing has come in the last half hour, and where it stood on it. Needs `replay`, which keeps what it is read from |
| `busy` | Where it has been busy, laid on the ground (`B`). Needs `replay` and `detail` |
| `whatIf` | Trying out changed assumptions on a projection from now |
| `sun` | The study of sun and shade, where the domain knows where on the earth it lies |
| `actions` | Operator commands. Off makes the view [read-only](#read-only-mode) |

Some features live inside others: `search`, `notifications` and `account` are in the top bar, `timeline` is
in the operations panel, and the `interior`, `tour` and `capture` buttons are in the camera controls.

A feature is on only if every layer leaves it on:

1. The `ui` preset decides the starting set.
2. `features` in the deployment config can switch features off. It cannot switch on one the preset leaves
   out.
3. `?features=` in the URL can switch more off: `?features=-kpi,-actions`. Each name needs the leading minus.
   A name without one is ignored, so the URL can never switch a feature on.

#### Presets

`ui` is a preset: a named starting set of features.

| `ui` | Features left on | Intended for |
| --- | --- | --- |
| `full` (default) | All of them | The view on its own |
| `compact` | `detail`, `controls`, `interior`, `actions` | A panel inside another product: the scene, what is selected, and how to move around |
| `none` | `interior`, `actions` | A host that draws its own interface and drives the view through the API. Nothing is drawn over the scene at all |

Camera and navigation shortcuts work under every preset. `M`, `T` and `I` follow the `minimap`, `tour` and
`interior` features, so under `compact` and `none` the first two do nothing. `?` opens a card that lists the
shortcuts the deployment offers; it is part of the interface layer, so it is not shown under `none`.

The size of the frame picks the layout. A frame narrower than 760 px, or than 1024 px on a touch screen,
gets the phone layout: the selection opens in a sheet across the foot of the view. So does a frame too short
for the panels the preset draws: with the whole interface, shorter than about 560 px below 1360 px wide and
about 430 px wider; with `compact`, which has no KPI cards, operations panel or top bar, only a frame under
about 210 px. Any other frame gets the desktop layout, with the selection in a card at the side. A frame
wider than 1440 px scales the desktop up, to one and a half times at most, as far as its height leaves the
panels room.

#### What the URL can and cannot do

The URL of the page is under the control of whoever opens it or frames it, so it is the least trusted layer.

| The URL can | The URL cannot |
| --- | --- |
| Switch features off (`?features=-name`) | Switch on a feature that `features` in the deployment config switched off |
| Ask for less interface (`ui`) | Ask for more interface than the deployment draws |
| Choose `source` where the deployment has not | Override a `source` set in the deployment config |
| | Name a trusted origin |
| | Change `apiBase`, the brand, the user or the site names |
| Show the frame-rate readout, and set the view (site, selection, language, theme and so on) | |

The `ui` preset follows the same rule as the features: the presets are ordered `full`, `compact`, `none`,
and a URL can only move towards `none`. A deployment configured with `"ui": "compact"` stays compact under
`?ui=full` and becomes scene-only under `?ui=none`. `source` in the URL is honoured only when the deployment
config does not set `source` itself; a build default (`VITE_WORLD_SOURCE`) can be overridden from the URL,
which is how a live build is opened on the demo. A feature that is off is off for every caller: with
`interior` off `enterSite()` returns `false`, and with `tour` off neither `?tour=1` nor `setTour(true)`
starts one.

#### Read-only mode

With `actions` off, the view only shows:

- the action buttons are left out of the detail cards;
- every operator command answers `{ ok: false, reason: 'forbidden' }` and nothing is sent to the backend,
  whichever way it arrived: a button, `command()`, a tool call, or `postMessage`. They all go through `send`
  in `src/domains/warehouse/sim/actions.ts`.

Set it in the deployment config (`"features": { "actions": false }`) to make a deployment read-only, or per
frame with `?features=-actions` (the SDK's `disable: ['actions']`).

Read-only mode is a property of the view, not access control. It does not stop anyone who can reach the
backend from sending a command to it directly. A backend that must not accept commands from some callers has
to refuse them itself, and can answer `403` with `forbidden` when it does.

### Deep-link parameters

A link carries only what differs from the default view. Unknown parameters and unknown values are ignored,
never an error.

| Parameter | Values | Effect |
| --- | --- | --- |
| `domain`, `model` | a name | Show a built-in domain or model, where the deployment names none: `?domain=factory`. Never an address |
| `site` | a site's id | Open on a site |
| `view` | `network` | Open on the network overview |
| `select` | `kind:id`, with kind one of `site`, `truck`, `forklift`, `pallet`, `dock`, `charger`, `container`, or a type of the model | Select an entity and go to its site, for example `?select=truck:TRK-2148` or `?select=dock:WH-01:Bay+1` |
| `tab` | `docks`, `forklifts`, `trucks`, `timeline`, or a type of the model | Tab of the operations panel |
| `lens` | `iso` or `isometric`; `persp` or `perspective` | Camera lens. Perspective is the default |
| `inside` | a site's id | Open inside a building (the warehouse only) |
| `floor` | the id of a storey, or `all` | Show one storey of a model's building, or the whole of it |
| `hide` | types of the model, comma-separated | Leave these out of the scene and the corner map, for example `?hide=building,park`. They stay in the lists and in search, and picking one shows its type again (models only) |
| `lang` | `en`, `zh`, `it`, or a language the deployment has added | Interface language |
| `theme` | `light`, `dark` | Theme |
| `tour` | present, `1` or `true` | Start the unattended tour |
| `ui` | `full`, `compact`, `none` | Preset; see [Presets](#presets) |
| `features` | `-name,-name` | Features to switch off; see [Features](#features) |
| `source` | `live`, `demo` | Follow a backend, or run the demo |
| `quality` | `auto`, `high`, `medium`, `low` | Rendering tier for this page load; see [PERFORMANCE.md](PERFORMANCE.md) |
| `stats` | present | Show the frame-rate readout, with the tier in force and the time to the first frame (not under `ui=none`) |

While the page is open the view keeps `site`, `view`, `select`, `tab`, `lens`, `inside`, `floor` and `hide` in the
address bar up to date with `history.replaceState`, and leaves every other parameter as it was. On a phone it adds one entry
to the history while a card is open or a building is entered, so that Back closes the card or leaves the building; in a frame
it adds none. Language and theme are
read from a link but never written to one, so a shared link opens in the reader's own. A linked selection in
live mode is applied once the world holds the entity; the view keeps trying for the first few seconds.

Language and theme are settled in this order: `lang` and `theme` in the URL, then the reader's last choice
stored in the browser, then the deployment config, then the browser's language and the system colour scheme.

### The embedding SDK

`sdk/index.ts` is what a host page loads instead of writing `postMessage` by hand: one ES module with no
dependencies. `npm run build` writes it to `dist/sdk/lindworm-embed.js`, next to the app, so a deployment of
the view also serves the script that embeds it at `/sdk/lindworm-embed.js`. Its type declarations are
written beside it: `dist/sdk/lindworm-embed.d.ts`, which re-exports the generated files under
`dist/sdk/types/`.

```html
<div id="yard" style="height: 480px"></div>

<script type="module">
  import { embed } from 'https://yard.example.com/sdk/lindworm-embed.js'

  const yard = embed(document.querySelector('#yard'), { src: 'https://yard.example.com/', ui: 'compact', site: 'WH-03' })
  await yard.ready

  const state = await yard.getState()
  yard.on('selection', (ref) => console.log('the user selected', ref))
  await yard.select({ kind: 'truck', id: state.trucks[0].id })
</script>
```

Things to know before relying on it:

- The host page's origin still has to be one the view trusts; see [Origin trust](#origin-trust). If it is
  not, `ready` rejects after the timeout with a message that says so.
- For TypeScript, keep `lindworm-embed.d.ts` and the `types/` folder next to `lindworm-embed.js` when
  copying the SDK somewhere, since the first refers to the second. Inside this repository's package the
  pair is also reachable as `lindworm/sdk` through the `exports` field of `package.json`; the package is
  marked private and is not published to a registry.
- The built file exists only after a build. Under `npm run dev`, import `/sdk/index.ts` instead, as
  `embed-demo.html` does.
- A page on another origin can import the module only if the server sends CORS headers for it. The reference
  server does, for everything under `/sdk/`. Behind another web server, either add
  `Access-Control-Allow-Origin` for that path or, since the module has no dependencies, copy
  `lindworm-embed.js` into the host application and serve it from there.
- The module also exports `toAnthropicTools` and `toOpenAITools`, which put the result of `tools()` into the
  shape a model API takes.

#### `embed(container, options)`

Creates an iframe that fills `container` and returns a `LindwormClient` for it. The container needs a
height. Each option becomes a URL parameter of the view:

| Option | Value | Effect |
| --- | --- | --- |
| `src` | URL, required | Where the view is served from |
| `ui` | `full`, `compact`, `none` | Preset |
| `source` | `demo`, `live` | Defaults to what the deployment is set up for |
| `site` | site id | Open on a site |
| `network` | boolean | Open on the network overview |
| `inside` | site id | Open inside a building |
| `floor` | storey id, or `all` | Show one storey of the site's building, or the whole of it |
| `hide` | array of types | Leave types of a model out of the scene |
| `select` | `{ kind, id }` | Open with something selected |
| `lang` | `en`, `zh`, `it`, or a language the deployment has added | Language |
| `theme` | `light`, `dark` | Theme |
| `lens` | `perspective`, `isometric` | Camera lens |
| `disable` | array of feature names | Features to switch off, for example `['kpi', 'actions']`. A host can only take features away |
| `timeout` | milliseconds | How long `ready` waits for the view. Default 20 000 |
| `title` | string | The frame's `title`. Default "Lindworm" |

Of `network`, `inside`, `select` and `site`, the first one given in that order is used. `viewUrl(options)`
returns the URL without creating anything. There is no option for the rendering tier; add `?quality=low`
to `src` itself, whose own parameters are kept.

#### `LindwormClient`

`embed` returns one. To drive an iframe you made yourself, construct it directly:
`new LindwormClient(frame, { origin?, timeout? })`. The client sends only to the origin of the frame's `src`
and listens only to messages from that frame and that origin.

| Member | What it does |
| --- | --- |
| `ready` | A promise that resolves once the view has answered for the first time. The client does not wait for the view's `ready` event; it asks for the state until something answers, so it does not matter when the host starts listening |
| `getState()`, `select(ref)`, `goToSite(site)`, `showNetwork()`, `enterSite(site)`, `exitSite()`, `showFloor(site, floor)`, `hide(kinds)`, `setLanguage(lang)`, `setTheme(theme)`, `setLens(lens)`, `setTour(on)`, `startReplay(minutesAgo)`, `stopReplay()`, `levers(site)`, `project(request)`, `command(command)`, `tools()`, `callTool(name, input)` | The methods of [the host API](#the-host-api), each returning a promise. Each waits for `ready`, and rejects if the view does not answer within 8 seconds |
| `call(method, ...params)` | Calls a host API method by name |
| `on(event, handler)` | Subscribes to `selection`, `site` or `alerts`; returns the function that unsubscribes |
| `frame`, `origin` | The iframe, and the one origin the client talks to |
| `destroy()` | Stops listening and rejects anything still waiting. The frame is left in place |

A call rejects when the view refuses it (an unknown method, for instance). A command that the owner of the
world rejects is not a refusal of the call: `command()` resolves with `{ ok: false, reason }`.

#### The `<lindworm-view>` element

Importing the module also registers a custom element, for hosts that would rather write markup:

```html
<script type="module" src="https://yard.example.com/sdk/lindworm-embed.js"></script>

<lindworm-view src="https://yard.example.com/" ui="compact" site="WH-03" style="height: 480px"></lindworm-view>

<script type="module">
  const yard = document.querySelector('lindworm-view')
  yard.addEventListener('lindworm:ready', async () => console.log(await yard.client.getState()))
  yard.addEventListener('lindworm:selection', (e) => console.log('selected', e.detail))
</script>
```

| Part | Detail |
| --- | --- |
| Attributes | `src` (required), `ui`, `source`, `site`, `inside`, `floor`, `hide` (comma-separated types), `network` (present or absent), `select` (`kind:id`), `lang`, `theme`, `lens`, `disable` (comma-separated feature names), `title` |
| `client` property | The `LindwormClient` |
| DOM events | `lindworm:ready`, `lindworm:error` (detail: the error), `lindworm:selection`, `lindworm:site`, `lindworm:alerts` (detail: the event's data) |

The element is displayed as a block and, like the container of `embed`, needs a height. Attributes are read
once, when the element is connected; changing one afterwards has no effect, so use `client` to move the view.
Removing the element destroys the client and the frame. `defineElement(tag)` registers the element under
another name.

### The host API

The SDK is a wrapper around one small API. Its types are in `src/embed/api.ts`, a file of types only, and
its implementation is in `src/embed/bridge.ts`. In the page that runs the
view it is `window.Lindworm`, installed when the app mounts. From a framing page it is the same methods over
[postMessage](#the-postmessage-protocol), except `on`, which is replaced by events posted to the parent.

| Method | Returns | What it does |
| --- | --- | --- |
| `version` | `1` | The bridge version (a property, not a method) |
| `getState()` | `StateSummary` | A compact summary of the yard and of the view; see below |
| `select(ref)` | `boolean` | Selects an entity and flies to it. `ref` is `{ kind, id }`; `null` clears the selection. Returns `false` if the entity does not exist. Selecting a site goes to that site |
| `goToSite(id)` | `boolean` | Flies to a site's home view. `false` for an unknown id |
| `showNetwork()` | nothing | Zooms out to the network overview |
| `setLanguage(lang)` | nothing | `'en'`, `'zh'`, `'it'`, or a language the deployment has added. Anything else is ignored |
| `setTheme(theme)` | nothing | `'light'` or `'dark'`. Anything else is ignored |
| `setLens(lens)` | nothing | `'perspective'` or `'isometric'`. Anything else is ignored |
| `enterSite(id)` | `boolean` | Steps inside a site's building. `false` for an unknown id, and when the `interior` feature is off |
| `exitSite()` | nothing | Steps back out to the yard |
| `showFloor(site, floor)` | `boolean` | Shows one storey of a model's building, or with `null` the whole of it. `false` where there is no such storey. `getState()` lists a site's `floors` and says which one the view shows (`view.floor`) |
| `hide(kinds)` | `boolean` | Leaves these types of a model out of the scene and shows every other; `[]` shows them all. `false`, and nothing changes, where one of them is not a type of the model. What is left out is in `view.hidden` |
| `setTour(on)` | nothing | Starts or stops the unattended tour. Starting does nothing when the `tour` feature is off |
| `startReplay(minutesAgo?)` | `boolean` | Shows the past the view has watched, from that many clock minutes before now. `false` while nothing is recorded. Commands are refused with `invalid_state` until `stopReplay()` |
| `stopReplay()` | nothing | Shows the present again |
| `levers(site?)` | `LeverInfo[]` | What a what-if can change, for a site or for them all, with range and present value |
| `project({ site?, minutes, levers? })` | `Promise<Outcome>` | Runs the world forward from now, as it stands and with the changes, and gives each figure's readings for both. An estimate: `basis` says what it rests on |
| `busiest({ what?, kind?, site? })` | `Promise<Busiest \| null>` | Where it has been busy: up to three spots, with the site each is at and what stands next to it, by how often something came by (`what: 'passes'`, unless said otherwise) or for how many minutes something was there (`'minutes'`). Counted from what the view has watched, or from the recording on screen; `from` and `to` say between when. `null` while nothing is recorded; fails where the feature `busy` is off or nothing moves |
| `command(command)` | `Promise<CommandResult>` | Sends an operator command (the `Command` type from Part A) to whoever owns the world, exactly as the detail cards do. In a read-only view it resolves with `{ ok: false, reason: 'forbidden' }` |
| `tools()` | `ToolSpec[]` | The API as tool definitions for a language model; see [Tools for an assistant](#tools-for-an-assistant). A read-only view leaves out the tools whose effect is `operation` |
| `callTool(name, input)` | `Promise<ToolResult>` | Runs one of those tools |
| `on(event, handler)` | unsubscribe function | Subscribes to an event. In-page only |

`enterSite` and `exitSite` run a short transition, so the `inside` field of the state changes about a
quarter of a second after the call. `enterSite` returns `false` for an unknown site and when the `interior`
feature is off.

Events:

| Event | Data | When |
| --- | --- | --- |
| `ready` | `{ version }` | Once, when the bridge is installed |
| `selection` | `{ kind, id }` or `null` | The selection changes, from any cause |
| `site` | `{ site, network, inside }` | The active site, the overview flag or the entered building changes |
| `alerts` | The `alerts` array of the state summary | The set of alerts, or the severity of one, changes. Checked about once a second |

In the same page:

```js
const lw = window.Lindworm

const state = lw.getState()
const free = state.docks.filter((d) => d.site === 'WH-02' && !d.closed && !d.truck)
if (free.length) lw.select({ kind: 'dock', id: free[0].id })

const result = await lw.command({ type: 'dock.setClosed', dockId: 'WH-02:Bay 3', closed: true })
if (!result.ok) console.warn('refused:', result.reason)

const off = lw.on('alerts', (alerts) => console.log(alerts.length, 'alerts'))
off() // stop listening
```

### The state summary

`getState()` returns plain data that survives `JSON.stringify` unchanged.

```ts
interface StateSummary {
  version: number
  domain: string         // 'warehouse', or the id of the model shown
  replaying: { clock; from; to } | null  // set while the view shows its past
  clock: string          // local time at the sites, "HH:MM"
  clockMinutes: number   // the same in minutes since midnight
  source: 'demo' | 'live' | 'static'  // static: nothing reports and nothing is simulated
  link: string           // demo | connecting | live | offline
  language: string       // 'en', 'zh', 'it', or a language the deployment has added
  theme: 'light' | 'dark'
  view: { site: SiteId; network: boolean; inside: SiteId | null; floor?: string | null; hidden?: string[]; selection: EntityRef | null; graphics: 'ok' | 'lost' | 'failed' }
  sites: { id; name; kind; fillPercent; stock; capacity; docksBusy; docksInUse; docksTotal; trucksOnSite; trucksInbound; alerts }[]
                         // trucksOnSite: reversing into or at a bay; trucksInbound: on the road or at the gate; never both
                         // docksInUse: bays with a truck docked or reversing in, what the interface shows as
                         // "Truck bays … in use"; docksBusy: bays a truck is booked on or at, also counting trucks
                         // still inbound (kept for hosts that read it)
  docks: { id; site; label; closed; truck }[]
  trucks: { id; site; dock; carrier; flow; status; held; palletsDone; palletsTotal; minutesLeft; minutesLate?; delayReason? }[]
  forklifts: { id; site; status; battery; truck; resting }[]
  alerts: { id; code; severity; text; ref; since; affects? }[]
  startup: { finished: boolean; config: 'none' | 'loaded' | 'unreadable'; skipped: string[] }  // see below
}
```

A model's summary has the same frame (`version` to `view`, `alerts`, `startup`) with `model`, `sites` with the model's
figures, `kpis`, and `entities: { id; type; site; status; doing; values }[]` in place of the warehouse's lists
(`ModelState` in `src/embed/api.ts`).

Notes on the values:

- `trucks[].status` is where the truck is on screen: `enroute`, `gate`, `docking`, `working` or `departing`.
  These are the view's own phases, not the contract's `TruckStatus`: a truck being worked on its bay is
  `working` here and `docked` in the contract.
- `trucks[].minutesLate` is how long after its planned arrival a truck gets to the gate, or got there, below 0 when it is
  early; it is left out where no plan is reported or its arrival is not known. `delayReason` is as it was reported.
- `trucks[].carrier` is the carrier's display name. `minutesLeft` is until arrival for a truck on the move
  and until the bay work is done for a truck being worked.
- `forklifts[].status` is the forklift's current step: `charging`, `toWork`, `toPick`, `pick`, `toDrop`,
  `drop`, `back` or `toCharger`. Treat anything other than `charging` and `toCharger` as working.
- `sites[].alerts` counts warnings and criticals, not notices.
- `alerts[].affects`, where there is any, lists what else the cause has a hold on, each with a `text` and a `ref` to select or
  `null`: a stalled truck's shipment and the next truck for its bay, the truck a drained forklift is working on, the
  trucks on their way to a full site, and what a model's rule names.
- `alerts[].text` is worded in the current interface language. `code` and `severity` (`critical`, `warning`,
  `info`) are stable. `since` is `"HH:MM"`. An alert raised by a rule the deployment added has the code
  `custom` and an id that starts with `custom:`.
- `view.graphics` says whether the 3D scene is being drawn: `ok`; `lost` while the graphics context is lost
  and the view is waiting for the browser to restore it; `failed` after the scene threw an error and was
  replaced by a notice, and in a browser with no WebGL at all, which shows an explanation in place of the
  scene. A host can use it to tell its user why the picture is not there.
- `startup.config` is `none` without a config file, `loaded`, or `unreadable` when the file is there but
  could not be used, so the view runs on its defaults (see [Configuration](#configuration)).
  `startup.finished` is false when start-up stopped part way. `startup.skipped` lists the extension modules
  from the config that could not be loaded, as the config names them. The view shows each as a notice that
  stays until dismissed; a host that hides the view's own interface (`ui: 'none'`) should show them itself.

An abbreviated example:

```json
{
  "version": 1,
  "clock": "09:47",
  "clockMinutes": 587.3,
  "source": "demo",
  "link": "demo",
  "language": "en",
  "theme": "light",
  "view": { "site": "WH-03", "network": false, "inside": null, "selection": { "kind": "truck", "id": "TRK-2148" }, "graphics": "ok" },
  "sites": [
    { "id": "WH-01", "name": "Riverside Hub", "kind": "Depot", "fillPercent": 78, "stock": 1410, "capacity": 1800, "docksBusy": 2, "docksInUse": 2, "docksTotal": 2, "trucksOnSite": 2, "trucksInbound": 0, "alerts": 1 }
  ],
  "docks": [{ "id": "WH-03:Bay 2", "site": "WH-03", "label": "Bay 2", "closed": false, "truck": "TRK-2148" }],
  "trucks": [
    { "id": "TRK-2148", "site": "WH-03", "dock": "WH-03:Bay 2", "carrier": "Bluepeak", "flow": "inbound", "status": "working", "held": false, "palletsDone": 4, "palletsTotal": 6, "minutesLeft": 5 }
  ],
  "forklifts": [{ "id": "FL-07", "site": "WH-03", "status": "toDrop", "battery": 76, "truck": "TRK-2148", "resting": false }],
  "alerts": [
    { "id": "low:WH-01:helmet", "code": "stock.low", "severity": "warning", "text": "Safety Helmet stock is low at WH-01 · 212 units", "ref": { "kind": "site", "id": "WH-01" }, "since": "09:40" }
  ]
}
```

The full summary covers five sites, nineteen docks, seventeen forklifts and the trucks currently on the map,
which comes to a few kilobytes of JSON.

### The postMessage protocol

This is what the SDK speaks. A host that cannot load the SDK can speak it directly. Every message is an
object with `lindworm: 1`.

Request, from the framing page to the view. `params` is the array of arguments, in order:

```json
{ "lindworm": 1, "id": 7, "method": "select", "params": [{ "kind": "truck", "id": "TRK-2148" }] }
```

Response, from the view to the framing page. `id` is the one from the request; a method that returns nothing
gives `null`:

```json
{ "lindworm": 1, "id": 7, "ok": true, "result": true }
```

```json
{ "lindworm": 1, "id": 8, "ok": false, "error": "unknown method: fly" }
```

`command` answers when the owner of the world has answered, with the `CommandResult` as `result`:

```json
{ "lindworm": 1, "id": 9, "method": "command", "params": [{ "type": "truck.setHeld", "truckId": "TRK-2287", "held": true }] }
```

```json
{ "lindworm": 1, "id": 9, "ok": true, "result": { "ok": false, "reason": "invalid_state" } }
```

Note the two levels: the outer `ok` says the call was made, the inner one says whether the command was
accepted. `callTool` has the same two levels:

```json
{ "lindworm": 1, "id": 10, "method": "callTool", "params": ["find", { "query": "bluepeak", "kind": "truck" }] }
```

Event, from the view to the framing page:

```json
{ "lindworm": 1, "event": "selection", "data": { "kind": "truck", "id": "TRK-2148" } }
```

Callable methods are `getState`, `select`, `goToSite`, `showNetwork`, `setLanguage`, `setTheme`, `setLens`,
`enterSite`, `exitSite`, `showFloor`, `hide`, `setTour`, `startReplay`, `stopReplay`, `levers`, `project`, `command`,
`tools` and `callTool`.

### Origin trust

The view answers a message only if all of these hold:

- it comes from the window that directly frames the view (`window.parent`);
- it has `lindworm: 1` and a string `method`;
- its origin is the view's own origin, or one of the trusted origins.

Anything else is ignored without a reply. Origins are matched whole: scheme, host and port, no prefixes and
no sub-domain wildcards.

Trusted origins can be listed in two places, and the two lists are added together:

```
VITE_EMBED_ORIGINS=https://erp.example.com,https://crm.example.com
```

at build time, or in the deployment config, which needs no rebuild:

```json
{ "embedOrigins": ["https://erp.example.com", "https://crm.example.com"] }
```

The list is deliberately not a URL parameter. The framing page chooses the URL of the frame, so a parameter
would let any page that frames the view name itself as trusted. A trusted origin can send operator commands
(unless the view is read-only), so list only hosts that are allowed to operate the yard, and treat write
access to `lindworm.config.json` on the server accordingly.

The bridge decides who may *talk* to the view. It does not decide who may *display* it. To stop other sites
from framing the view at all, the pages have to be served with a `Content-Security-Policy` header, which the
browser enforces:

```
Content-Security-Policy: frame-ancestors 'self' https://erp.example.com https://crm.example.com
```

The standalone reference server sends this header when it is told who may frame the app, with
`--frame-ancestors` or the `FRAME_ANCESTORS` environment variable:

```bash
node dist-api/standalone.js --static dist --frame-ancestors "'self' https://erp.example.com"
```

- The value is a CSP source list, separated by spaces or commas. Each entry is `'self'`, `'none'`, `*`, or an
  `http://` or `https://` origin, which may contain `*` and a port.
- Without the option the header is not sent, and anyone may frame the app.
- If any entry is not a valid source, the server sends `frame-ancestors 'none'` instead, so that a mistake
  closes the door and does not open it. It says so on the console at start-up.
- The header goes on pages (`.html` files, including the app shell served for deep links). The server also
  sends `X-Content-Type-Options: nosniff` on every static file and `Referrer-Policy: no-referrer` on pages.

The list of frame ancestors and the list of trusted origins are separate settings and usually name the same
hosts: the first is enforced by the browser before the view loads, the second by the view for each message.
Behind another web server, set the header there.

### Handshake

The SDK takes care of this. For a host that speaks the protocol itself:

The bridge is installed when the app mounts, which is a moment after the frame's document has loaded. A
message posted before that is lost, and it gets no reply. Events are posted to the parent only once the view
knows which origin to address them to, which is:

- immediately, if the parent is on the view's own origin;
- immediately, if exactly one origin is trusted;
- otherwise, from the first trusted message the parent sends.

So the reliable handshake is the one the SDK uses: send `getState` and repeat it until a reply arrives. That
both finds out that the view is up and tells the view where to send events.

```js
const origin = 'https://yard.example.com'
const frame = document.getElementById('yard')
const pending = new Map()
let seq = 0

function call(method, params = [], timeout = 8000) {
  return new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => pending.delete(id) && reject(new Error(`${method} timed out`)), timeout)
    pending.set(id, { resolve, reject, timer })
    frame.contentWindow.postMessage({ lindworm: 1, id, method, params }, origin)
  })
}

window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.origin !== origin || e.data?.lindworm !== 1) return
  const m = e.data
  const waiting = pending.get(m.id)
  if (waiting) {
    pending.delete(m.id)
    clearTimeout(waiting.timer)
    m.ok ? waiting.resolve(m.result) : waiting.reject(new Error(m.error))
  } else if (m.event) onEvent(m.event, m.data) // selection, site, alerts
})

async function ready(deadline = Date.now() + 20000) {
  for (;;) {
    try {
      return await call('getState', [], 700)
    } catch (error) {
      if (Date.now() > deadline) throw error
    }
  }
}
```

`onEvent` is the host's own function.

### Worked example

`embed-demo.html`, at the root of the repository, is a complete stand-in host application in one file,
written without a framework. It is a second entry of the Vite build, so it is served at `/embed-demo.html`:
`http://localhost:5173/embed-demo.html` under `npm run dev`, and `http://localhost:8787/embed-demo.html` under
`npm run serve` or the Docker image.

It imports the SDK, calls `embed` with `ui: 'compact'`, and waits for `ready`. Buttons call `goToSite`,
`showNetwork`, `enterSite` and `exitSite`, `setTheme` and `setLanguage`. Two lists, alerts and trucks, are
drawn from `getState()`, refreshed every two seconds and on every event, and clicking a row calls `select`.
The last event received is shown as JSON, starting with the names returned by `tools()`. The client is also
put on `window.yard`, to try from the browser console. Because the host page and the view share an origin
there, it works without any trusted origins being listed.

### Tools for an assistant

No assistant ships with Lindworm. What ships is the host API described as tools: named calls with a JSON
Schema for their arguments, which is the form a language model's tool or function calling takes. An assistant
that lives in the host product can be handed these and can then read the yard, point the view at things and,
if allowed, operate it.

`tools()` returns the definitions and `callTool(name, input)` runs one. Both are on `window.Lindworm`, on the
SDK client, and callable over `postMessage`.

```ts
interface ToolSpec {
  name: string
  description: string
  input_schema: JsonSchema                 // type: 'object', properties, required, additionalProperties: false
  effect: 'read' | 'view' | 'operation'
}

type ToolResult = { ok: true; result: unknown } | { ok: false; error: string }
```

Both types are in `src/embed/toolSpec.ts` and are exported by the SDK.

`effect` says what calling the tool does, so that a host can decide what needs a person's say-so:

| `effect` | Meaning |
| --- | --- |
| `read` | Looks. Changes nothing |
| `view` | Changes what is on screen. Changes nothing in the business |
| `operation` | Changes what happens in the yard. In live mode, that means in the backend |

The tools of the view are in `src/embed/tools.ts`, and the operations are the domain's: the warehouse's four
(`OPERATION_TOOLS` in `src/domains/warehouse/protocol/tools.ts`), or `operate` (`id`, `command`) for a model that has
commands.

| Tool | Arguments | Effect | What it does |
| --- | --- | --- | --- |
| `get_state` | none | read | Returns the [state summary](#the-state-summary) |
| `find` | `query` (string), optional `kind` | read | Finds things by any text that identifies them: an id, a site name, a carrier, a driver, a shipment number, a product. Returns up to 12 hits, each `{ ref, code, text }`, where `ref` is what `select` takes |
| `select` | `kind`, `id` | view | Selects something: the camera glides to it and its detail card opens |
| `clear_selection` | none | view | Clears the selection |
| `go_to_site` | `site` | view | Moves the view to a site, out in its yard |
| `show_network` | none | view | Zooms out to all sites |
| `enter_building` | `site` | view | Steps inside a site's building |
| `exit_building` | none | view | Steps back out to the yard |
| `show_floor` | `site`, optional `floor` | view | Shows one storey of a building, or the whole of it (models with storeys only) |
| `show_past` | `minutes_ago` | view | Shows the past the view has watched |
| `back_to_now` | none | view | Shows the present again |
| `busiest_spots` | optional `count` (`passes`, `minutes`), `kind`, `site` | read | Says where it has been busy: up to three spots, each with what stands next to it, and between when it was counted |
| `what_if` | `minutes`, a lever or more, optional `site` | read | Runs the world forward with changed assumptions and gives the figures beside those with everything as it is |
| `set_dock_closed` | `dock_id`, `closed` | operation | Closes a bay to new trucks, or reopens it |
| `set_truck_held` | `truck_id`, `held` | operation | Holds an inbound truck at the gate, or releases it |
| `depart_truck_now` | `truck_id` | operation | Sends a part-worked truck away with what it has |
| `set_forklift_resting` | `forklift_id`, `resting` | operation | Sends a forklift to charge until full (no new jobs meanwhile), or puts it back on call |

`kind` is one of the domain's kinds, for the warehouse `site`, `truck`, `forklift`, `pallet`, `dock`, `charger` and
`container`; `site` is one of the deployment's sites. In the warehouse `find` searches sites, trucks, docks, forklifts, pallets and containers; it is the same
search as the search box (`src/domains/warehouse/sim/search.ts`).

A deployment can add tools of its own beside these, with a script; they are listed, checked and run
in the same way. See [EXTENDING.md](EXTENDING.md#a-tool).

How `callTool` behaves:

- It never throws. An unknown tool, a missing or mistyped argument, an unknown field, or something that does
  not exist comes back as `{ ok: false, error }` with a message a model can act on, for example
  `no truck with id "TRK-0000"; use find to look it up`.
- Input is checked against the tool's schema before anything runs (`checkInput`).
- An operation tool is turned into the command it stands for (`toCommand`) and sent the same way a button
  sends it. An accepted command answers `{ ok: true, result: 'accepted; the change will appear in get_state
  shortly' }`. A rejected one answers `{ ok: false, error: 'rejected: invalid_state' }`, with the contract's
  reason.
- In a [read-only](#read-only-mode) view `tools()` leaves the operation tools out, and one called by name
  all the same answers `rejected: forbidden`.

Model APIs take the definitions without the `effect` field. `toAnthropicTools` and `toOpenAITools` in
`src/embed/toolSpec.ts` produce the two common shapes (`{ name, description, input_schema }`, and
`{ type: 'function', function: { name, description, parameters } }`). The SDK module exports both.

#### A loop, as a sketch

The following shows the shape of an assistant loop with the Anthropic Messages API. It is a sketch that has
not been run. It also puts two things in one place that a real product keeps apart: the model call belongs on
the host's server, where the API key is, and the tool calls happen in the page that holds the view.

```js
import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()
const specs = await yard.tools() // yard is the SDK client, or window.Lindworm
const tools = toAnthropicTools(specs) // from the SDK module: drops `effect`, which the API does not take
const effect = Object.fromEntries(specs.map((tool) => [tool.name, tool.effect]))

const messages = [{ role: 'user', content: 'Which bay is free at Northgate? Show me.' }]

for (;;) {
  const response = await client.messages.create({ model: 'claude-opus-5-5', max_tokens: 16000, tools, messages })
  messages.push({ role: 'assistant', content: response.content })
  if (response.stop_reason !== 'tool_use') break // the model has answered, or stopped for another reason

  const results = []
  for (const block of response.content) {
    if (block.type !== 'tool_use') continue
    // Anything that changes the yard waits for a person.
    const allowed = effect[block.name] !== 'operation' || (await askThePerson(block.name, block.input))
    const answer = allowed ? await yard.callTool(block.name, block.input) : { ok: false, error: 'the operator declined' }
    results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(answer), is_error: !answer.ok })
  }
  messages.push({ role: 'user', content: results }) // every result of the turn in one message
}
```

`askThePerson` is the host's own confirmation step. Recommendations for a real one:

- Ask a person before running any tool whose `effect` is `operation`. Tools with `read` and `view` effects
  cannot change the business and can run unattended.
- The view has no notion of users or permissions. Whatever may reach the host API may call the operation
  tools, unless the view is read-only. Who is allowed to do what is for the host and the backend to decide.
- Accepted is not done. After an operation tool, the model should call `get_state` again before telling the
  user what happened; the tool's answer says so.
- For an assistant that only answers questions, embed the view read-only, or offer the model only the tools
  whose effect is not `operation`.

## Part C: use it from an MCP client

### What it is

`server/mcp.ts` is a [Model Context Protocol](https://modelcontextprotocol.io) server. It gives an assistant
that has no 3D view (Claude Code, Claude Desktop, Codex, anything that speaks MCP) the yard to reason about
and the four operator commands to act with.

It talks to the backend contract over HTTP: `GET /snapshot` to read and `POST /commands` to act. It does not
talk to the browser view, so it works with no view open and it cannot move a camera. A view in live mode and
the MCP server pointed at the same backend see the same yard, and a command sent through one shows up in the
other.

The same server offers any modelled twin: give it the address of its gateway, such as
`http://localhost:8787/api/v2/factory`, and it describes its tools from what the gateway says there is.

The protocol itself is in `server/mcpCore.ts`, which touches neither a process nor a network and is what the
tests exercise; what can be asked is in `server/mcpWarehouse.ts` and `server/mcpTwin.ts`. `server/mcp.ts` puts it on
stdio: one JSON-RPC message per line in, one per line out.
Anything meant for a person goes to stderr.

### Running it

Build it once. The result is a single file with no dependencies beyond Node.js:

```bash
npm run build:mcp    # writes dist-mcp/mcp.js
```

It needs a backend to talk to. With the reference backend, in another terminal:

```bash
npm run api          # http://localhost:8787/api/v1
```

Then register the server with the MCP client, giving the absolute path to the built file. For Claude Code:

```bash
claude mcp add lindworm -- node /absolute/path/to/dist-mcp/mcp.js
```

For a client that is configured with a JSON file, the entry has this general shape:

```json
{
  "mcpServers": {
    "lindworm": {
      "command": "node",
      "args": ["/absolute/path/to/dist-mcp/mcp.js"],
      "env": {
        "LINDWORM_API": "http://localhost:8787/api/v1",
        "LINDWORM_READ_ONLY": "1"
      }
    }
  }
}
```

Options, as flags or environment variables:

| Flag | Environment variable | Default | Effect |
| --- | --- | --- | --- |
| `--api <url>` | `LINDWORM_API` | `http://localhost:8787/api/v1` | Base URL of the warehouse's backend, or of a modelled twin's gateway (`…/api/v2/{model}`) |
| `--read-only` | `LINDWORM_READ_ONLY=1` | off | Offer the read tools only |
| | `LINDWORM_API_TOKEN` | none | Sent with every request as `Authorization: Bearer …`, for a backend behind a proxy that signs programs in. Of a modelled twin the assistant is then offered the commands [that caller may give](MODELS.md#who-may-give-which-command) |

`npm run mcp` builds the server and runs it, which is convenient for trying it by hand. Do not use it as the
command in an MCP client: npm prints its own lines on stdout, and stdout is the protocol. Point the client at
`node dist-mcp/mcp.js`.

To check that it starts, without any client:

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist-mcp/mcp.js
```

### Tools

For a modelled twin:

| Tool | Arguments | Effect | What it does |
| --- | --- | --- | --- |
| `get_overview` | none | read | The clock, the figures of the whole and of each place, how many things of each type there are and in what state, open alerts, latest events, and whether it is a demo (`GET /overview`) |
| `list_things` | optional `type`, `place`, `status`, `id` | read | Things with their state and readings (`GET /things`); a reading nobody has reported is `null` |
| `show_map` | optional `place`, `thing` | view | Shows the person a live map in the conversation (`GET /map`); the model is told in a sentence what is on it. Offered only to a client that shows pages, see [below](#the-map-in-the-conversation) |
| `operate` | `id`, `command` | operation | Gives one of the model's commands to one thing. Offered only where the model has commands |

For the warehouse:

| Tool | Arguments | Effect | What it does |
| --- | --- | --- | --- |
| `get_yard_overview` | optional `site` | read | A summary of the backend's snapshot: the clock; each site's fill, stock, on-time figure, low-stock products, trucks docked (at a bay or reversing into one) and inbound (on the road or at the gate), bays in use (`docksInUse`, with a truck docked or reversing in, as the interface counts them) and closed; every truck, dock and forklift (with `site`, that site's only); the eight latest events |
| `list_trucks` | optional `site`, optional `status` (`enroute`, `gate`, `docking`, `docked`) | read | The trucks, filtered; `docked` also lists trucks reversing into their bay (status `docking`), as `trucksDocked` counts them |
| `find_free_docks` | optional `site` | read | The ids of bays that are open and have no truck on them or booked for them |
| `set_dock_closed` | `dock_id`, `closed` | operation | Closes a bay to new trucks, or reopens it |
| `set_truck_held` | `truck_id`, `held` | operation | Holds an inbound truck at the gate, or releases it |
| `depart_truck_now` | `truck_id` | operation | Sends a part-worked truck away with what it has |
| `set_forklift_resting` | `forklift_id`, `resting` | operation | Sends a forklift to charge until full (no new jobs meanwhile), or puts it back on call |

The four operation tools are the same definitions the view offers (`OPERATION_TOOLS` in
`src/domains/warehouse/protocol/tools.ts`). The read tools are different from the view's, because they summarise a backend
snapshot (`summariseSnapshot`) and not the view's state: truck statuses here are the contract's (`docked`,
not `working`), and there are no alerts, which only the view derives.

Results are text. A read tool returns JSON as text. An accepted command returns "Accepted. The change will
show in get_yard_overview shortly." A rejected command, a bad argument and an unreachable backend each come
back as a tool result marked as an error, with a message the model can read, not as a protocol error.

Each tool is listed with a title and hints: the read tools are marked read-only, every tool except
`depart_truck_now` is marked idempotent, and `depart_truck_now` is marked destructive (the pallets not yet
moved stay behind, and it cannot be undone).

### Offering the read tools only

With `--read-only` (or `LINDWORM_READ_ONLY=1`) the server lists the read tools only, and a call to an
operation tool answers "Unknown tool". Like the view's read-only mode, this limits what this server offers.
It is not access control on the backend.

### The map in the conversation

A client that supports the [MCP Apps extension](https://modelcontextprotocol.io/extensions/apps/overview) can show a page of the server's
in the conversation. For a modelled twin that page is a map: every thing from above in the colour of its state, the open alerts,
and the figures of whichever is picked. While it is on screen it asks for the state again every five seconds, through the client.
It tells the assistant what the person has picked, so that "why is this one red?" can be answered. It gives no commands: those stay
with `operate`, where the client asks the person first.

- The page is one HTML document inside `dist-mcp/mcp.js` (`server/mapView/`). It declares no outside address, so the client lets it load
  nothing and reach nothing; what it knows comes from `show_map`.
- It follows the client's light or dark theme, colours and font, and says its own few words in English or Chinese. Names come from the model.
- Of a building it shows one storey at a time. A map lists at most 1,000 things, those with an alert first, and says how many are left out.
- Something nobody has reported yet is drawn as an outline, where the model puts it.
- The warehouse has no such map: its contract does not say where the bays are.

### Protocol details

- JSON-RPC 2.0 over stdio, one message per line. A batch is answered as a batch.
- Protocol revision `2026-07-28`, which has no handshake: every request names it in its `_meta`, with what the client can do. For
  clients before it, `initialize` with `2025-11-25`, `2025-06-18`, `2025-03-26` or `2024-11-05`; one that asks for another is offered
  the newest of these. A request shows by itself which of the two it is, so both work side by side.
- Methods: `server/discover`, `tools/list`, `tools/call`, for a model `resources/list` and `resources/read` as well, and with a handshake
  `initialize` and `ping`. Notifications are accepted and not answered. Any other method answers "Method not found".
- Its only resource is the page of the map, and there are no prompts.
- It sends no credentials to the backend and has no authentication of its own. Run it on the machine of the
  person using it, against a backend that person may use. See [SECURITY.md](../SECURITY.md).

### What has and has not been verified

- Unit tests (`server/mcp.test.ts`, `server/map.test.ts`) cover requests with and without a handshake, the tool list, read-only mode, each read tool,
  rejected commands, bad arguments, an unreachable backend, and the HTTP client against the contract's status
  codes.
- The built server has been driven over stdio with JSON-RPC against the reference backend.
- `e2e/conversation.spec.ts` checks the map in Chromium, Firefox and WebKit, in a frame with the restrictions the extension asks of a client.
- The protocol's own client library (`@modelcontextprotocol/client` 2) has read tools, answers and the page from it in both ways, and
  the extension's (`@modelcontextprotocol/ext-apps` 2.2) has shown the map. Claude Code 2.1 connects to it (`claude mcp list`); no conversation
  has been held through it there.
- It has not yet been tried inside Claude Desktop, claude.ai or Codex, so the map has not been seen in a real conversation.
