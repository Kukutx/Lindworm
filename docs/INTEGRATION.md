# Integration guide

There are two ways to connect WareTrack to something else, and they are independent of each other.

- [Part A](#part-a-backend-contract) is for a team that owns operational data and wants the view to show it:
  the backend contract.
- [Part B](#part-b-embedding) is for a team that owns a product and wants the view inside it: embedding and
  the host API.

The types quoted here are in `src/protocol/contract.ts` (Part A) and `src/embed/bridge.ts` (Part B). When
this document and the code disagree, the code is right.

## Part A: backend contract

### The idea

The backend owns *business state*: which truck is booked on which dock, how far its loading has got, whether
a bay is closed, which forklift is assigned to which truck. It does not need to know where anything is in
the yard. The client owns the choreography and animates vehicles along its own routes until the picture
matches what was reported.

Four rules follow from that.

1. **Business state only.** No coordinates, headings or speeds in any message.
2. **Whole entities.** Every message carries the full current state of one truck, dock, forklift, charger or
   site, never a field-level diff. A repeated, late or coalesced message is harmless.
3. **Commands are requests.** The client changes nothing locally. The answer says whether the request was
   accepted; the change itself arrives on the stream.
4. **Events are a code plus parameters**, not prose. The client words them in the operator's language.

Times are minutes since local midnight at the site (09:40 is `580`) and may be fractional.

### Endpoints

All paths are under one base, `/api/v1` by default. A machine-readable description is in
[openapi.yaml](openapi.yaml).

| Method and path | Purpose | Response |
| --- | --- | --- |
| `GET /api/v1/snapshot` | Full state, taken on connect and after every reconnect | `200` with a `Snapshot` |
| `GET /api/v1/stream` | Changes as they happen | `200`, `text/event-stream`, one `Sequenced` message per `data:` line |
| `POST /api/v1/commands` | An operator action | `200`, `400`, `404` or `409` with a `CommandResult` |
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
    { "id": "FL-01", "battery": 75, "movesToday": 28, "status": "working", "truckId": "TRK-2051", "operator": "Sam Haddad" }
  ],
  "trucks": [
    {
      "id": "TRK-2051",
      "siteId": "WH-01",
      "dockId": "WH-01:Bay 1",
      "carrier": "waretrack",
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
| `TruckState.etaMinutes` | Optional, while `enroute`: minutes until the gate. The client uses it to place a truck along its approach |
| `ForkliftState.status` | `charging`, `working` or `resting` (stood down by an operator) |
| `ForkliftState.truckId` | The truck it serves while `working`, otherwise `null`. The client treats this as the assignment |
| `SiteState.onTime` | On-time delivery over the last 30 days, percent |
| `EventState.id` | Monotonically increasing; the client de-duplicates on it and keeps the 40 most recent |
| `EventState.ref` | What the entry is about; clicking the entry selects it |

### Identifiers

Ids are stable strings chosen by the backend, with one constraint for now: site, dock, forklift and charger
ids must match the layout the client is configured with (`src/data/sites.ts`, see
[what the contract does not cover](#what-the-contract-does-not-cover-yet)). A message about an id the client
does not know is ignored.

| Entity | Form used by the client's layout | Example |
| --- | --- | --- |
| Site | `WH-01` to `WH-05` | `WH-03` |
| Dock | `<site>:<bay label>` | `WH-01:Bay 1`, `WH-04:Out 2` |
| Charger | `<site>:C<n>` | `WH-02:C3` |
| Forklift | `FL-<nn>`, numbered across sites in order | `FL-07` |
| Truck, shipment | Free; the backend's own | `TRK-2148`, `SHP-78448` |

`carrier` should be one of the carrier ids in `src/data/catalog.ts` (`waretrack`, `nordline`, `cargoviva`,
`bluepeak`) and `product` one of its product keys, because liveries and pallet looks are keyed on them. The
view does not fail on anything else: a truck with an unknown carrier is drawn in the first carrier's livery,
an inventory line with an unknown product is left out of the list, and each is reported once on the browser
console (`src/sim/remote.ts`). Adding a carrier or a product to the catalogue is a client change.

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

data: {"type":"truck","truck":{"id":"TRK-2051","siteId":"WH-01","dockId":"WH-01:Bay 1","carrier":"waretrack","driver":"Maya Reyes","plate":"KTR-4410","flow":"outbound","status":"docked","held":false,"palletsDone":3,"palletsTotal":6,"capacity":7,"shipment":{"id":"SHP-78442","customer":"Northwind Supply","destination":"Philadelphia, PA","confirmedAt":412,"pickedAt":503,"loadedAt":551,"transitAt":572}},"seq":120}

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

type RejectReason = 'not_found' | 'invalid_state' | 'invalid' | 'network'
type CommandResult = { ok: true } | { ok: false; reason: RejectReason }
```

`ok: true` means accepted, not done. The response body is a `CommandResult` in every case:

| HTTP status | Body | Meaning |
| --- | --- | --- |
| `200` | `{ "ok": true }` | Accepted. The change will arrive on the stream |
| `400` | `{ "ok": false, "reason": "invalid" }` | The request is malformed: not JSON, an unknown `type`, a field of the wrong type, or a body over 16 KiB |
| `404` | `{ "ok": false, "reason": "not_found" }` | The dock, truck or forklift does not exist, or no longer does |
| `409` | `{ "ok": false, "reason": "invalid_state" }` | It exists, but the action does not apply right now |

`network` is never sent by a server. The client produces it when the request did not get an answer, and it
treats any status other than the four above as that case. The reference server answers `500` with
`{ "ok": false, "error": "..." }` if it fails internally.

What each command does in the reference backend (`src/sim/commands.ts`), which is the behaviour a real
backend should match:

| Command | Effect | `invalid_state` when |
| --- | --- | --- |
| `dock.setClosed` | Closes a bay to new bookings, or reopens it. A truck already assigned still finishes | never |
| `truck.setHeld` | Holds a truck at the gate until released | the truck has passed the gate |
| `truck.departNow` | Sends a docked truck away with what it has: the remaining pallets are dropped from the visit | the truck is not docked, or has nothing left to do |
| `forklift.setResting` | Stands a forklift down to recharge (its truck is handed to another), or puts it back on call | never |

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
entry's marker.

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

The wording for each code is in `eventText` in `src/sim/wording.ts`. Alerts are not sent by the backend at
all: the client derives them from state (see [ARCHITECTURE.md](ARCHITECTURE.md#derived-state)).

### Pointing the app at a backend

| Setting | Where | Effect |
| --- | --- | --- |
| `?source=live` | URL | Follow a backend for this page load |
| `VITE_WORLD_SOURCE=live` | Build time | Follow a backend by default |
| `VITE_API_BASE` | Build time | Base URL of the contract endpoints. Default `/api/v1`, the same origin as the app |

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

The standalone server takes `--port` or `PORT` (default 8787), `--static` or `STATIC_DIR` (a folder of static
files to serve as well, none by default) and `CORS_ORIGIN` (the value of `Access-Control-Allow-Origin`,
default `*`).

If the backend is on another origin it must allow cross-origin `GET` requests and a `POST` with
`Content-Type: application/json`, which is preflighted. The client sends no cookies, tokens or other
credentials. Until it does, the practical way to put it in front of an authenticated backend is to serve the
app and the API from one origin behind something that handles sign-in.

### Writing another transport

The live source does not know about HTTP. It talks to a `Feed`:

```ts
interface Feed {
  snapshot(): Promise<Snapshot>
  subscribe(onMessage: (m: Sequenced) => void, onLink?: (up: boolean) => void): () => void
  send(command: Command): Promise<CommandResult>
}
```

`httpFeed` in `src/sim/feeds.ts` is the implementation over `fetch` and `EventSource`, in under thirty lines.
To use WebSocket, MQTT or anything else, write another function that returns a `Feed` next to it and pass it
to `createLiveSource` in `src/main.tsx` in place of `httpFeed(...)`.

What an implementation must do:

- `subscribe` starts delivering messages and returns a function that stops. It must call `onLink(true)`
  every time the connection comes up, including the first time, because that call is what makes the source
  take a snapshot. It should call `onLink(false)` when the connection drops, and reconnect by itself.
- `snapshot` resolves with the full state or rejects. A rejection marks the link offline.
- `send` resolves with the backend's `CommandResult` whenever the backend answered, including a rejection. It
  rejects only when the backend could not be reached; the source turns that into
  `{ ok: false, reason: 'network' }`.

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
      if (res.ok || res.status === 400 || res.status === 404 || res.status === 409) return res.json()
      throw new Error(`command failed: ${res.status}`)
    },
  }
}
```

`src/sim/source.test.ts` shows a third feed: an in-process one that connects a client to the reference
backend without any network, which is also a convenient way to test a backend adapter.

### What the contract does not cover yet

- **Site geometry and layout.** Where the doors, bays, chargers, gates and staging slots are, and what each
  building looks like, is client data in `src/data/sites.ts`. The contract only refers to them by id. Showing
  a different network means editing that file.
- **Pallets and containers.** Staged pallets in the yard and sea containers are seeded locally in
  `src/sim/world.ts`. The backend reports pallet counts per truck and stock per site, not individual pallets.
- **Authentication.** There is none: no login, no tokens, no roles, and the reference server accepts commands
  from anyone who can reach it.
- **History.** A snapshot carries the recent activity feed and nothing older. The dock timeline's record
  starts when the view connects, and there is no replay of past states.
- **Time scale.** Between `clock` messages the client advances its clock at one simulated minute per five
  real seconds (`SECONDS_PER_SIM_MINUTE` in `src/sim/world.ts`), which is the rate the reference backend
  runs at. The same constant converts `etaMinutes` into a position along the approach road. A backend that
  runs in real time needs that constant changed.
- **Carriers and products.** The sets are fixed in `src/data/catalog.ts`.

## Part B: embedding

### How much interface to draw

| URL | What is drawn | Intended for |
| --- | --- | --- |
| `?ui=full` (default) | Everything: top bar, KPI cards, detail card, camera controls, minimap, shipment tracker, operations panel | The view on its own |
| `?ui=compact` | The scene, the detail card, the camera controls (zoom, turn, home, lens, step inside) and short messages | A panel inside another product |
| `?ui=none` | The scene alone | A host that draws its own interface and drives the view through the bridge |

Keyboard shortcuts work in every mode. Search, the tour button, the screenshot button and the full-screen
button are part of the full interface only. `?stats` adds the frame-rate readout in the `full` and `compact`
modes.

### Deep-link parameters

A link carries only what differs from the default view. Unknown parameters and unknown values are ignored,
never an error.

| Parameter | Values | Effect |
| --- | --- | --- |
| `site` | `WH-01` to `WH-05` | Open on a site |
| `view` | `network` | Open on the network overview |
| `select` | `kind:id`, with kind one of `site`, `truck`, `forklift`, `pallet`, `dock`, `charger`, `container` | Select an entity and go to its site, for example `?select=truck:TRK-2148` or `?select=dock:WH-01:Bay+1` |
| `tab` | `docks`, `forklifts`, `trucks`, `timeline` | Tab of the operations panel |
| `lens` | `iso` or `isometric`; `persp` or `perspective` | Camera lens. Perspective is the default |
| `inside` | `WH-01` to `WH-05` | Open inside a building |
| `lang` | `en`, `zh` | Interface language |
| `theme` | `light`, `dark` | Theme |
| `tour` | present, `1` or `true` | Start the unattended tour |
| `ui` | `full`, `compact`, `none` | See above |
| `source` | `live` | Follow a backend |
| `stats` | present | Show the frame-rate readout |

While the page is open the view keeps `site`, `view`, `select`, `tab`, `lens` and `inside` in the address bar
up to date with `history.replaceState`, and leaves every other parameter as it was. Language and theme are
read from a link but never written to one, so a shared link opens in the reader's own. A linked selection in
live mode is applied once the world holds the entity; the view keeps trying for the first few seconds.

Without `lang` and `theme`, the view uses the last choice stored in the browser, and otherwise the browser's
language and the system colour scheme.

### The host API

`window.WareTrack` is installed when the app mounts. The same methods are available over `postMessage` from
a framing page, except `on`, which is replaced by events posted to the parent.

| Method | Returns | What it does |
| --- | --- | --- |
| `version` | `1` | The bridge version (a property, not a method) |
| `getState()` | `StateSummary` | A compact summary of the yard and of the view; see below |
| `select(ref)` | `boolean` | Selects an entity and flies to it. `ref` is `{ kind, id }`; `null` clears the selection. Returns `false` if the entity does not exist. Selecting a site goes to that site |
| `goToSite(id)` | `boolean` | Flies to a site's home view. `false` for an unknown id |
| `showNetwork()` | nothing | Zooms out to the network overview |
| `setLanguage(lang)` | nothing | `'en'` or `'zh'`. Anything else is ignored |
| `setTheme(theme)` | nothing | `'light'` or `'dark'`. Anything else is ignored |
| `setLens(lens)` | nothing | `'perspective'` or `'isometric'`. Anything else is ignored |
| `enterSite(id)` | `boolean` | Steps inside a site's building. `false` for an unknown id |
| `exitSite()` | nothing | Steps back out to the yard |
| `setTour(on)` | nothing | Starts or stops the unattended tour |
| `command(command)` | `Promise<CommandResult>` | Sends an operator command (the `Command` type from Part A) to whoever owns the world, exactly as the detail cards do |
| `on(event, handler)` | unsubscribe function | Subscribes to an event. In-page only |

`enterSite` and `exitSite` run a short transition, so the `inside` field of the state changes about a
quarter of a second after the call.

Events:

| Event | Data | When |
| --- | --- | --- |
| `ready` | `{ version }` | Once, when the bridge is installed |
| `selection` | `{ kind, id }` or `null` | The selection changes, from any cause |
| `site` | `{ site, network, inside }` | The active site, the overview flag or the entered building changes |
| `alerts` | The `alerts` array of the state summary | The set of alerts, or the severity of one, changes. Checked about once a second |

In the same page:

```js
const wt = window.WareTrack

const state = wt.getState()
const free = state.docks.filter((d) => d.site === 'WH-02' && !d.closed && !d.truck)
if (free.length) wt.select({ kind: 'dock', id: free[0].id })

const result = await wt.command({ type: 'dock.setClosed', dockId: 'WH-02:Bay 3', closed: true })
if (!result.ok) console.warn('refused:', result.reason)

const off = wt.on('alerts', (alerts) => console.log(alerts.length, 'alerts'))
off() // stop listening
```

### The state summary

`getState()` returns plain data that survives `JSON.stringify` unchanged.

```ts
interface StateSummary {
  version: number
  clock: string          // local time at the sites, "HH:MM"
  clockMinutes: number   // the same in minutes since midnight
  source: 'demo' | 'live'
  link: string           // demo | connecting | live | offline
  language: 'en' | 'zh'
  theme: 'light' | 'dark'
  view: { site: SiteId; network: boolean; inside: SiteId | null; selection: EntityRef | null }
  sites: { id; name; kind; fillPercent; stock; capacity; docksBusy; docksTotal; trucksOnSite; trucksInbound; alerts }[]
  docks: { id; site; label; closed; truck }[]
  trucks: { id; site; dock; carrier; flow; status; held; palletsDone; palletsTotal; minutesLeft }[]
  forklifts: { id; site; status; battery; truck; resting }[]
  alerts: { id; code; severity; text; ref; since }[]
}
```

Notes on the values:

- `trucks[].status` is where the truck is on screen: `enroute`, `gate`, `docking`, `working` or `departing`.
  These are the view's own phases, not the contract's `TruckStatus`: a truck being worked on its bay is
  `working` here and `docked` in the contract.
- `trucks[].carrier` is the carrier's display name. `minutesLeft` is until arrival for a truck on the move
  and until the bay work is done for a truck being worked.
- `forklifts[].status` is the forklift's current step: `charging`, `toWork`, `toPick`, `pick`, `toDrop`,
  `drop`, `back` or `toCharger`. Treat anything other than `charging` and `toCharger` as working.
- `sites[].alerts` counts warnings and criticals, not notices.
- `alerts[].text` is worded in the current interface language. `code` and `severity` (`critical`, `warning`,
  `info`) are stable. `since` is `"HH:MM"`.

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
  "view": { "site": "WH-03", "network": false, "inside": null, "selection": { "kind": "truck", "id": "TRK-2148" } },
  "sites": [
    { "id": "WH-01", "name": "Riverside Hub", "kind": "Depot", "fillPercent": 78, "stock": 1410, "capacity": 1800, "docksBusy": 2, "docksTotal": 2, "trucksOnSite": 2, "trucksInbound": 0, "alerts": 1 }
  ],
  "docks": [{ "id": "WH-03:Bay 2", "site": "WH-03", "label": "Bay 2", "closed": false, "truck": "TRK-2148" }],
  "trucks": [
    { "id": "TRK-2148", "site": "WH-03", "dock": "WH-03:Bay 2", "carrier": "Bluepeak", "flow": "inbound", "status": "working", "held": false, "palletsDone": 4, "palletsTotal": 6, "minutesLeft": 5 }
  ],
  "forklifts": [{ "id": "FL-07", "site": "WH-03", "status": "toDrop", "battery": 76, "truck": "TRK-2148", "resting": false }],
  "alerts": [
    { "id": "low:WH-01:helmet", "code": "stock.low", "severity": "warning", "text": "Safety Helmet is running low at WH-01 · 212 units", "ref": { "kind": "site", "id": "WH-01" }, "since": "09:40" }
  ]
}
```

The full summary covers five sites, nineteen docks, seventeen forklifts and the trucks currently on the map,
which comes to a few kilobytes of JSON.

### The postMessage protocol

Every message is an object with `waretrack: 1`.

Request, from the framing page to the view. `params` is the array of arguments, in order:

```json
{ "waretrack": 1, "id": 7, "method": "select", "params": [{ "kind": "truck", "id": "TRK-2148" }] }
```

Response, from the view to the framing page. `id` is the one from the request; a method that returns nothing
gives `null`:

```json
{ "waretrack": 1, "id": 7, "ok": true, "result": true }
```

```json
{ "waretrack": 1, "id": 8, "ok": false, "error": "unknown method: fly" }
```

`command` answers when the owner of the world has answered, with the `CommandResult` as `result`:

```json
{ "waretrack": 1, "id": 9, "method": "command", "params": [{ "type": "truck.setHeld", "truckId": "TRK-2287", "held": true }] }
```

```json
{ "waretrack": 1, "id": 9, "ok": true, "result": { "ok": false, "reason": "invalid_state" } }
```

Note the two levels: the outer `ok` says the call was made, the inner one says whether the command was
accepted.

Event, from the view to the framing page:

```json
{ "waretrack": 1, "event": "selection", "data": { "kind": "truck", "id": "TRK-2148" } }
```

Callable methods are `getState`, `select`, `goToSite`, `showNetwork`, `setLanguage`, `setTheme`, `setLens`,
`enterSite`, `exitSite`, `setTour` and `command`.

### Origin trust

The view answers a message only if all of these hold:

- it comes from the window that directly frames the view (`window.parent`);
- it has `waretrack: 1` and a string `method`;
- its origin is the view's own origin, or one of the origins listed in `VITE_EMBED_ORIGINS` when the view was
  built.

Anything else is ignored without a reply. Origins are matched whole: scheme, host and port, no prefixes and
no sub-domain wildcards.

```
VITE_EMBED_ORIGINS=https://erp.example.com,https://crm.example.com
```

The list is a build-time setting and deliberately not a URL parameter. The framing page chooses the URL of
the frame, so a parameter would let any page that frames the view name itself as trusted. A trusted origin
can send operator commands, so list only hosts that are allowed to operate the yard.

The bridge decides who may *talk* to the view. It does not decide who may *display* it. To stop other sites
from framing the view at all, serve the built app with a `Content-Security-Policy` header as well:

```
Content-Security-Policy: frame-ancestors 'self' https://erp.example.com https://crm.example.com
```

The reference server does not set this header; add it in whatever serves `dist/` in production.

### Handshake

The bridge is installed when the app mounts, which is a moment after the frame's document has loaded. A
message posted before that is lost, and it gets no reply. Events are posted to the parent only once the view
knows which origin to address them to, which is:

- immediately, if the parent is on the view's own origin;
- immediately, if exactly one origin is listed in `VITE_EMBED_ORIGINS`;
- otherwise, from the first trusted message the parent sends.

So a host should wait for `ready` and also be prepared not to receive it:

```js
const origin = 'https://waretrack.example.com'
const frame = document.getElementById('yard')
const pending = new Map()
let seq = 0

function call(method, ...params) {
  return new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    frame.contentWindow.postMessage({ waretrack: 1, id, method, params }, origin)
    setTimeout(() => pending.delete(id) && reject(new Error(`${method} timed out`)), 4000)
  })
}

window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.origin !== origin || e.data?.waretrack !== 1) return
  const m = e.data
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id)
    pending.delete(m.id)
    return m.ok ? p.resolve(m.result) : p.reject(new Error(m.error))
  }
  if (m.event === 'ready') start()
  else if (m.event) onEvent(m.event, m.data)
})

