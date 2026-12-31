# Architecture

This document describes how Lindworm fits together: where state lives, who may change it, how a frame is
produced, and how the interface and the 3D scene stay in step. File paths are relative to the repository
root. For the wire format and the host API see [INTEGRATION.md](INTEGRATION.md).

## Three layers

The program is general and the business is one part of it. Three layers keep the two apart:

| Layer | Folder | What it knows | May import |
| --- | --- | --- | --- |
| Twin core | `src/twin/` | What any twin needs and no page does: models, formulas, state, the protocol, mapping foreign JSON, following a backend, recordings, rules, forecasts, what-if runs. Plain TypeScript that also runs in Node, Deno, Bun and in a worker | Itself only |
| Shell | `src/scene/`, `src/components/`, `src/store/`, `src/app/`, `src/embed/`, `src/hooks/`, `src/i18n/` | The canvas and the camera, panels, search, links, the host API, replay and what-if controls | The core, and a domain through `src/domain/` |
| Domains | `src/domains/warehouse/`, `src/domains/model/` | A business: its things, scene, cards, lists, alerts, commands and words | The core and the shell; never another domain |

`src/domain/types.ts` is the seam: the `Domain` interface lists everything the shell asks of a business, from the
places the camera has a home view of to the figures in the KPI strip and the tools an assistant is offered. The
shell calls `domain()` and draws the answer. `src/domain/domain.test.ts` reads every import in `src/` and fails when a
layer reaches where it may not. `src/main.tsx` is the one file that loads a domain, by the table in
`src/domains/index.ts`, each in a chunk of its own.

Two domains ship:

- **`warehouse`** is written in code. Its yard, halls, trucks and docks are its own scene and its own simulation, and
  most of this document's detail about vehicles, bays and halls is about it.
- **`model`** draws whatever a model file describes (`docs/MODELS.md`): the six that
  come with the build (`src/domains/model/models/`), or a deployment's own file. It has no code about any business.

A new business is a model file. One that needs a scene or a behaviour no file can describe is a folder in
`src/domains/` that implements `Domain`, and one line in `src/domains/index.ts`. See
[EXTENDING.md](EXTENDING.md).

## Module boundaries

Lindworm is meant to be one part of a larger product, so it has three kinds of boundary and keeps them
apart: where data comes in, how it is controlled, and how it is configured.

```
   configuration (src/app/config.ts)
   defaults -> build env -> lindworm.config.json -> URL (may only narrow)
                                  |
                                  v
                       +---------------------+
    data in            |        view         |            control
                       |                     |
   a warehouse's  ---->|  the domain's state |<---------- host API (src/embed/bridge.ts)
   backend, /api/v1    |  scene and panels   |            getState, select, command, on ...
                       |                     |            tools(), callTool()
   a twin gateway ---->|                     |                     ^
   /api/v2/{model}     +---------------------+                     | postMessage
     ^       ^                                                     |
     |       |                                            SDK (sdk/index.ts): iframe, promises,
     |       | the same HTTP                              events, <lindworm-view>
     |       |                                                     ^
     |    MCP server (server/mcp.ts) <--- stdio, JSON-RPC ---+     |
     |    no view involved                                   |  host page
     |                                                       |     |
   devices, gateways, existing APIs                    assistant, MCP client, tool calls
```

- **Data in.** The only way operational state enters the view is a backend's contract, through a feed (or the
  built-in demo, which stands in for one). There are two contracts. Version 1 is the warehouse's own
  (`src/domains/warehouse/protocol/contract.ts`). Version 2 is the same for every model (`src/twin/protocol.ts`).
  Both are a snapshot, a numbered stream and commands, and one function follows either (`src/twin/follow.ts`).
- **Control.** A host drives the view through the host API: in the same page as `window.Lindworm`, from a
  framing page over `postMessage`, usually through the SDK. The API can look (`getState`), point the view
  (`select`, `goToSite`, `enterSite`), go back in time and try a what-if, and send operator commands (`command`),
  which leave the same way as a button press. It cannot write state directly.
- **Tools.** The same capabilities are described once more as tools for a language model: named calls with a
  JSON Schema and an `effect` of `read`, `view` or `operation` (`src/embed/toolSpec.ts`). The domain brings its
  operations (`Domain.tools`): the warehouse's four are defined beside its contract
  (`src/domains/warehouse/protocol/tools.ts`), a model's come from the commands in its file. The view adds the tools
  that read its state and move its camera (`src/embed/tools.ts`).
- **Configuration.** What a deployment shows and allows is data, resolved once at start-up by
  `resolveConfig`, a pure function of the deployment config, the build environment and the URL. Components
  ask `has(feature)`.
- **Extension.** What a deployment adds in code goes through `src/app/extensions.ts`: functions on
  `window.LINDWORM_EXTENSIONS` or modules named in the config file. They are given the shell's calls (`domain`,
  `addLanguage`, `addTool`, `addSection`) and those the domain offers (`Domain.extensionApi`; the warehouse's carriers, products
  and alert rules are in `src/domains/warehouse/extend.ts`). All of it is applied once in `setUp()` in
  `src/main.tsx`, before the world starts. See [EXTENDING.md](EXTENDING.md).
- **Places.** A model's places are in its file. The warehouse comes with five sites (`src/domains/warehouse/data/sites.ts`);
  a deployment can rename them, switch some off, or replace them with its own, saying how many bays and chargers a
  site has and how large it is, and `src/domains/warehouse/data/layout.ts` works out where each door, bay and charger
  stands. Everything that lists, counts or draws sites goes through `SITE_ORDER`.
- **The MCP server stands beside the view, not behind it.** `server/mcp.ts` talks to a backend over the same HTTP
  and never to a browser.

There is one domain and one world per page, so one view per page. A host that wants two views uses two iframes.

## The one rule: everything reads the state, one thing writes it

A domain keeps its operational state in one plain mutable object. The 3D scene and every panel only **read** it, and
one thing **writes** it: the demo or a backend's reports, never a component. That is what lets the same scene show a
simulation, a backend or the past without knowing which.

A model's state is a `TwinState` (`src/twin/state.ts`) and is described under [A model twin](#a-model-twin). The
warehouse's is `world`, in `src/domains/warehouse/sim/world.ts`: sites, docks, chargers, trucks, forklifts, pallets,
containers, shipments, the activity feed, the clock, and two fields that say who is in charge (`authority`) and how
the connection is doing (`link`). A `WorldSource` (`src/domains/warehouse/sim/source.ts`) is what writes it:

```ts
interface WorldSource {
  readonly name: string
  readonly live: boolean          // true when a backend owns time: pause and fast-forward do not apply
  start(): void                   // once, before the first frame
  step(dt: number): void          // every frame
  command(c: Command): Promise<CommandResult>
  stop?(): void
  resync?(): void                 // take the backend's whole state again, after the view has been away
  hold?(on: boolean): void        // leave what the backend reports alone while the past is shown
}
```

The source is chosen once, as the domain is set up: after the configuration has been loaded and before React mounts.
It never changes while the page is open.
Because of this split, nothing in the scene or the panels knows or cares whether the yard is simulated or
real.

```
                 demo                                         live
   +---------------------------+            +------------------------------------+
   | demoSource                |            | createLiveSource(feed)             |
   |   start = primeWorld      |            |   Feed.snapshot()   GET  /snapshot |
   |   step  = stepWorld       |            |   Feed.subscribe()  SSE  /stream   |<--> backend
   |   command = applyCommand  |            |   Feed.send()       POST /commands |
   +-------------+-------------+            +-----------------+------------------+
                 |                                            |
                 | decides and animates                       | remote.ts records what was reported,
                 |                                            | stepWorld only animates
                 v                                            v
   +-----------------------------------------------------------------------------+
   | world  (src/domains/warehouse/sim/world.ts)        authority: 'local' | 'remote'              |
   +-------+----------------------+----------------------+-----------------------+
           |                      |                      |
           | every frame          | on the tick (~5 Hz)  | on demand
           v                      v                      v
     3D scene              panels (React)          embed bridge
                                                   getState(), events
                                  ^
                                  |  derived, never stored in world:
                                  |  alerts.ts, history.ts, trend.ts, view.ts, wording.ts

   operator action:  detail card, host API or tool  ->  send() in sim/actions.ts  ->  worldSource().command()
                     demo: applied to world at once        live: sent to the backend, comes back on the stream
                     read-only view: send() answers { ok: false, reason: 'forbidden' } and sends nothing
```

## Two authorities

`world.authority` says who makes business decisions.

| | `local` (demo) | `remote` (live) |
| --- | --- | --- |
| Source | `demoSource` | `createLiveSource(feed)` |
| Who decides when a truck turns up, leaves the gate, or counts a pallet as done | `stepWorld` in `src/domains/warehouse/sim/simulation.ts` | The backend; `src/domains/warehouse/sim/remote.ts` records what it reports |
| Who moves vehicles on screen | `stepWorld` | `stepWorld` (the same code) |
| Clock | Derived from elapsed time; can be paused or run at 2× and 4× | Set by `clock` messages, ticking locally in between |
| Commands | `applyCommand` mutates `world` immediately | Sent through the feed; nothing changes locally until the stream says so |
| `world.link` | `demo` | `connecting`, `live` or `offline` |

`stepWorld` does two jobs. *Choreography* (driving trucks along their routes, shuttling forklifts, raising
forks) always runs. *Decisions* run only while `authority` is `local`. Under `remote` the backend reports
business state, and a report never makes a vehicle jump: `remote.ts` stores the reported status on the truck
(`truck.status`, `truck.done`), and the choreography plays until the picture agrees. Details of that catching-up:

- A truck that is behind its reported status moves at 2.3 times its normal speed (`HURRY`).
- A forklift never visibly handles a pallet the backend has not confirmed. `truck.moved` (pallets handled on
  screen) trails `truck.done` (pallets reported). When it is two or more behind, the forklift works faster.
