# WareTrack

An isometric 3D warehouse operations dashboard — a logistics network you manage like a strategy game.
React, TypeScript, React Three Fiber, Tailwind CSS and Framer Motion on Vite. Every object in the scene is
procedural Three.js geometry; nothing is downloaded at runtime.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production bundle
npm run lint
```

## What is in the scene

Five sites share one continuous city: Riverside Hub (depot), Northgate DC, Eastport Cold Chain,
Southfield Cross-Dock and Westgate Robotics Hub. Trucks arrive by road, check in at the gate, reverse onto
their bay, are loaded or unloaded pallet by pallet by forklifts, and leave. Southfield loads outbound trucks at
doors on its side wall; Eastport works from a raised dock. Forklifts return to their
chargers when the truck is done. The panels read that same simulation a few times a second.

## Controls

| Input | Action |
| --- | --- |
| Drag, arrow keys | Pan |
| Wheel, `+` / `−` | Zoom |
| Right-drag, Shift-drag, `Q` / `E`, rotate buttons | Turn the scene (elevation is fixed) |
| Click an object | Select it: detail card, world label, camera glide |
| Double-click an object | Zoom in on it |
| Click open ground, `Esc` | Clear the selection |
| Arrow button on a truck or forklift card, `F` | Follow it |
| `1`–`5`, `0` | Jump to a site, or the network overview |
| `H` | Home view of the active site |
| `Space`, speed buttons | Pause the simulation, or run it at 1×, 2× or 4× |
| `M` | Show or hide the network minimap (click or drag on it to fly there) |
| `P`, lens button | Switch between the perspective lens and true isometric |
| `/` | Global search |

Selectable: sites, dock bays, trucks, forklifts, pallets, chargers and sea containers. Hovering a row in the
operations panel highlights the same object in the scene. The bell opens the live activity feed.

## Running the yard

The detail cards carry operator actions that change the live simulation and are logged in the activity feed:

- **Dock bay** — close it to new trucks (the truck already assigned still finishes), or reopen it.
- **Truck** — hold an inbound truck at the gate and release it; send a part-worked truck on its way early.
- **Forklift** — stand it down to recharge (another one takes over the job), or put it back on call.

Each site opens from the side its yard reads best: Northgate and Westgate are viewed a quarter-turn round
from the others.

Below 1340 px of layout width the panels restack (KPI cards in a column, operations above the tracker), so the
dashboard stays usable in a narrow window.

## Layout

```
src/
  types/        domain models (Warehouse, Dock, Truck, Forklift, Pallet, Shipment, InventoryItem, …)
  data/         mock master data: sites and their yard layouts, carriers, products
  sim/          the live world: seeding, routes, truck and forklift state machines, world sources,
                commands, view helpers and wording
  protocol/     the backend contract: snapshot, stream messages, commands
  backend/      reference backend that speaks the contract (dev only)
  i18n/         interface language: t() and the Chinese dictionary
  store/        UI state (selection, hover, active site, tabs, language)
  scene/        3D: WarehouseScene, Warehouse, Truck, Forklift, Pallet, Container, Environment,
                camera rig, procedural models, buildings, materials, overlays
  components/
    ui/         top bar, KPI cards, detail panel, shipment tracker, operations panel, camera controls
    warehouse/  detail cards per entity type
  hooks/
```

Rendering stays cheap by baking each model into a single vertex-coloured mesh, sharing one material across
them, and instancing everything repeated (trees, markings, fences, containers).

## Language

The `EN / 中` switch in the top bar changes the interface language; the choice is remembered, and a first
visit follows the browser's language. English text is the key (`t('Stock on hand')`), Chinese lives in
`src/i18n/zh.ts`, and everything the interface says about the live world is worded in one file,
`src/sim/wording.ts`. Business data — site names, carriers, people, bay labels — is shown as it comes.

## From demo to live data

The scene and every panel only read the `world` object in `src/sim/world.ts`. What writes it is a
`WorldSource` (`src/sim/source.ts`). There are two:

- `demoSource` — the built-in simulation. It decides everything itself (`world.authority = 'local'`).
- `createLiveSource(feed)` — follows a backend (`world.authority = 'remote'`). The backend decides what
  happens; the browser only drives the vehicles so the picture catches up with the reported state.

### The contract

`src/protocol/contract.ts` is the whole agreement between the two sides, and the file a backend team
implements against:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/snapshot` | Everything, once: sites, docks, chargers, forklifts, trucks, recent events, the clock |
| `GET /api/v1/stream` | Server-sent events: one JSON `Message` per change, each with a rising `seq` |
| `POST /api/v1/commands` | An operator `Command`: close a bay, hold or release a truck, depart now, rest a forklift |

Design rules worth keeping when the real backend is built:

- **Business state only.** The backend reports *that* a truck is `enroute`, `gate`, `docking`, `docked` or
  `departed`, and how many pallets are done — never coordinates. The client owns the choreography.
- **Whole entities, idempotent.** Every message carries the full current state of one truck, dock or
  forklift, so a repeated or late message is harmless and a reconnect is just a new snapshot.
- **Commands are requests.** The client changes nothing locally; it shows the result when it comes back on
  the stream.
- **Events are a code plus parameters** (`truck.docked`, `{ truck, dock, site }`), worded on the client, so
  the feed follows the interface language.

### Trying it

The dev server ships a reference backend (`src/backend/mockBackend.ts`, mounted by `server/mockApi.ts`) that
runs the same simulation on the server and speaks the contract over real HTTP:

```
http://localhost:5173/?source=live
```

The clock chip turns into a connection indicator (Live / Connecting / Offline) and the speed control goes
away, because the backend's clock is not the browser's to change. For another backend set
`VITE_WORLD_SOURCE=live` and `VITE_API_BASE=https://host/api/v1`; for another transport (WebSocket, MQTT)
implement the three-method `Feed` interface next to `httpFeed` in `src/sim/feeds.ts`.

Not in the contract yet: site geometry (doors, bays, chargers, staging slots, raised docks) is still client
data in `src/data/sites.ts`, and pallets and containers are seeded locally rather than reported.

In development `window.__wt` exposes the world; in the demo `__wt.step(20)` fast-forwards the simulation
20 seconds. Open the dev URL with `?bg` to keep the frame loop running while the tab is in the background,
and set `PORT` to serve on something other than 5173.