// If `ready` was missed or never sent, the first call that gets an answer does the same job.
frame.addEventListener('load', () => setTimeout(start, 1500))
```

Here `start` is the host's own function, guarded so that it runs once, and `onEvent` handles `selection`,
`site` and `alerts`. A host that cannot rely on `ready` at all can instead repeat `getState` until a reply
arrives.

### Worked example

`public/embed-demo.html` is a complete stand-in host application in one file, written without a framework.
It is served at `/embed-demo.html`: `http://localhost:5173/embed-demo.html` under `npm run dev`, and
`http://localhost:8787/embed-demo.html` under `npm run serve` or the Docker image.

It frames the view with `./?ui=compact` and uses the handshake above. Buttons call `goToSite`,
`showNetwork`, `enterSite` and `exitSite`, `setTheme` and `setLanguage`. Two lists, alerts and trucks, are
drawn from `getState()`, refreshed every two seconds and on every event, and clicking a row calls `select`.
The last event received is shown as JSON. Because the host page and the view share an origin there, it works
without `VITE_EMBED_ORIGINS`.

### Driving it from an AI assistant

No AI integration ships with WareTrack. The host API is designed so that adding one is straightforward: an
assistant that lives in the host product can be given the state as context and the methods as tools.

**State as context.** `getState()` is a self-describing summary in plain JSON with stable ids, so it can be
placed in a model's context as it is. A question such as "which bay at Northgate is free?" can be answered
from `docks` alone: entries with `site: "WH-02"`, `closed: false` and `truck: null`. Alerts come with a
stable `code`, a `ref` to the entity concerned and a sentence in `text`.