- A snapshot is the exception. `applySnapshot` puts everything where it belongs immediately: docked trucks on
  their bays, inbound trucks as far along the approach as their `etaMinutes` says, working forklifts at the
  door.
- A truck or forklift whose reports carry a `position` (metres from its site's origin) is drawn there instead and glides
  from one report to the next. A report without one says that it is not known, and the choreography takes over.
- The backend's clock sets the pace of the choreography (`takeClock()`): against a real clock a truck takes real
  minutes, against the reference backend's fast one it takes seconds.
- Each bay has one reusable truck slot. A new visit reported for a bay whose previous truck is still driving
  away waits in a `pending` map until the slot is free.

`follow` in `src/twin/follow.ts` handles synchronisation, for the warehouse and for model twins. Every time the feed
reports that the link is up it takes a fresh snapshot; messages that arrive before the snapshot has been
applied are buffered and replayed; any message with `seq` at or below the last one applied is dropped. Each
snapshot request is numbered and only the latest one's answer is applied, so a late answer never overwrites a
newer state or calls a dropped link live; each starts with an empty buffer, which holds at most 5,000
messages. A snapshot that fails while the link stays up is asked for again with a growing wait. A failed
command send becomes `{ ok: false, reason: 'network' }` rather than an exception. `httpFeed`
(`src/twin/httpFeed.ts`) gives requests ten seconds and reopens a stream the browser has given up on.

The reference backend is the same simulation running on the server. `src/domains/warehouse/backend/mockBackend.ts` runs
`stepWorld` with local authority and publishes only what a real system would know, as contract messages.
`server/api.ts` puts HTTP around it, and is mounted both by the Vite dev plugin (`server/mockApi.ts`) and by
the standalone server (`server/standalone.ts`, which listens; what it does with a request is `createHandler`
in `server/http.ts`). The same server runs gateways for model twins ([The gateway](#the-gateway)). `api.ts` also caps a command body at 16 KiB and refuses commands that a page on another
origin makes a browser send (`writeAllowed`). The standalone server can also serve the built app; the
mapping from a request path to a file is `resolveStatic` in `server/static.ts`, which serves a real file
inside the folder as itself, falls back to `index.html` so deep links work, and never returns a path outside
the folder. `securityHeaders` in the same file decides the response headers: `nosniff` on every file, a
referrer policy on pages, and `frame-ancestors` when the server was told who may frame the app.

## The frame loop

`SimDriver` in `src/scene/Scene.tsx` is a component inside the React Three Fiber canvas. Its
`useFrame` callback does this every frame:

1. Records frame time, draw calls and triangles for the `?stats` readout (`src/scene/capture.ts`).
2. Calls `runWorld(dt)` in `src/store/replay.ts`, which moves the world on through `domain().runtime`.
   - Live: the picture must cover real elapsed time even when frames are slow or the tab was asleep, so it
     takes as many fixed steps of at most 0.1 s as needed, bounded at 3 s per frame.
   - Demo: it calls `step(dt)` once per unit of speed, so 2× and 4× run whole extra steps and 0 pauses.
   - Replay: the world is not stepped but put in the recorded state of the moment shown.
3. `runWorld` then lets the domain remember what it watches (`runtime.observe()`: the dock timeline, the readings
   behind charts) and, twice a second, takes the state for the recording.
4. Every 0.2 s it calls `bump()` on the store, which increments `tick`.

Three more things sit beside `SimDriver` in the same file:

- `QualityRig` applies the rendering tier (a cap on the pixel ratio; `CameraRig` sizes the shadow map from
  the same tier) and, when `quality` is `auto`, feeds every frame's duration to the `Governor` in
  `src/scene/quality.ts`, which steps the tier down when frames are slow and cautiously back up. `App.tsx`
  writes the tier to `data-tier` on the root: on the low tier the panels are solid, without the blur.
- `useOnScreen` watches the canvas with an `IntersectionObserver`. While no part of it is on screen the
  canvas runs with `frameloop='never'`, so nothing is rendered or stepped. When it comes back after more
  than five seconds, a live source is asked to `resync()`.
- A listener for `webglcontextlost` and `webglcontextrestored` records the state of the graphics context in
  the store (`graphics`), which `SceneGuard` and `getState()` read.

What a frame costs and what has been measured is in [PERFORMANCE.md](PERFORMANCE.md).

Scene components read the state directly in their own `useFrame` callbacks and write to three.js objects by
ref (`src/domains/warehouse/scene/Truck.tsx`, `Forklift.tsx`, `StatusLights.tsx`). Positions never pass through React state, so
a moving truck causes no React re-render. Panels do the opposite: they re-render on the tick, about five
times a second, and read the state during render.

In development `SimDriver` also exposes `window.__wt` (`domain`, `cam`, `store`, `step(seconds)`, `frame()`,
`bench(frames)`, `gl`, `scene`, `info`). `__wt.step(20)` fast-forwards the active source 20 seconds and
`__wt.bench()` renders frames back to back, waiting for the GPU after each. Opening the dev URL with `?bg` keeps the
frame loop running while the tab is in the background (a dev-only script injected by `vite.config.ts`).

## Rendering

Everything that comes with the program is built in code when it is first needed; there are no model files in it.

- **The kit.** `Kit` in `src/scene/kit.ts` collects coloured boxes, cylinders and spheres and merges them
  into one `BufferGeometry` with a per-vertex colour attribute. A whole truck or forklift is therefore one
  mesh and one draw call. Models are defined in `src/domains/warehouse/scene/models.ts` and memoised; buildings in
  `src/domains/warehouse/scene/buildings.ts`.
- **One shared material.** Every merged model is drawn with the same vertex-coloured material (`mats().vc`
  in `src/scene/materials.ts`). The remaining materials are a small fixed set for cladding, glazing, ground
  and road, some with small repeating canvas textures.
- **Instancing.** Things that repeat are `InstancedMesh`es: ground markings, trees, fence posts and panels,
  parked trailers and background containers (`src/domains/warehouse/scene/staticWorld.ts`), status lights over doors and
  chargers, the chevrons of a selected truck's route, and the loads on the racks indoors.
- **Crowds.** A model's things are instanced by type (`src/domains/model/scene/crowd.ts`): one draw call for each piece
  of a type's body, however many of it there are, and only what changed is written each frame. A body from a glTF file is
  baked into one geometry with its colours in its corners (`scene/meshes.ts`) and is drawn the same way; what reads such
  files is fetched only by a model that has one.
- **Outlines.** Things of a type that has a `plan` part are each of another form, so they are no instances of one body.
  `OneMesh` (`src/domains/model/scene/oneMesh.ts`) puts each such part of all of them in one mesh and writes the corners of
  what moves or changes colour, so that they are one call in every browser. three's `BatchedMesh` is one only where the
  browser has `WEBGL_multi_draw`, which Firefox has not.
- **Static world.** The warehouse's ground, roads, the surrounding city and site yards are built once by `buildStaticWorld()`
  and mounted as a single object (`src/domains/warehouse/scene/Environment.tsx`).
- **Merged buildings.** A site building is assembled from a hundred or so parts. `mergeStatic` in
  `src/domains/warehouse/scene/buildings.ts` bakes every part that shares a material, shadow flags and vertex attributes into
  one geometry when the building is built, leaving only the roller doors, which move, as meshes of their
  own. Each mesh that casts a shadow is drawn twice, so this roughly halved the draw calls of the network
  overview (1149 to 598).
- **Tiers.** `TIERS` in `src/scene/quality.ts` defines three levels of pixel-ratio cap and shadow-map size;
  `low` has no shadows.
- **Decals.** Signage, trailer liveries, door tags and roof marks are drawn onto 2D canvases and used as
  textures (`materials.ts`). They are painted before the brand font may have loaded, so each one remembers
  how it was drawn and `repaintDecals()` redraws them when the font arrives (`src/main.tsx`).
- **Thumbnails.** The pictures in the panels are the same models rendered into small PNGs by a second,
  offscreen renderer (`src/scene/thumbnails.ts`).
- **Picking.** `pickable()` in `src/scene/interaction.ts` returns pointer handlers that set hover and
  selection in the store. A click that ends a drag is treated as a pan, not a selection. A double-click on a
  building steps inside it; on anything else it zooms in.
- **Bundles.** The production build has two entries, `index.html` and `embed-demo.html`, and is split by
  `build.rolldownOptions.output.codeSplitting` in `vite.config.ts`: a `three` chunk, a `vendor` chunk for
  the other libraries, the app itself, and a chunk for each domain, so the libraries load in parallel and stay cached
  across releases and a view loads only the business it shows. The SDK, the reference server, the MCP server and the portable core are separate builds (`build:sdk`, `build:api`,
  `build:mcp`, `build:core`).

### Camera

The camera is custom, not an orbit control. Its state is a plain object, `cam`, in `src/scene/camera.ts`,
outside React: UI code nudges the goal values (`flyTo`, `zoomBy`, `rotateBy`, `panBy`) and `CameraRig`
(`src/scene/CameraRig.tsx`) eases the live values toward them every frame.

- Elevation is fixed at 33°, so the view can never flip. Azimuth turns freely.
- Two lenses share the same framing: a perspective camera with a narrow 15° field of view, and an
  orthographic camera for true isometric. Both show the focus point at the same number of pixels per metre,
  so switching lens does not move the picture.
- Framing is tuned for a 1440 × 900 window and scaled to the actual one.
- One offset says where the middle of the room the panels leave is: left of the desktop's right-hand card,
  above a phone's open sheet and left of its zoom buttons. The goal carries it as `cam.hold` (a `Hold` in
  `src/scene/camera.ts`: `deskHold()` on a desktop, `sheetHold()` above the open sheet, `NO_HOLD` while it is
  collapsed); without a right-hand card (`ui=none`, `features=-detail`) it is none, and a site's hand-set
  desktop home view (and the opening view) puts in the middle of the view what it shows in the middle of the
  room beside the card. Framing a pick, centring, following, turning (Q, E, the rotate buttons, a right-drag
  and the tour's slow turn all turn about that point, so a pick stays where it is:
  `rotateBy()` for the goal, `turnBy()` for the live view and the goal at once), zooming by + and - and
  the buttons (`zoomBy()`), the hall's pan limit and its entry view all go by
  it. A pointer has a point of its own: the wheel keeps the ground under it where it is, at every zoom on the way
  (`zoomAt()`, `cam.pivot`; while something is followed, that stays in the middle), and two fingers keep the ground between them
  under them as they zoom, turn and pan (`gripBy()`). A window that changes size, a phone turned, frames the pick again once it settles (about 0.2 s), where
  it now is, while the view is still where the pick was framed (turning or zooming the view, or the sheet
  opening, keeps it there; letting go of a followed pick by Stop following or F frames it where it was then,
  a drag that lets go of it moves the view); otherwise, a view moved off the pick too, it keeps what was in the middle of
  the free room (`framePick()`, `asPicked()` in `src/store/useStore.ts`), as long as the pick stays in that room
  for the new window, its name pill under the top panels, as the lens draws it (`inRoom()` in
  `src/scene/camera.ts`; the perspective lens draws what is nearer the viewer larger); a phone turned on
  its side shows more of the ground about that point, and a pick that would leave the room is framed again. The
  network view is fitted again, at the heading it has. A phone's keyboard that resizes the page does not: coming up over a field
  being typed in it leaves the view as the reader set it, and going down again (typed in still or not) the
  view only settles, keeping what is in the middle (`resizeFollower()` in `src/app/layout.ts`).
- A window with no room (under 50 px either way, `noRoom()`: an embed hidden, collapsed, or squeezed to a
  line) is not framed for. A view asked for meanwhile (a link's site, network, hall or pick, a host's
  `goToSite`) leaves the camera as it is and marks it as waiting (`viewWaits()` in `src/store/useStore.ts`);
  once the window has room, `reframe()` frames it at once and whole for what it shows (a pick at the zoom it
  asked for, a followed truck where it is), and the way out of a hall stepped into meanwhile is the site's
  home. A plain hide and show asks for nothing, so the view the reader set is kept. The rig draws nothing
  and changes no site while there is no room or the view waits, and never takes a goal that is not a number
  (`keepFinite()`).
- The network view keeps its designed framing where the site cards already fit; otherwise it zooms out and
  moves the least that clears the KPI cards (in a row, or the column they form below 1120 px), the tracker,
  the camera controls, the operations panel and the network map, open or its button (`leastMove()`, framed
  again as the map opens or closes; where nothing clears them all, as far out as
  the view goes, the least left under them), allowing for cards lifted clear of one another and for the
  perspective lens. The cards are as large as the page draws them, measured from copies laid out out of
  sight with their own styles, in the language and fonts it has (`plateSizes()` in `src/scene/plates.ts`).
  A phone sets the view from where the names are, then moves it the least that keeps their pills, as wide
  as measured (up to three fifths of the screen) and lifted clear of one another, under the KPI strip (or
  the top bar where it makes way), above the sheet and off the camera controls (`phoneControls()` in
  `src/app/layout.ts`), zoomed out by up to a third only where that hides less of them; where five stacked
  pills cannot fit (the short strip above an open sheet), what is left over is shared between the top and
  the foot. Sites larger than their names, such as the quarters of a town, are framed whole instead.
  The plates are measured, and the network framed, again after a language switch, when the
  phone's KPI strip changes height, and once the fonts are in if the plates were measured before them and
  nobody has moved the view since.
- The rig also keeps the shadow frustum wrapped around what is on screen, moves the light in whole shadow-map
  texels so shadow edges do not crawl while panning, computes where the screen corners meet the ground for
  the minimap, and decides which site is active from what is at the centre of the view.
- Input is handled on the canvas (`steer()` in `src/scene/interaction.ts`, which the rig starts): drag, wheel,
  right-drag or Shift-drag, and touch (one finger pans, two pinch and twist).

## The interface layer

- **Store.** `src/store/useStore.ts` is a single Zustand store for interface state only: active site,
  overview flag, selection, hover, follow, operations tab, simulation speed, minimap, lens, language, theme,
  which building is entered, the tour flag, toasts and the tick. Operational state is not copied into it.
- **Heartbeat.** A component that shows live data calls `useTick()`, which subscribes it to `tick`. A
  component that has wording but no live data calls `useLang()` instead.
- **Reading helpers.** In the warehouse, `src/domains/warehouse/sim/view.ts` holds the numbers and positions (minutes left, site roll-ups, where
  an entity is in world space). `src/domains/warehouse/sim/wording.ts` holds everything the interface says about the live
  world. Panels call these rather than computing their own.
- **Theme tokens.** Every interface colour is a CSS custom property defined in the `@theme` block of
  `src/index.css`, which Tailwind v4 turns into utilities (`bg-card`, `text-ink`, `border-line`). The dark
  theme is a second set of values under `:root[data-theme='dark']`; `App.tsx` sets the attribute from the
  store. The scene follows through `src/scene/theme.ts`: the models keep their colours and only the lighting
  changes. A carrier's colour is its own on the light theme. On the dark one every carrier's colour is worked out
  together, once and again when a carrier is added or recoloured: each is lightened toward a grey, its hue kept,
  until it reaches 3:1 on every surface it sits on (the card and the glass panels, a chosen and a hovered row, a
  visit's details) with a timeline bar's id readable at 4.5:1, and colours that would end up alike are kept apart.
  The timeline's bars, the lists' dots and the network map all use it (`darkCarrier()`, `darkBars()` and
  `DARK_SURFACES` in `src/components/ui/contrast.ts`; a dot takes it as `--dot-dark`).
- **Layers.** The scene's element in `App.tsx` is `isolate`d, so the labels drei's `Html` draws in it
  (site cards, name pills, whatever their z-index) stay under every panel and menu of the interface. They
  are drawn through `SceneHtml` (`src/scene/SceneHtml.tsx`), which waits for the canvas to connect its
  events: `Html` moves to that layer when it connects, after the canvas first draws, and a pill drawn
  before (a pick opened from a link) could be lost in the move.
- **Scaling.** The interface is laid out for a 1440 px wide window. A wider window scales it up, to 1.5 at
  most and only as far as its height leaves the panels room (`desktopRoom()`); a narrower one never scales it down (`src/hooks/useUiScale.ts`): below about 1360 px the panels restack
  through container queries instead. The operations panel and the shipment tracker publish the room they
  take at the foot (`--ops-room`, `--tracker-room`, `src/hooks/useRoomAbove.ts`), so the detail card and the
  camera controls above them stop there and scroll or fold. The detail card is fitted to the room it would
  have with the operations panel at its tallest (`cardFit.ts`), so a tab or a row of that panel never changes it:
  tighter spacing where it would not show whole as it is, and, where the room is low, a pinned head that takes one
  line once its rows are scrolled (`tuckHead`).
- **Phones and tablets.** Windows narrower than 760 px, touch screens narrower than 1024 px (a tablet
  held upright, a phone on its side) and windows too short for the desktop's panels (a short embed, a window
  over docked developer tools) get a layout of their own, unscaled (`src/app/layout.ts`). How short is
  `desktopRoom()`, worked out from the panels the deployment draws, where they stand and how large the
  pointer makes them (`DESK_SIZES`): about 560 px below 1360 px wide, where the operations panel stands on
  the tracker under the camera controls, about 430 px wider; on a touch screen, whose camera controls and
  operations panel are larger, about 660 and 530 px; and far less for the compact preset, which has no KPI
  cards, operations panel or top bar. One media query decides it (`phoneQuery()`, its touch parts behind
  `(pointer: coarse)`, so a 2-in-1 turned into a tablet follows), read by
  the styles and by the code alike (`inPhoneLayout()`), so the two never disagree. The root element carries
  `data-layout="phone"`, and the panels style it with the `phone:` variant (`src/index.css`), plus a few
  phone-only components:
  `usePhone()` (`src/hooks/usePhone.ts`) picks the compact top bar with its More menu (`MoreMenu.tsx`) and
  the bottom sheet (`PhoneSheet.tsx`), which holds the detail card, the operations lists and the shipment
  tracker in place of their desktop panels. Whether the sheet is open is the store's `sheet` flag; the
  camera lifts a selection into the strip between the KPI row and the open sheet (`sheetHold()` in
  `src/scene/camera.ts`). While the sheet is open on a short screen, the KPI row makes way where the camera
  controls would run into it (`STRIP_BELOW`, from where the strip's foot is measured, about 640 px of
  height), and the controls too below about 500 px (`CONTROLS_BELOW`, `useMakeWay()`); the strip then runs
  from the top bar. Where a column of camera controls does not fit, they stand in a row above the sheet, or
  make way. The sheet follows the finger while it is dragged (past an 8 px slop, vertical moves only) and is
  as wide as the screen until 640 px leaves 48 px of map either side (from 736 px), then 640 px, centred. On its side (landscape, from 600 px wide: `SIDE_QUERY`, `inSideSheet()`) the sheet
  stands at the right instead, 44 % of the screen and 300 to 400 px wide (`SIDE_SHEET`), from under the top bar to
  the foot; collapsed it rests at a middle height (`SIDE_REST`), never below its peek, and the camera controls
  stand over it at the outer edge until it opens (`sideControls()`). The KPI strip, the banner, popovers and
  toasts stand in the room to its left, and the camera frames into that room alike with the sheet open or
  collapsed (`sideHold()`; `siteFrame()` fits a yard through the lens), so opening it never moves the view; its
  lists put a row's figure under its status so ids stay whole at 300 px. When the layout flips (a turned phone,
  the side sheet coming or going) `useReframeOnLayout()` frames a view nobody moved again, and the panels mark the
  layout before any layout effect measures them (`useMarkLayout()`). A touch screen that gets the desktop layout (a tablet on its side) gets
  44 px targets through the `touch:` variant; controls that would crowd a card if drawn at 44 px (a card's head buttons, its actions and links, the map button, the operations tabs) keep their mouse size and take taps in an invisible 44 px box (`hit-area`, `src/index.css`), and the clock's speed, the theme and the language move into
  the More menu there.
- **Configuration and features.** `src/app/config.ts` settles the settings once at start-up from four
  layers: defaults, build-time variables, the deployment's `lindworm.config.json` (or
  `window.LINDWORM_CONFIG`), and the URL. `resolveConfig` is pure, so the precedence rules are tested
  directly. The result includes a map of features (`FEATURES`): a `ui` preset gives the starting set, the
  deployment config can switch features off, and `?features=-name` can switch more off but none on.
  `App.tsx` and the panels mount what `has(feature)` allows. `boot()` in `src/main.tsx` applies the rest:
  the brand in the page title, the customer's site names, and a starting language and theme if the reader
  has not chosen one. Details are in [INTEGRATION.md](INTEGRATION.md#configuration).
- **When the scene cannot be drawn.** `src/components/ui/SceneGuard.tsx` stands between the page and the
  canvas. Without WebGL it shows an explanation in place of the scene. It is an error boundary, so a scene
  that throws is replaced by a notice with a "Try again" button that remounts it, while the panels stay up.
  While the graphics context is lost it covers the scene until the browser restores it. The store's
  `graphics` field (`ok`, `lost`, `failed`) records the last two and is reported in `getState().view`.
- **Motion and focus.** `src/app/motion.ts` exposes the system's reduced-motion setting. With it on, the
  camera rig cuts to its goal instead of easing, the tour does not drift, framer-motion animations are
  skipped (`MotionConfig` in `App.tsx`), and a block at the end of `src/index.css` cuts CSS animations and
  transitions to nothing. Vehicles still move, because that is the data. A `:focus-visible` rule keeps
  keyboard focus visible everywhere; inside a scrolling list marked `inset-focus` the ring is drawn inside
  its row, where the list would cut it off, and a scrolling list or card (`thin-scroll`) brings what the keyboard
  reaches into view 6 px short of its edges, so the ring shows whole there too. The tab strips are one Tab stop each, moved through with the
  arrows, Home and End, which also move between the rows of the site menu and the notifications
  (`src/components/ui/roving.ts`) and then do not pan the camera; Up and Down on a focused tab strip stay
  with it too. Site names and cards on the map are not Tab stops: the site menu and the keys 1–5 reach every
  site. Closing a card from the keyboard gives the focus back to what opened it
  (`src/components/ui/returnFocus.ts`), and Esc in the search box first clears it, then leaves it. `?` opens
  `ShortcutsHelp`, which lists the shortcuts this deployment actually offers, named as their buttons are.
- **The view in the URL.** `src/app/urlState.ts` parses and formats the deep-link parameters. `App.tsx`
  applies them on load and then keeps the address bar describing the current view with
  `history.replaceState`. They are applied before the first paint: `?inside=` enters the hall at once,
  without a curtain, and its way out is that site's home. A link that opens inside a hall on a pick makes the
  pick once the hall is entered (`linkedPick`), since stepping in clears what was selected.
- **Back on a phone.** `src/hooks/useBack.ts` keeps one entry in the history above the page while a card is open or a building
  is entered; Back takes that entry, and the card closes or the building is left. In a frame it does nothing, since the history
  is the host page's too.
- **Other examples.** `src/domains/examples.ts` lists what else the build can show, `src/main.tsx` hands it to the shell
  (`src/app/examples.ts`), and the list of sites shows it, unless a deployment, a backend or a host page decides what is shown.
- **Persistence.** Language, theme, lens and minimap visibility are remembered in `localStorage` under
  `lindworm.*` keys. Nothing else is stored.

## Internationalisation

`src/i18n/index.ts` exports `t(text, params?, count?)`. The English string is the key, gettext style:
`t('Stock on hand')` returns the string itself in English and its entry from the current language's
dictionary otherwise, falling back to English when an entry is missing. `{name}` placeholders are filled
from the second argument: a number is written in the language's locale (`formatNumber`: `7,200` in English,
`7.200` in German), anything else as it is, so pass a string to keep a number raw (an id, a year). A string
that counts something takes the number as the third argument (`t('{n} pallets would stay behind', { n }, n)`;
a fraction its whole), and the language's plural rules (`Intl.PluralRules`) pick its form for that number,
an entry under the key, a bar and the category (`'{n} pallets would stay behind|one'`), or else the key's own.
English's key is its plural; its singulars are in `src/i18n/en.ts`. Chinese has one form. Only text is
taken: an entry of another type in a deployment's file changes nothing, as if it were not there.

English, Chinese and Italian are built in (`src/i18n/zh.ts`, `src/i18n/it.ts`). Languages are held in a registry: `registerLanguage`
adds one, or lays more entries over one that exists, and the language switch lists whatever is registered.
A deployment registers its own through the config file, so `Lang` is an open string type and `isLang` is
the test for "a language this page has".

Three decisions keep translation tractable:

- All wording about the live world is in one file, `src/domains/warehouse/sim/wording.ts`. Counts use one vocabulary there:
  a truck at a bay or reversing into one is docked, one on the road or at the gate inbound, a bay is in use
  while a truck is docked at it, and every fraction says what it counts ("2/6 pallets loaded").
- The activity feed and the alerts are stored as a code plus parameters and worded at render time
  (`eventText`, `alertText`), so they follow the interface language and a backend never sends prose.
- Business data (site names, carriers, people, bay labels) is shown as it comes and is not translated.

`src/i18n/i18n.test.ts` reads the calls of `t()` in the source with the TypeScript compiler, so not those in a
comment, and fails if a string passed to `t()` has no Chinese entry, if an entry is unused, if the placeholders
of an entry differ from its key, if Chinese runs into Latin letters or digits without a space, if a count (a
placeholder before a plural noun) has no English singular, if a string with an English singular is passed
without its number, or if the example configuration translates a string nothing uses.

## The interior

Stepping inside a building swaps the yard for a hall. It is a separate space, not a closer view of the same
geometry, for a reason of scale. The yard draws its buildings as miniatures so that five sites and their
traffic fit on one screen: a truck there is 8.8 m long and the smallest building is 22 m wide. A real
warehouse is far larger than the vehicles in it, and the interior shows that: halls from 50 × 36 m to
86 × 50 m, 3.5 m aisles, and racking three to eight beam levels high depending on the building style.

- **Plan.** `src/domains/warehouse/scene/interior/plan.ts` lays a hall out from a site's docks and chargers: a door and a
  staging lane per dock, double rows of racking with an aisle on either side, a cross aisle between racking
  and staging, and chargers along one wall. It contains no three.js, is deterministic, and is checked by
  `plan.test.ts`. Every door and charger indoors carries the id the rest of the system knows it by.
- **Scene.** `src/domains/warehouse/scene/interior/InteriorScene.tsx` draws the plan at `INDOOR` (`x: 0, z: -6000`), its own
  patch of ground far from the yard, so the two never share a frame. The yard stays mounted but hidden, so it
  is exactly as it was left.
- **What is live.** Rack fill follows the site's `stock / capacity`, each product gets a share of the racking
  in proportion to its units, and a product that is low leaves its racks visibly thin. Each door shows its
  dock's state: a light for closed, working or arriving, a shutter that lifts while the truck is being
  worked, and the truck itself once it is reversing in or docked. Clicking a door or a truck selects the same
  dock or truck as in the yard.
- **Picks indoors.** The hall records where each dock, truck, forklift and charger stands in `indoorSpots`
  (`src/scene/spots.ts`), the trucks and forklifts every frame. A pick gets the yard's corner
  brackets and name pill (`src/scene/Marker.tsx`), sized by `picked.ts`, and "Centre on this" goes to its
  spot. A forklift, which
  works among the racks, also shows through them as a faint box: a shell drawn only where something stands
  in front of it (depth test reversed), which marks the stencil, and its outline drawn only there, so a
  forklift in plain view shows neither. A pick is brought into view at its spot, as in the yard (clear of
  the panels, on a phone above the sheet); one made before the hall has placed it (a link, a reload) is
  framed by `framePlaced()` once it has a spot, or let go after 30 frames. `holdInHall()` keeps the middle
  of the room the panels leave over the hall, not the screen's, so a pick by a wall is framed the same way.
- **What is illustrative.** The yard simulation does not model the hall. Which truck a forklift serves, and
  whether it is charging, come from `world`; the trips it makes between that truck's door and a rack aisle
  are generated in `IndoorForklift` and do not correspond to reported pallet movements.
- **Transition.** `enterSite` and `exitSite` in the store draw a curtain (`veil`), swap the camera between
  the yard and the hall behind it, and lift it again. Entering a building ends a running tour. Indoors the
  camera is confined to the hall and a 21 m apron outside its front and side doors (as far out as a reversing
  truck stands), and the minimap is hidden. A hall opens in the same share of the room beside the card as at
  1440 × 900 where that leaves it clear; otherwise the view moves the least that keeps the floor, its walls and its
  racking up to their tops 8 px clear of every panel drawn over it (the top bar, the KPI cards, the tracker, the
  operations panel at its tallest, the right-hand card and the camera tools where `DESK_RIGHT` in
  `src/app/layout.ts` stands them, and the banner that leads back out), seen through the rig's own lens and within
  the hall's bounds, and shows the hall smaller only where no move clears them (`hallFrame()`, `clearMove()` in
  `src/scene/camera.ts`). A phone frames it the same way inside the screen's edges, under the KPI strip or top bar
  and clear of the collapsed sheet, its camera controls and the banner (`phonePanels`), never smaller than a
  readable 130 px across (`PHONE_HALL_LEAST`); where even that cannot clear them, as little of it as possible lies
  under them. The banner, the card, the camera tools and a phone's KPI strip are measured as drawn
  (`bannerMeasured`, `deskMeasured`, `stripMeasured` in the store): a measurement taken with the hall stepped into
  frames it at once, behind the curtain; a later one (another language, fonts that came in late, fewer tools)
  eases there, for its own site only and not once the reader has moved the view, picked something or is following
  a truck. Follow keeps a truck or forklift in view at its spot; H and Reset view go back to the hall as it
  was stepped into, keeping the pick. A yard pallet or container picked from inside steps out and flies to
  it, and so does a truck of the site the hall does not draw, on the road or at the gate (`shownInHall()` in
  `src/domains/warehouse/scene/interior/picked.ts`, which the door units draw by too). Starting a tour from indoors walks back out
  to the yard first.

## Derived state

Two things are worked out from `world` instead of being reported by anyone, so the same code serves the demo
and a backend.

**Alerts** (`src/domains/warehouse/sim/alerts.ts`). `computeAlerts()` scans the world and returns what needs attention, most
severe first, with a lost connection ahead of everything else. An alert has a stable id for as long as its
cause lasts and disappears when the cause does. The only memory is when each cause was first seen, which is
what lets an alert escalate with age. Thresholds are in `ALERT_RULES`.

| Code | Raised when | Severity |
| --- | --- | --- |
| `link.offline` | The connection to the backend is down | critical |
| `truck.held` | A truck is held at the gate | warning; critical after 10 minutes |
| `truck.stalled` | A docked truck has work left and no forklift, for 3 minutes | warning |
| `truck.late` | A truck on the road is expected 15 minutes or more after its planned arrival; only where a plan is reported | warning |
| `dock.closed` | A bay is closed to new trucks | info |
| `forklift.battery` | A forklift away from its charger is below 20% | warning; critical below 10% |
| `stock.low` | A product at a site is marked `Low Stock` | warning |
| `site.full` | A site is at 90% of capacity or more | warning |

Alerts feed the bell in the top bar, the `alerts` array in `getState()` and the bridge's `alerts` event. The
badge counts warnings and criticals only. A site's status on its card comes from its own alerts and the link
(`siteStatus()` in `src/domains/warehouse/sim/wording.ts`): Operational, Needs attention (a warning), Action needed (a
critical), or Status unknown while the backend is out of reach. Low stock is left out of it: it is a reorder
task, shown on the inventory row and in the bell, and every site usually has some.