**Methods as tools.** Each method takes a small, flat set of arguments and returns a plain result, which is
the shape tool or function definitions take. An illustrative mapping:

| Tool name | Arguments | Calls | What it does |
| --- | --- | --- | --- |
| `get_yard_state` | none | `getState()` | Returns the summary of sites, docks, trucks, forklifts and alerts |
| `show_entity` | `kind`, `id` | `select({ kind, id })` | Selects something and moves the camera to it; reports whether it exists |
| `go_to_site` | `site` | `goToSite(site)` | Moves the view to a site |
| `show_network` | none | `showNetwork()` | Zooms out to all sites |
| `step_inside` | `site` | `enterSite(site)` | Shows the inside of a site's building |
| `back_to_yard` | none | `exitSite()` | Returns to the yard |
| `set_dock_closed` | `dockId`, `closed` | `command({ type: 'dock.setClosed', ... })` | Closes a bay to new trucks, or reopens it |
| `set_truck_held` | `truckId`, `held` | `command({ type: 'truck.setHeld', ... })` | Holds a truck at the gate, or releases it |
| `depart_truck_now` | `truckId` | `command({ type: 'truck.departNow', ... })` | Sends a part-worked truck away |
| `set_forklift_resting` | `forkliftId`, `resting` | `command({ type: 'forklift.setResting', ... })` | Stands a forklift down, or puts it back on call |