A deployment can change the thresholds from its config file and add rules of its own with `addAlertRule`.
A custom rule is called with the world and a `raise` function after the built-in rules; what it raises has
the code `custom`, an id prefixed with `custom:`, and its own text. A rule that throws is logged and skipped.

**Bay history** (`src/domains/warehouse/sim/history.ts`). `recordHistory()` runs every frame and keeps one entry per truck
visit per dock: it opens a visit when a truck is on the bay, updates its pallet count, and closes it when the
truck leaves. It keeps up to 24 visits per dock and drops those that ended more than 180 minutes ago.
`bookingsOf()` adds trucks that are on their way, with an estimate of when they will hold the bay
(2.4 minutes per pallet). The Timeline tab (`src/domains/warehouse/panels/DockTimeline.tsx`) draws 70 minutes back and
30 ahead. In the demo `seedHistory()` back-fills a plausible morning with its own random generator, so the
simulation's sequence is not disturbed. In live mode the record starts when the view connects.

**KPI changes** (`src/domains/warehouse/sim/trend.ts`). `recordTrend()` runs every frame and keeps one reading of each site's
stock, docked trucks and on-time rate per clock minute, for the last 60 minutes, and only while the numbers
are real (the demo, or a backend in step; not while connecting). The change beside a KPI is the number now
minus the earliest reading, with the time of that reading in its tooltip. The contract carries no trends.

## The past: recordings and replay

`Recorder` (`src/twin/recorder.ts`) keeps states as plain JSON: every so often the whole of one, in between only what
changed. It knows nothing of what a state means. A domain says how its state is captured and put back
(`Domain.recording`: `capture`, `restore`, `fits`), and that is all it takes to be replayed.

While the world runs, `runWorld` takes its state twice a second for up to half an hour at normal speed. A replay
(`src/store/replay.ts`) puts the world in a recorded state, part of the way to the next one, so vehicles move smoothly
between two frames; the world itself waits, `runtime.hold(true)` leaves a backend's messages alone, and commands are
refused (`src/app/command.ts`) since the past cannot be operated. Leaving it restores the state the world had, or takes
the backend's as it is by then. A stretch in which nothing was seen is skipped, not interpolated.

A recording can be saved to a file and opened again in a view of the same setup. Where the backend keeps a record of its
own (`GET /history` of a gateway), the replay bar can show that instead, which reaches back to before the page was opened.

The trail behind a pick (`src/scene/Trail.tsx`, its geometry in `src/scene/way.ts`) is read from the same frames.
`Recorder.read` follows a few values through them without putting whole states together, about a millisecond for the last
half hour of the clock, and `Domain.recording.trace` says which values those are and where they put the thing. A domain answers
null, for a thing or for a moment, where the picture only acts out a way that nobody reported. It is not drawn inside a
hall, where the forklifts' ways are acted out too.

Where it has been busy (`src/store/busy.ts`, `src/scene/busy.ts`, `BusyLayer.tsx`, `src/components/ui/BusyCard.tsx`) is counted from
them as well, or from the recording on screen. `Domain.recording.tracks` names the values of everything that moves, and of what has left
since (`Recorder.keysUnder`). The ground of all places is squares, at most 640 along a side: a thing that comes through one adds a pass, and the
minutes it is on it. It has to have gone twice its own width before the same square can count it again, so that what stands with a
position that trembles passes once. The colours and the busiest spots go by the place looked at, by all of them in the overview. Counting takes a
quarter of the time between frames, so half an hour of a thousand things is there after some seconds and holds nothing up.

## What-if

`src/twin/scenario.ts` runs a world forward twice, as it stands and with some assumptions changed. Where chance has a
part, several pairs are run, each pair on the same random sequence, and averaged, so that the difference shown comes
from the change. A domain offers `Domain.projector`: the levers, the horizons, the run, and a sentence on what the
figures rest on, which the card shows.

- The warehouse runs its own simulation from a frame of the world in a worker (`src/domains/warehouse/sim/project.ts`,
  `projection.worker.ts`), so the page's world is never touched.
- A model runs the formulas in its file on a copy of its state, in a worker too (`src/domains/model/project.ts`). A
  model without `simulate` formulas has no what-if.
- `src/app/worker.ts` asks a worker one question at a time: a new one stops the one under way, so dragging a lever
  never queues up work.

In live mode both start from the state the backend reported. The rules they then follow are the simulation's or the
model's, so a projection is as good as those rules are; nothing calibrates them against a real site.

## A model twin

`src/twin/model.ts` reads a model file and says everything that is wrong with it, each problem with where it is.
[MODELS.md](MODELS.md) describes the file and `public/lindworm.model.schema.json` is its schema.

| File in `src/twin/` | What it does |
| --- | --- |
| `expression.ts` | Parses and runs the formulas. Each is parsed once into functions of this file's own and never handed to `eval`, so a model file is data and cannot run code |
| `state.ts` | The things and what is known of each: a property nobody has reported is null, not a default, once a backend is in charge. Sums over a group are kept until something in it changes, so whoever changes a thing directly calls `touch()` |
| `simulate.ts` | The demo and the runs of a what-if: each type's `simulate` formulas, in steps no longer than the model's `clock.step`, and movement along routes. `tell` writes a line in the feed for a state that has one, here and in the gateway, also where another thing brought it about. A type sees itself as it was before its turn, so the order of its things makes no difference |
| `hosts.ts` | What stands at another thing: where that puts it, on which storey, how it gets there, and which spot it keeps. The demo, a view following a gateway and the gateway itself all settle it the same way |
| `space.ts` | The ground each thing takes up and what is near it, found by a grid; `TwinState.around` asks it for the formulas `distance`, `nearest`, `near`, `inside` and `area` |
| `motion.ts` | How fast a reported thing moves and which way, by where it was, past what its position may be off |
| `outline.ts` | A thing's own form: the strip round a line, the box round an outline, whether a point is inside |
| `plan.ts` | Reads a map (GeoJSON) or a drawing (DXF) into the entities or structures of a model, once; `server/plan.ts` is its command |
| `town.ts` | The town around a model: packed into a small file by `server/town.ts` and read back, with what is at a point and what is called what |
| `cityJson.ts`, `crs.ts` | Reads a city model in CityJSON into the outlines and heights a town is made of; a survey's coordinates as latitude and longitude |
| `relief.ts` | The lie of the land: a grid of heights made of points and contours, how high the ground is anywhere, where a line meets it, and faces cut to lie on it |
| `cityTiles.ts` | A town cut into squares: a file with the town as it looks from afar, one for each square, and which squares a view shows |
| `sun.ts`, `shade.ts`, `sunlight.ts` | Where the sun stands; what throws a shadow on a point, by a ray through a grid of blocks; hours of sun at a point, and on the ground as a picture made of each look's shadows |
| `publicFeed.ts` | A `Feed` that asks a model's `feeds` by itself and reads the answers by their mappings |
| `rules.ts` | What the model's rules find, for as long as it lasts, and what is tied to it |
| `memory.ts`, `forecast.ts` | Readings kept behind charts and changes; the line through them and when it meets a limit, only where the readings bear it out |
| `protocol.ts`, `follow.ts`, `httpFeed.ts` | Contract version 2, following a backend, and both over HTTP with server-sent events |
| `mapping.ts` | Reads another system's JSON into reports: lists of things, positions on the earth, named figures, lists of tags |
| `recorder.ts`, `scenario.ts` | Recordings, with their numbers packed and a limit in bytes, and what-if runs, for every domain |