One of them written out as a tool definition with a JSON Schema for its arguments. The field that holds the
schema is called `input_schema` or `parameters`, depending on the API:

```json
{
  "name": "set_truck_held",
  "description": "Hold an inbound truck at the gate, or release a held one. Only a truck that has not passed the gate can be held. Returns { ok: true } if accepted, or { ok: false, reason } where reason is not_found, invalid_state, invalid or network.",
  "input_schema": {
    "type": "object",
    "properties": {
      "truckId": { "type": "string", "description": "Truck id from get_yard_state, for example TRK-2287" },
      "held": { "type": "boolean", "description": "true to hold the truck, false to release it" }
    },
    "required": ["truckId", "held"]
  }
}
```

The host executes a tool call by calling the method, in the page or over `postMessage`, and returns the
result to the model unchanged. Three properties of the API help here:

- Results are explicit. A command that does not apply comes back as `{ ok: false, reason: 'invalid_state' }`
  rather than failing silently, so the model can tell the user why.
- Ids are checked. `select`, `goToSite` and `enterSite` return `false` for something that does not exist,
  and a command returns `not_found`.
- Repeating a set-style command is harmless.

Things the host remains responsible for:

- The navigation tools only move the camera. The four command tools change operational state, and in live
  mode they change it in the backend. Decide which of them a model may call without a person confirming.
- The view has no notion of users or permissions. Whatever may reach the bridge may send commands.
- Accepted is not done. After a command, read the state again before telling the user what happened.