`src/domains/model/index.tsx` makes a `Domain` of a model: `twin.ts` keeps its state, live or as a demo, `scene/` draws the
types from the shapes in the file, and `panels/` draws cards, lists and the map from its properties. Every text of a
model can carry other languages beside English.

**Storeys.** A model's place may have floors. `Domain.storeys` tells the shell which there are and which one a thing is
on; the store remembers the one shown for each place, and links, the keyboard (`PageUp`, `PageDown`), the host API and
the assistant's `show_floor` change it there. A shown storey is drawn on the ground (`src/domains/model/storeys.ts`), so that the camera, picking and framing
work as anywhere else, and what is on the others is not drawn. The whole building is the storeys at their heights with
the place's own structures round them. A place whose file gives no `zoom` is framed whole in the room the panels leave
(`deskFit` in `src/scene/camera.ts`, `Place.fits`).

**What is drawn and listed.** The store keeps which types are left out of the scene (`hidden`, where the domain says it `hides`
them) and the one state a list is narrowed to (`only`). Picking something draws its type again, so a pick is never invisible.
The rows that set both are `Kinds` in `src/domains/model/panels/details.tsx`.

**Size.** A place may be a pump room or a quarter of a town. The limits of the zoom, the lens's reach, the light and its
shadows and the plates over the sites go by the size of the network (`zoomMin()`, `networkScale()`), and a pick is framed no closer
than its own size allows (`Domain.zoomOf`); `Domain.outlineOf` gives the marker round it its form.

**A town and the sun.** `src/domains/model/surroundings.ts` fetches the town file once the view is up; without it the model is still
there. Its buildings, streets and grounds are a few merged meshes, not things: a pick asks the town what is at the point, and the card is
made from the answer. A town in squares is first drawn as it looks from afar. Four times a second the scene says what of the ground is in view, and
the squares there are fetched, the nearest first and four at a time; each takes the place of its far part in the frame in which it is made
(`src/domains/model/scene/town.ts`), and gives it back once a dozen others were looked at since. Zoomed out so far that a house is two pixels wide, none is fetched.
A building of a town in squares is called by its square and its number there (`-3_0/17`), which holds until the file is made anew. The sun study waits for the
squares about its point (`shade` answers `'soon'`), and what stands farther off throws its shadow as it looks from afar. `Domain.sun` says where on the earth a place lies and what stands there, and that alone makes the shell offer the
study of the sun (`src/store/sunStudy.ts`, `src/scene/SunStudy.tsx`, `src/components/ui/SunCard.tsx`). The picture of the hours of sun is worked out in slices
between frames, coarse first: the hours of a few looks at the sun across the day, then more in between.

**The land.** A town file may say how high the ground is (`src/twin/relief.ts`), and then everything asks that one surface: what is drawn of it and lies on it is cut along the edges of its triangles, so that
nothing sinks in or floats; a building stands on it at its middle, its walls down to the lowest ground round it; a pick and the sun's way are lines over it. `Domain.land` gives it to the shell, whose camera keeps to a level,
that of the ground it looks at (`cam.y`), and works on that as it does on a hall's floor. A place with a floor of its own is level (`groundUnder` in `src/domains/model/storeys.ts`).

**Nothing goes on.** Where a model has nothing to simulate and nothing to operate, `Runtime.still` is true: the shell shows the clock of
the place and leaves out pause, replay and what-if.

## The gateway

`server/twin.ts` is what stands between systems that know how things are and the views that show them. For one model it:

- takes in reports that are posted to `/telemetry`, as patches or in the sender's own JSON with a mapping;
- opens the sources in `connectors` (an HTTP API asked every so often, a WebSocket, an MQTT broker, devices that describe themselves on one, or a kind a plugin brings) and
  maps what they say;
- keeps the state these add up to, sends what changes to the views, and keeps a record for `/history`;
- writes what it took in to files (`server/journal.ts`) when it has a data folder, and reads them again at start;
- hands commands, with what they were told, to the system that carries them out (`commands.url`), whose answer is the answer, or
  through a source to a device (`commands.via`), whose next report is;
- answers a program without a view: `/overview` and `/things` give figures already worked out, `/map` (`server/map.ts`) the shapes to draw.

With nothing connected, the model's own formulas run it, and `/health` and `/overview` say `simulated: true`.
The gateway and its HTTP side are written against the web's standard `Request` and `Response`, and only the outermost layer
knows what it runs in:

| File in `server/` | What it does |
| --- | --- |
| `twin.ts` | The gateway of one model |
| `sources.ts` | The kinds of sources: each speaks one protocol and says when it is up, down or has a message |
| `discovery.ts` | Devices that describe themselves over MQTT, in Home Assistant's form: what they can tell and be told. Knows nothing of the connection |
| `people.ts` | Who is asking, by what a proxy says, and which commands they may give |
| `api.ts` | The routes of one backend, the warehouse's or a gateway's: `fetch(request, path, caller)` gives a `Response` |
| `http.ts` | Hosts, origins, headers and which backend an address belongs to |
| `portable.ts` | All of the above and the core as one module for any runtime (`npm run build:core`) |
| `node.ts`, `static.ts`, `journal.ts`, `standalone.ts` | What is Node's: its HTTP server and compression, files, the command line |

[WinterTC's common web API](https://www.w3.org/blog/2025/collaborating-across-w3c-and-ecma-for-web-interoperable-server-runtimes-through-wintertc/)
is what makes that possible: Node, Deno, Bun and hosted workers agree on it.

`server/twins.ts` reads the settings file, and `docs/MODELS.md` describes it. The gateway signs nobody in; it goes by the name a
proxy gives it. What guards it is in [SECURITY.md](../SECURITY.md).

## Embedding

The host API is declared in `src/embed/api.ts`, a file of types only, so that the SDK and its type
declarations can be built from it without pulling the application in. `src/embed/bridge.ts` implements it:
it installs `window.Lindworm` when the app mounts and, when the view is framed, answers
the same calls over `postMessage`. It is a thin layer over the store and the domain: `getState()` carries the
domain's `summary()`, the navigation methods call store actions, and `command()` goes through
`src/app/command.ts`, as the buttons on the cards do, so a read-only view refuses commands from every
direction.

- **Tools.** `tools()` returns `TOOLS` from `src/embed/tools.ts` and `callTool()` runs one against the host
  API itself, so a tool can do nothing the API cannot. Input is checked against the tool's schema
  (`checkInput`), an operation tool is turned into its command (`toCommand`), and a bad call is answered,
  never thrown. `find` uses `Domain.search`, the same search as the search box. A
  read-only view leaves operation tools out of `tools()`. `addTool` lets a deployment register a tool with
  a handler, which is listed and checked like the built-in ones.
- **SDK.** `sdk/index.ts` is the host's side of the `postMessage` protocol: `embed()` makes the iframe,
  `LindwormClient` turns messages into promises and events, and `<lindworm-view>` wraps both as a custom
  element. Apart from types it imports only the two pure tool converters from `src/embed/toolSpec.ts`, and
  `vite.sdk.config.ts` builds it as a dependency-free ES module into `dist/sdk/lindworm-embed.js`, so a
  deployment of the view also serves the script that embeds it. `tsconfig.sdk.json` then emits its type
  declarations into `dist/sdk/types/`, with `dist/sdk/lindworm-embed.d.ts` as the entry. `COVERS_HOST_API`
  in the SDK is a compile-time check that the client offers every method a framing page may call.
- **Demo host.** `embed-demo.html` at the repository root is a stand-in host page that uses the SDK. It is a
  second entry of the Vite build (`build.rolldownOptions.input` in `vite.config.ts`) and is served at
  `/embed-demo.html`.

See [INTEGRATION.md](INTEGRATION.md#part-b-embedding).

## The MCP server

`server/mcpCore.ts` implements what a server of tools needs of the Model Context Protocol, in the revision without a handshake and in those
with one, as a function from one JSON-RPC message to one answer. It is handed a kit, the tools and what runs them,
so it knows no business and can be tested without a process or a network. There are two kits:

- `server/mcpWarehouse.ts`: read tools that summarise a snapshot of contract version 1 (`summariseSnapshot` in
  `src/domains/warehouse/protocol/tools.ts`), and the same `OPERATION_TOOLS` the view offers.
- `server/mcpTwin.ts`: `get_overview`, `list_things`, `show_map` and `operate` for whichever model a gateway serves, over its
  `/overview`, `/things`, `/map` and `/commands`.

`server/mapView/` is the page `show_map` is shown with, in a client that supports the MCP Apps extension: `draw.ts` turns the answer into SVG text
and knows no document, `host.ts` speaks with the client by `postMessage`, `view.ts` joins the two, and `build.ts` makes one HTML document of
them, which `vite.mcp.config.ts` puts into the bundle. It uses no library: a client reads the page anew for every conversation.

`server/mcp.ts` picks the kit by the address in `--api` (one that ends in `/v2/{model}` is a gateway's), reads lines
from stdin, writes answers to stdout and keeps everything else on stderr. `npm run build:mcp` bundles it into
`dist-mcp/mcp.js`, which imports nothing but Node built-ins. See
[INTEGRATION.md](INTEGRATION.md#part-c-use-it-from-an-mcp-client).

## Tests

Tests are Vitest suites in a Node environment (`vitest.config.ts`, which includes `src/**/*.test.ts`,
`server/**/*.test.ts`, `sdk/**/*.test.ts` and `e2e/**/*.test.ts`); the logic under test has no DOM in it, and the few tests that
need a `window` stub one. The simulation modules are singletons, so tests that need a clean world reset the
module registry and import them afresh. What the files cover:

| File | Covers |
| --- | --- |
| `src/domain/domain.test.ts` | The layers: every import in `src/` read from the source, none from the shell to a domain, from one domain to another, or out of the twin core |
| `src/twin/expression.test.ts` | Formulas: precedence, null and missing values, the functions, what is refused, no way to the page's own objects |
| `src/twin/twin.test.ts` | Models and their problems, state and roll-ups, sums over what refers to a thing, the order of things, the clock's step, commands and their inputs, mappings, following, rules, forecasts, simulation, paired what-if runs |
| `src/twin/hosts.test.ts` | What stands at another thing, arrivals and departures, one free thing for each who asks, storeys in reports and old recordings, the problems a file with these can have |
| `src/twin/space.test.ts` | What is near what and in what: gaps from edge to edge, the grid against looking at every one, storeys, states, what a file can ask wrongly |
| `src/twin/motion.test.ts` | Pace and heading worked out from positions: noise, late reports, silence, from one place to another |
| `src/twin/plan.test.ts` | Outlines and lines of a thing's own, the strip round a line; maps and drawings read, their units, arcs and origins, what is left out and said |
| `src/domains/examples.test.ts` | The other examples: what each link keeps, and where none are offered |
| `src/domains/model/scene/oneMesh.test.ts`, `plans.test.ts` | Things of their own outline in one mesh: each hit, moved, turned, coloured and left out by itself, only what changed sent to the graphics card; parts that come and go with a formula or the pick |
| `src/domains/model/storeys.test.ts` | Types left out of the scene by a link or the host. Storeys in the shell: which is shown, picks, lists, links, the host API and the tool; a building whole beside the panels at any desktop size |
| `src/twin/recorder.test.ts` | Recordings: differences, key frames, moments between two, midnight, the limit in bytes, every kind of number to the digit, files of both versions |
| `src/store/replay.test.ts` | Going back and returning, what is held meanwhile, gaps, files of another setup, the way a thing has come |
| `src/scene/busy.test.ts`, `src/store/busy.test.ts` | Where it has been busy: what counts as a pass, minutes shared out over a way, no way where none is known, the busiest spots of a place; a recording counted as what was watched, with what has left |
| `src/scene/way.test.ts` | A trail: where it stood and for how long, breaks where nothing was seen, the ribbon round corners |
| `src/app/worker.test.ts` | A question to a worker: answered, given up for the next, failing with a reason |
| `src/domains/model/*.test.ts` | The built-in models run for hours without a problem and say everything in both languages; the domain made of a model, live and as a demo; the schema against the reader |
| `src/domains/warehouse/sim/traffic.test.ts` | Hours of a yard with as many bays as each building takes: nothing stuck, no truck in another, every bay served |
| `src/domains/warehouse/data/layout.test.ts` | Sites from the config file: every bay reachable, nothing overlapping, refusals |
| `src/domains/warehouse/sim/position.test.ts` | Vehicles drawn where they are reported, back to their routes without; the backend's clock setting the pace |
| `src/domains/warehouse/sim/project.test.ts` | The yard's what-if: the baseline is what the demo does, each lever has its effect, the page's world untouched |
| `src/domains/model/scene/shapes.test.ts` | Floor plans that stand up, their holes; glTF bodies fitted, coloured, refused, a box in the place of a missing one |
| `server/twin.test.ts` | The gateway: telemetry, mappings, sources (HTTP, WebSocket, an MQTT broker, one of a deployment's own), refusals, commands passed on, the record, a restart, the token |
| `server/people.test.ts` | Who may give which command: by name, by group, by type; whose word is taken for it; what each is offered; that it is logged and passed on |
| `server/discovery.test.ts` | Devices that describe themselves, by what the firmware of a Wyvern node really publishes (`server/fixtures/`); commands to them, and none carried out late |
| `server/examples.test.ts` | The settings and models in `examples/`; the flat with Wyvern nodes: who stands where, and what its rules say; frames of a camera system, and the script that plays them |
| `server/portable.test.ts` | The portable core: every module it leads to names no runtime, and a gateway answers a plain `Request` |
| `server/node.test.ts` | Node's side of the server: bodies and their limit, compression, a reader that goes away or falls behind |
| `server/models.test.ts` | The examples in `docs/MODELS.md` are read and run |
| `src/domains/warehouse/sim/commands.test.ts` | Each operator command: accepted, idempotent, `not_found`, `invalid` (a missing or wrong-typed id included), `invalid_state`, and its effect over time |
| `src/domains/warehouse/sim/simulation.test.ts` | Invariants of the demo over two simulated hours; no truck is booked on a closed bay |
| `src/domains/warehouse/sim/source.test.ts` | A backend and a client in one process: snapshot on connect, following arrivals and departures, buffering and de-duplication, resync after a dropped link, command results; the reference backend's gap-free sequence numbers and whole-entity messages. Recovery: a failed snapshot asked for again, a late one ignored, the backlog cleared and bounded |
| `src/twin/httpFeed.test.ts` | The HTTP feed: reconnecting with backoff after the stream closes, the wait reset once it is up, a constructor that throws, request timeouts |
| `src/domains/warehouse/sim/trend.test.ts` | KPI changes: none before a real reading, signed differences since the first reading, the network added up, a one-hour window, a clock that goes back |
| `src/domains/warehouse/sim/derived.test.ts` | Alert rules, escalation and clearing; bay history, seeding and booking estimates |
| `src/domains/warehouse/scene/interior/plan.test.ts` | Every dock is a door, everything stands inside the hall, doors do not overlap, aisles are clear, the layout is deterministic, a hall with no known stock, the apron as deep as a reversing truck; the racking's block where its rows stand |
| `src/app/urlState.test.ts` | Parsing, formatting and round-tripping the view in the URL; a linked pick inside a hall made once the hall is entered, retried a bounded number of times |
| `src/app/config.test.ts` | Configuration: defaults, the precedence of the four layers, presets, that a URL can switch features off but not on and cannot name a trusted origin, customer names (own keys only), and that the schema and the example file in `public/` agree with the code |
| `src/embed/bridge.test.ts` | The host API: the `getState()` summary survives JSON, `select` and navigation refuse what does not exist, unknown settings are ignored, commands report their result, event subscription, the origin-trust rule |
| `src/embed/tools.test.ts` | Tools: well-formed definitions with unique names, conversion to the Anthropic and OpenAI shapes, reading, finding and pointing, a bad call answered instead of thrown, operation tools mapped one to one onto commands, and no command sent from a read-only view |
| `sdk/index.test.ts` | The SDK: the URL a view opens on, the handshake, calls and their answers, a refused call, events and unsubscribing, messages from other windows or origins ignored, the timeout, `destroy` |
| `src/domains/warehouse/sim/remote.test.ts` | What a backend reports that the build does not know: an unknown carrier is drawn in the fallback livery, an unknown product is left out, an entity with no place is ignored, an id such as `__proto__` stays an ordinary key |
| `src/domains/warehouse/protocol/openapi.test.ts` | `docs/openapi.yaml` against the code: it parses, has the contract's routes and the command status codes, lists the same ids and states, resolves every reference, and requires nothing of a snapshot that the reference backend does not send |
| `server/mcp.test.ts` | The MCP server: handshake and protocol version, requests and notifications, the tool list and its hints (only `depart_truck_now` destructive), read-only mode, the read tools (one site's forklifts only), rejected commands and bad arguments as readable tool errors, an unreachable backend, the HTTP backend against the contract's status codes, and a gateway's model through its own three tools |
| `server/static.test.ts` | Static-file resolution: real files, the app-shell fallback, and that no path escapes the served folder. Response headers: `nosniff`, the referrer policy, and `frame-ancestors`, including a bad list failing closed |
| `src/scene/quality.test.ts` | The rendering tiers and the governor: the pixel-ratio cap per tier, the latest visibility change; it leaves a smooth view alone, steps down within seconds when frames are slow, ignores pauses and its own hitches, climbs back one tier at a time, respects its ceiling, and backs off after a step up that does not hold |
| `src/scene/capability.test.ts` | Detecting WebGL2 without throwing |
| `src/store/useStore.test.ts` | "Try again" leaves the building the scene failed in; the view and the phone sheet: lifting what is in view above the open sheet and back, across layout flips, in and out of a hall; picks and centring inside, on a phone and a desktop; a pick placed late framed once, or let go; re-framing after a resize or a turned phone (a pick only while the view is still on it, after a zoom, a twist or Stop following too, and a view dragged off it keeping its middle while the pick stays in view, in the yard and in a hall), not while the window has no room (a dot or a line too), the view the reader set kept through a hide and a show, and an embed opened with no size framed for its link once shown (a site, its hall and the way out, a pick at its zoom, a truck followed); the network clear of the desktop's map as it opens and closes; Follow and H inside a hall, and a followed truck let go when it leaves through its door; a link straight into a hall and its way out, and from one hall into another; a yard pallet picked from inside, and a truck on its way; the network framed again for a new language, the phone's KPI strip, fonts that came in late (those its own measuring started too) and a resize at the heading it has, the first three only while the reader has not moved it; the opening view (`openView`) and a site's home without the right-hand card; notices that pass and that stay; a hall framed again for its banner, card and camera tools as drawn: at once as they are drawn with it, eased as they change, for its own site only, and not over a pick, a followed truck or a view the reader moved |
| `src/app/startup.test.ts` | A start-up that fails still shows the view |
| `src/app/motion.test.ts` | Lights and pins hold still when the system asks for less motion |
| `server/http.test.ts` | The reference server over HTTP: commands from programs and its own pages, cross-site refusals, the byte cap, an unreadable file answered without a crash, the SDK's cross-origin header on the resolved path, the bind address and `CORS_ORIGIN` |
| `src/components/ui/KpiCards.test.ts` | A KPI change: hidden at zero, arrow, colour and sign, and since when |
| `src/components/ui/panels.test.ts` | Panels drawn to markup: "Demo" vs "Live", a booked bay's state in the ops panel, the account chip not a button, search with no results, a site's status from its alerts and the link |
| `src/components/ui/modal.test.ts` | The shortcuts card's keyboard: Tab kept inside, Esc and `?` close, nothing reaches the view behind |
| `src/components/ui/pills.test.ts` | Pills over the scene: at most three fifths of the screen, a site's code whole and its long name cut; in a hall's stock pill the product name giving way and its units and state whole |
| `src/components/ui/contrast.test.ts` | Text contrast of both themes' tokens and the dock timeline's bars, read from the stylesheet; carrier dots on the dark theme lightened only as far as 3:1 on every surface they sit on; a site's code in white or dark on its own colour, along the whole of a fading chip |
| `src/components/ui/action.test.ts` | Operator buttons: mounted again after StrictMode, a refusal or a failure reported and the button released |
| `src/app/extensions.test.ts` | What a deployment adds: carriers and products with defaults and checks, an added carrier driving in the demo, languages and rewording, alert thresholds, a custom alert rule, a rule that throws, a custom tool, and one broken extension not stopping the others |
| `src/domains/warehouse/sim/sites.test.ts` | A deployment with some of the sites: the world is built for those only, ids keep their meaning, alerts and search stay within them, an unknown selection keeps every site, and the opening scene is rebuilt identically |
| `src/i18n/i18n.test.ts` | Translation coverage, unused entries, placeholders, spacing between Chinese and Latin text, fallback, the example configuration's keys in use; numbers, percentages and times in the language's locale, English figures for a locale the browser does not know, a dash for a figure that is not a number; a count's form for its number in English, Chinese and a language with more forms, an English singular for every count and its number passed at every call (comments ignored), a reworded count without its old singular, one listed unchanged with it, a deployment's own forms kept when it rewords the plain one, and entries that are not text ignored |
| `src/app/sections.test.ts` | Sections a deployment adds to the cards: on the cards of their kinds and in order, the wrong ones left out with a reason, only lines that are lines, how often they are asked, a failure said once |
| `src/app/firstPaint.test.ts` | The first paint: one inline script sets the theme before the stylesheet paints, as the app picks it; the phone bar's colour; the loading bar |
| `src/app/layout.test.ts` | The two layouts: desktop scaling up only as far as the window leaves room, the phone layout for narrow windows and touch screens, counting only the panels drawn, the lift into the strip above the sheet, the KPI strip giving way where its measured foot meets the controls, and measured with the phone's styles; what stands at the top of a phone (the KPI strip, the top bar or nothing) and the room the camera controls have without the top bar; a touch screen's larger desktop controls and where the phone's camera controls stand; no re-framing for a keyboard that resizes the page over a field being typed in, a settle as it goes down; the pointer hooks following their media queries |
| `src/components/ui/phone.test.ts` | The phone layout drawn to markup: top bar, More menu, the sheet's tabs and a selection's details, the compact view, the way out of a hall, the network card's wording |
| `src/components/ui/sheet.test.ts` | The phone sheet: opening on a selection and going back after, drags and pulls that open or collapse it, following the finger past the slop, a pull from its content told from a scroll, tabs |
| `src/hooks/layoutChange.test.ts` | A change of layout (the sheet moving to the side or back, the phone layout coming or going) frames the view again at once, and nothing else does |
| `src/hooks/measureOrder.test.ts` | Panels measured with the styles of the layout they are drawn in: the layout marked before any layout effect runs |
| `src/domains/warehouse/panels/timeline.test.ts` | The dock timeline: trucks and whole bay ids, the key, a half-hour mark left out where the "now" label would cover it, opening a truck that has left |
| `src/components/ui/toolbar.test.ts` | Camera controls on a short window: tools folded into a menu once they do not fit, zoom always kept, never fewer tools in more room |
| `src/components/ui/roving.test.ts` | Arrow keys, Home and End among items in a column or a row, kept from the camera; a tab strip shows the tab moved to and keeps Up and Down; Esc in search clears, then leaves |
| `src/components/ui/chrome.test.ts` | The interface chrome: focus rings inside scrolling lists, site plates out of the Tab order, key hints and names in More tools and the shortcut list, the More menus' speed label and clock, the sheet's width and handle, the solid top bar on the low tier, the shadow at a list's foot, search rows, the focus given back on closing a card, 44 px touch targets, camera controls in a column, a row or out of the way, hatched booked bars; the keyboard shortcuts offered while a mouse or trackpad is there; the language switch's names; the carrier dots' colour; the wide phone layout's row; the camera controls beside the card or at the edge; the banner, card and controls measured as drawn; room for the ring where a list or card scrolls a control into view, the sheet handle's ring inside it, and the operations list's load on one line; a phone card's rows left in place as the keyboard reaches its pinned head, whose buttons' ring shows whole over its cover |
| `src/components/ui/DetailPanel.test.ts` | The desktop card on a short window: tightened only where it would not show whole, decided on its height without the tightening, fitted to the room it has with the operations panel at its tallest whatever the panel's tab, fitted again as its box or rows change size, spacing taken out and never added, and, where the room is low and the head is pinned, a head that takes one line once the rows are scrolled and is whole again near the top, the rows kept in place and the card's own head measured when it is shown |
| `src/components/ui/MiniMap.test.ts` | The network map's truck dots, frame by frame, in the colour the lists give their carrier as it is then, on either theme |
| `src/domains/warehouse/panels/DockTimeline.test.ts` | A visit that is over opens its details from its bar, a live or booked one its truck; the details come right after their bar for the keyboard, and every bar keeps its place in the page as they open and close, so a focused bar keeps the focus; they say who, when and how far, offer the truck while it is about, and close when their visit is no longer drawn; no effect hands a scroll call's answer to React; a visit the chart's edge cuts runs off it at least 16 px wide, 4 px short of the bar beside it |
| `src/domains/warehouse/panels/ShipmentTracker.test.ts` | The tracker's step says what it counts ("Loading 2/6 pallets") |
| `src/domains/warehouse/panels/details.test.ts` | The cards' wording: what each count counts, one truck or pallet today in the singular, a forklift at its charger, the charge buttons' hints, the Follow icon, wrapping sublines, the pinned head |
| `src/domains/warehouse/sim/wording.test.ts` | The counting vocabulary: docked, inbound, in use, pallets moved, speeds, weights and distances, the low-stock line for plural names, a count of one in the singular |
| `src/domains/warehouse/sim/view.test.ts` | Site roll-ups: a forklift on its way back to charge is not working |
| `src/hooks/markRunsOn.test.ts` | A card marked while rows run on below its pinned actions, not while less than a row (`SHADE_ROOM`) shows under its head, and let go when it goes |
| `src/hooks/useStripEnds.test.ts` | A row of tabs wider than its place: faded only at an end that has more, moved no further than the tab that shows needs, turned by the wheel until its end |
| `src/hooks/useUiScale.test.ts` | The interface scale: smaller for a finger's controls on a wide, short window, and measured again when the pointer changes between a finger and a mouse or the window is resized |
| `src/scene/camera.test.ts` | Centring where the panels leave room, the view held inside a hall (the room left of the panel on a desktop, above the sheet on a phone), which site is in view, the phone's home and network views; turning and zooming about the framed point (wheel, buttons and pinch, no further out than a hall allows), whether a pick stands in the room the panels leave through either lens, the entry view in the same share of the room, the network view fitted clear of the panels with cards and pills as wide as the page draws them (the KPI column, long names, the open map, a touch screen's panels; on a phone pills lifted clear of one another, under the KPI strip, above the sheet and off the controls, and up into the room the strip leaves where it or the top bar is not drawn), the least move that clears them, turning at once about the framed point, the side doors' apron, no shift without a right-hand card, a goal that is not a number not taken; a right-drag and a two-finger twist turning it about the framed point; a hall's view on stepping in, through a real camera and either lens, at many desktop and phone sizes: the floor, its walls and racking 8 px clear of every panel drawn over it (the banner, the card and the camera tools as measured), within the hall's bounds (each edge pinned), the design kept where it is clear already and never larger |
| `src/domains/warehouse/scene/Pallet.test.ts` | A staged pallet picked from the location pin over it as from the pallet itself, through the scene's own pointer events, and named above its pin, not over it |
| `src/scene/SceneHtml.test.ts` | `SceneHtml` draws nothing until the canvas has connected its events, then the `Html`; HTML in the scene drawn only through it |
| `src/scene/declutter.test.ts` | Labels that would cover each other lifted clear, the lowest kept on its anchor |
| `src/domains/warehouse/scene/interior/picked.test.ts` | A pick marked inside the hall: placed only once the hall knows where, framed round a forklift and its load, turned with the wall, shown through the racks only for forklifts |
| `e2e/check-build.test.ts` | The browser check's build: no `.env` file and no `VITE_*` variable of the machine it runs on reaches it |
| `e2e/check-size.test.ts` | What a visitor downloads: what the page names counted together, each later part by itself, and no pass for a folder that is no build |
| `src/domains/model/pace.test.ts` | A step costs as many times more as there are things, not the square of that, and one of each example leaves a frame its time |

A few tests draw components to markup in Node (`react-dom/server`). What only a browser shows is checked by
`npm run check:browsers` (`e2e/*.spec.ts`, Playwright): the built app in Chromium, Firefox and WebKit, on a
desktop and a touch phone, with axe-core's WCAG 2.2 A and AA rules, and every text of every example measured against its
box in each language (CONTRIBUTING.md).
