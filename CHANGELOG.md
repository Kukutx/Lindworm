# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.11] - 2026-12-31

### Added

- **The whole of Bologna** (`?domain=bologna`): all of the municipality instead of its middle, 62,532 buildings, 22,258 stretches of street and path and 111,350 trees.
- **Hills.** The ground of a town may be other than level: `npm run town -- --relief FILE` takes heights and contours, and streets, parks, buildings, trees and the model's own things lie and stand on the land. Bologna has its own, from 47 m under the Piazza Maggiore to 328 m over it.
- The sun study counts what the hills take of the sun, lays its map on the slopes, and stands a building that is tried out on them.
- `npm run town -- --within FILE` keeps what lies in given outlines, such as the districts of a municipality.

### Changed

- Bologna's lists and figures are those of the whole municipality, where they were those of the centre: 173 schools, 284 parks, 19 hospitals, 18 stations, 94 charging points and 53 car parks.
- Where a model has more things than an assistant is told of at once (500), it is told the first of each type.
- The small picture of a city shows what it opens on.
- The squares of a town are made a little in each frame instead of one whole.
- The map in the corner shows the whole of a town in squares, not only the places of its model.
- A height of 0 in a city's survey counts as not measured: it then comes from the other map of the same buildings, where the two are about as large.

### Fixed

- The states of a kind of thing on a place's card can be told apart by a mouse where they take two lines: each is 24 px high.
- On a phone with a keyboard, closing a card that was opened from the search gives the focus back to the Search button instead of dropping it.

## [0.1.10] - 2026-12-30

Lindworm, called WareTrack until now, is no longer about warehouses alone. The program is now three layers: a core that any
digital twin needs, a shell that knows no business, and domains. The warehouse is one domain; the other draws any business
from a model file. Nothing here is connected to a real site: out of the box every view shows a simulation, and says so.

### Added

- An online demo at https://kukutx.github.io/Lindworm/, with the built-in simulation. Every change on main that can
  alter it publishes it again.
- **Twins from a model file.** One JSON file says what kinds of things there are, what is known of each, how they look,
  what may be done to them, what to watch for and where they stand; scene, lists, cards, alerts, search, map, links,
  replay, what-if and assistant tools all come from it, with no code. Five come with the build, a factory, a
  microgrid, a hospital, a city and a home: `?domain=factory`, `?domain=microgrid`, `?domain=hospital`, `?domain=city`,
  `?domain=home`. A deployment names its own under `model`. See docs/MODELS.md; the
  file has a JSON Schema, and a view that cannot use a file says on screen everything that is wrong with it, and where.
- **The middle of Bologna** (`?domain=bologna`): 17,464 blocks with the heights of the city's own survey, 4,550 streets and paths and 14,043
  trees, with the city's schools, parks, hospitals, stations, car parks and charging points. The free spaces of three car parks are live from the city's open data. Nothing
  of it is simulated. docs/CITIES.md says what this is good for
  in a municipality, what its figures rest on and what is missing.
- **A town around a model** (`geo`, `surroundings`), made from maps by `npm run town`: its buildings can be found and picked, and say how their height is known.
- **Towns in squares** (`npm run town -- --tile 500`): the view shows the town as it looks from afar first, fetches the squares it looks at and lets go of them later, so that a town may be
  as large as a whole city. Bologna is one.
- **City models in CityJSON** as the buildings of a town (`npm run town -- --buildings model.city.json`), in the UTM grids, the Dutch one or degrees.
- **Sun and shade** (`S`): light and shadow at any hour of any day, hours of sun at a point and on the ground, and a building that is tried out and dragged about, with what it
  takes. The feature `sun` switches it off.
- **Where it has been busy** (`B`): how often something came by each spot of the ground, or for how long something was there, of all that moves or of one kind,
  with the busiest spots by number and by what stands there. An assistant can ask for them (`busiest_spots`, `busiest` in the host API). Of what the view has watched, or of a recording it shows. The feature `busy` switches it off.
- **Sections of a deployment's own on the cards** (`addSection` in an extension script): lines from another system, or anything a page can draw,
  over a thing's buttons. See docs/EXTENDING.md.
- **Open data without a gateway** (`feeds`): a view asks public interfaces by itself and shows real figures only.
- **Italian**, for the interface, the models that come with the build and the map in a conversation.
- A model in which nothing goes on says “Static data”, and has no pause, replay or what-if.
- **A gateway** (`npm run api -- --twin plant.json`) between existing systems and the views: it takes reports over
  HTTP, asks existing APIs every so often, reads their JSON by a mapping in a settings file, passes commands on, keeps a
  record and finds it again after a restart. Contract version 2 is the same for every model.
- **Who may give which command** (`people` in a gateway's settings), by the name and the groups a sign-in proxy gives. A view shows each person the
  buttons they may use, an assistant is told only of those commands, and the log says who gave what. An assistant can sign in at such a proxy (`LINDWORM_API_TOKEN`).
- **Formulas that ask what is where:** `distance('truck')`, `nearest`, `near('truck', 5)`, `inside('person')` and `area('zone')`, by
  the ground things take up. People too close to vehicles, how full an area is, which area something is in.
- **What is followed as it moves**, by cameras, tags or trackers: a gateway works out how fast it goes and which way it faces where only
  positions are reported, and takes out what a system no longer names (`forget`). `pace` can be asked for in formulas, a rule can
  leave a line in the feed (`say`), and `examples/tracking` is a hall of people and forklifts to start from.
- **Replay.** The last half hour of what the view has watched can be shown again, at up to four times its speed,
  saved to a file and opened later (`R`, the host API's `startReplay` and `stopReplay`, the tools `show_past` and
  `back_to_now`). Where a gateway keeps a record, the view can show that too.
- **What-if.** The world run forward from now, as it is and with something changed, side by side: arrivals, handling
  speed, forklifts and open bays in the warehouse, and whatever a model names (`W`, `levers` and `project` in the host
  API, the tool `what_if`). The figures rest on the simulation's or the model's rules, and the card says so.
- **A warehouse of your own size.** `sites` in the config file can replace the built-in five sites: the kind of
  building, how many bays and chargers, how large. Before, this took code.
- **Planned arrivals.** The warehouse contract takes `plannedAt`, `arrivedAt` and `delayReason` for a truck. Its card then says how
  late or early it is and why, and an alert names a truck on the road that is expected 15 minutes late or more
  (`lateMinutes`). Nothing is said where the backend does not report it.
- The warehouse contract takes a `position` for trucks and forklifts, which are then drawn where they are.
- Assistants over MCP can be pointed at any model a gateway serves (`--api …/api/v2/{model}`), with the tools
  `get_overview`, `list_things` and `operate`.
- **The map in the conversation.** An assistant whose client supports MCP Apps can show a model's live map in the chat (`show_map`): things in
  the colour of their state, open alerts, and the figures of what is picked, which the assistant is told of. It can only look.
- The MCP server speaks the protocol's revision 2026-07-28, which has no handshake, beside those with one up to 2025-11-25.
- **The way a pick has come.** Behind a picked vehicle the ground shows where it has been in the last half hour of the clock, and
  where it stood and for how long, now and in a replay. It is read from what the view has recorded; under a backend that reports
  no position there is none, as the picture then only acts out a likely way. The feature `trail` switches it off.
- Trends on cards: where a figure is heading and when it meets its limit, only where its readings bear that out.
- **Commands that are told something.** A model's command can ask for numbers, texts, choices and flags: the card shows a form,
  the tool `operate` says what is expected, and a gateway passes them on.
- **A finger's reach.** A tap in the scene picks the nearest thing within the 44 px of a control, not only what is exactly under it.
- A low-stock alert opens the site's stock at the product's line and lights it up for a moment. Chargers can be picked inside a hall.
- **One command, many things.** A model's command can change every light in a house or all that belongs to a room, and a place's
  card offers the commands of the thing that speaks for the whole of it (`desk`).
- **Sources.** A gateway listens to WebSockets and MQTT brokers besides asking HTTP APIs, and `--plugin` adds other kinds.
  Mappings read latitude and longitude, messages that name one figure, and lists of tags.
- **Devices that describe themselves.** A connector of the kind `homeassistant` finds the devices on an MQTT broker that announce
  themselves the way Home Assistant defined (tried with Wyvern's nodes; ESPHome, Zigbee2MQTT and Tasmota
  use the same form): a new one is in the twin once it is switched
  on, and goes offline by the broker's word.
- **Commands to devices.** `commands.via` sends the model's commands through an MQTT connector, to a device's own component or to
  a topic. One that cannot be delivered at once is refused, not kept for later.
- `examples/wyvern`: a flat whose rooms are measured by Wyvern sensor nodes, with the broker and the gateway in one `docker compose
  up`. It says when a node or its sensor fails, when opening a window dries a room and when not, and when mould can grow.
- In a mapping, `only` picks messages, `gone` says when a thing has left, and `*` among `names` stands for any other code. In a
  model, `title` names the property shown in place of an id, and `silent` may be a formula.
- A view that opens knows how long a gateway's rules have been watching something: an alert that has to last six hours is there at
  once and not six hours later (`watch` in the snapshot).
- **Shapes of your own.** A model draws floor plans that stand up, with holes, and bodies from glTF files.
- **From a cause to its consequences.** An alert says what else it has a hold on, such as the shipment and the next truck of one
  that nobody is unloading, or the machines behind a compressor: in the bell, on the card, in `getState()` and for assistants.
- **A portable core.** `npm run build:core` makes one module of the twin core and the gateway that runs in Node, Deno, Bun or a
  worker.
- **Storeys.** A model's building can have floors. The view shows one at a time, or the whole building: a switch beside the scene,
  `PageUp` and `PageDown`, `?floor=`, `showFloor()` in the host API and the tool `show_floor`. Picking something shows the
  storey it is on.
- **What comes, stays and goes.** A model's things can stand at one another (a patient at a bed, a pallet on a truck) and go
  along with it, arrive by themselves and leave, and be given the next free one of a kind (`next('bed', 'free')`).
- **Colour by a figure** (`shade`), such as a room by its temperature, with its scale on the card; parts drawn only while
  their thing is picked (`picked`), such as what a camera sees; and a `size` of its own for one thing.
- **Outlines of their own.** Fields, roads and blocks each have their own form (`outline`, `line`, the shape `plan`), coloured by
  state or by a figure, picked and marked by that form. A place can be a quarter of a town, kilometres across.
- **From a map or a drawing.** `npm run plan` turns GeoJSON and DXF files into the things or the walls of a model.
- The corner map shows the outlines of what is in a place.
- Formulas can add up what refers to a thing wherever it stands (`sum('sensor[room].heat')`), and a model can set the step its
  formulas are run in (`clock.step`).
- **Layers and lists by state.** A place's card in a model says how many there are of each kind and how many of them are in which
  state: a press on a state lists just those, and the eye beside a kind leaves it out of the scene and the corner map. Also
  `?hide=`, `hide()` in the host API and the SDK.
- On a phone, Back closes the open card, then leaves the building, before it leaves the page.
- The demo offers its other examples in the list of sites.
- Lindworm can be put on a phone's home screen, where it opens without the browser's bars.

### Changed

- The first visit downloads a tenth less: of three.js and of the motion library only what is used comes along.
- The wheel, a trackpad's pinch and two fingers zoom to what is under them, no longer to the middle of the map.
- On a phone the open sheet follows a finger that pulls it down by its content, the tabs' counts make way so that the tabs fit,
  and the sheet keeps its tab when the window changes its layout.
- On a phone, the view of the whole network shows its sites whole where they are larger than their names.
- A model's place is framed whole in the room the panels leave, at every window size; on smaller desktops and tablets
  part of it was under them.
- **WareTrack is now Lindworm**, because it shows any business, not warehouses alone. Nothing answers to the old names, except
  that recordings saved under them still open. A deployment or a host page changes these:

  | Before | Now |
  | --- | --- |
  | `<ware-track>`, its events `waretrack:*` | `<lindworm-view>`, `lindworm:*` |
  | `window.WareTrack`, `WareTrackClient` | `window.Lindworm`, `LindwormClient` |
  | `waretrack: 1` in `postMessage` | `lindworm: 1` |
  | `waretrack.config.json`, `window.WARETRACK_CONFIG`, `window.WARETRACK_EXTENSIONS` | `lindworm.config.json`, `window.LINDWORM_CONFIG`, `window.LINDWORM_EXTENSIONS` |
  | `WARETRACK_*` environment variables | `LINDWORM_*` |
  | `sdk/waretrack-embed.js`, `waretrack-core.js` | `sdk/lindworm-embed.js`, `lindworm-core.js` |
  | The carrier `waretrack` in the warehouse contract | `lindworm` |

  The language, theme and lens a reader had chosen are asked for afresh, since the browser kept them under the old name.
- In the built-in simulation trucks no longer drive through each other: they queue at the gate, and one sets off across the
  yard, or out of it, when its way is clear. A truck held at the gate holds up those behind it.
- Forklifts serve the truck that has waited longest. With fewer of them than bays, a truck on the last bay was never unloaded.
  They also pull straight out from between the chargers and keep clear of the pallets waiting in the yard.
- In live mode, what no backend has reported is shown as "No data", never as a default or a zero.
- In live mode vehicles move at the pace of the backend's own clock.
- A step of a large model takes about a quarter of the time and a recording about a ninth of the memory
  (docs/PERFORMANCE.md). Recordings are saved in a new form (version 2); files saved before still open.
- In the demo a truck's ETA is when it reaches the gate, as it is with a backend; the dock timeline still books a bay from
  when the truck is on it.
- The servers compress text and streams, and a view that falls far behind no longer holds up the others.
- Contributors: a pull request is checked in Chromium, Firefox and WebKit, and the Docker image is built and started. Every text of
  every example is measured against its box in each language, and what a visitor downloads and what a step of the simulation
  takes are held to a limit.
- Contributors: warehouse code moved to `src/domains/warehouse/`, and `src/domain/domain.test.ts` keeps the layers
  apart. The config file, the URL, the host API, the SDK and contract version 1 work as before.

### Fixed

- Bays that nobody named are named in the reader's language ("车位 2", "Baia 2"), in lists, cards, messages and the search, which still finds "Bay 2".
  Ids and the plates over the doors stay as they are. The names on the network map are over the outline of what is in view, no longer under it.
- Inside a hall in a narrow window the banner that leads back out shows the site's name, over two lines, where it used to be cut to a few letters.
- A phone turned, or a window resized, leaves the view where the reader took it when that is right off what is picked; it used to go back to the pick.
- Forklifts let one another by before a bay and on their lanes, keep to one lane out and another back, and back in at their chargers. A dozen at work used to stand in
  one another for six to twenty minutes in half an hour, depending on the site; now for less than three.
- While the browser gives the 3D view back after a graphics fault, the sites' labels no longer show through its notice.
- Esc and the other shortcuts work while a slider has the focus.
- A model that draws with glTF files no longer has the page fetch its own script ahead a second time.
- A place of a few metres is framed as large as the room allows.
- The gateway serves every model of the build by its name, not the factory and the microgrid alone.
- A phone's or tablet's sheet stands as it was left after the window went over to the desktop layout and back.
- A click on the floor of a model's place lets go of what is picked, as one on open ground does.
- The site's name on the operations panel no longer pushes its tabs out of sight.
- On a desktop the lists that do not fit beside one another can be reached with a mouse: the row fades where it goes on, and
  scrolls by the wheel or by an arrow at its ends. The list that shows is always in view, whatever chose it.
- The last hour above the dock timeline is no longer cut off at the panel's edge.

### Security

- Development tools updated: Vite 8.4.6 and cross-spawn 7.1.2 close published vulnerabilities in the development
  server (remote code execution when it is open to the network) and in starting programs on Windows.

## [0.1.9] - 2026-12-11

### Changed

- Zooming with the wheel, the + and − keys and buttons, or a pinch zooms about the middle of the map the panels
  leave free (left of the details card on a desktop, above the open sheet on a phone), so a picked item stays where
  it is instead of sliding toward an edge.
- Turning a phone or resizing the window frames what you picked again, clear of the panels, unless you moved the
  view off it: then what you were looking at stays in the middle, as long as the pick stays in view; otherwise the
  pick is framed again. Zooming, turning the view, opening the sheet and Stop following do not count as moving it.
  "Centre on this" brings the pick back into the middle.
- Translations: a count can have one entry per plural form of its language (`"{n} units|one"`, `"|few"`,
  `"|many"`), so languages such as Polish word every number correctly.
- Deployments: the translation keys "1 pallet staged", "1 forklift working", "1 metre to go" and "An extension
  could not be loaded and was skipped" are gone. Translate `"{n} pallets staged|one"`,
  `"{n} forklifts working|one"`, `"{n} metres to go|one"` and
  `"{n} extensions could not be loaded and were skipped|one"` instead; a language with one form needs nothing new.
  See docs/EXTENDING.md.
- Deployments: rewording a count under "en" drops its built-in singular unless that is reworded too. Plural forms a
  deployment gives itself are kept when it later changes the plain wording.
- Contributors: render-heavy test files set their own timeout; every other test keeps vitest's 5 s.

### Fixed

- English counts of one read in the singular wherever the interface counts: "1 pallet would stay behind", "0/1
  pallet loaded", "1 unit", "Network · 1 site", "Outbound today 1 truck", "Put-aways today 1 pallet".
- On a desktop, a two-digit load in the Docks and Trucks lists, such as "7/10 pallets", stays on one line, in
  English and Chinese. Truck ids, carrier names and status chips stay whole, and forklift tasks keep their full
  width.
- When you Tab through the phone sheet's lists, upright or on its side, a row scrolled into view at the bottom of
  the sheet shows its whole focus ring; before, its bottom line was cut off. Other scrolling lists and cards leave
  the same room. On an upright phone the sheet handle's focus ring is drawn inside the sheet's rounded top, so the
  screen edges no longer cut off its sides.
- The keyboard focus ring on a card's Centre on this, Follow and Close buttons shows whole instead of losing its
  top edge, on a desktop and in the phone sheet.
- A translation in a deployment's configuration that is not text (for example `null`) is ignored instead of
  blanking the interface.
- An English translation file that lists strings unchanged, as translation tools export it, no longer turns off the
  singulars.

## [0.1.8] - 2026-12-11

### Changed

- On a phone held on its side, or a short, wide window in the phone layout, from 600 px wide, the sheet now stands
  at the right of the screen instead of across the foot, as map apps do sideways. It is 44 % of the screen wide
  (300 to 400 px) and reaches from under the top bar to the foot. It opens and closes with the same handle, swipe,
  tabs and keyboard as before.
  - Collapsed, it rests at a middle height that still shows its tabs and first rows, and never less than its
    88 px peek.
  - The KPI strip, the "Back to the yard" banner and the map stand to its left.
  - While the sheet is collapsed, the zoom and home buttons stand over it at the right edge, within reach of the
    thumb. They move beside the sheet when it opens.
  - The view does not move when the sheet opens or closes.
  - Upright phones, square windows and screens under 600 px wide keep the sheet at the foot.
- Beside the side sheet, the map uses the room to the sheet's left:
  - a site's starting view and Reset view show the whole site, with its buildings, dock fronts and docked trucks;
  - the network view shows every site's name and, where the screen leaves room, its buildings;
  - halls and picked items are framed in the middle of that room, halls 4 to 28 % larger than over a sheet at the
    foot.
- Beside the side sheet, the KPI labels stay on one line and shorten on narrow cards ("Stock", "Docked",
  "On time"), so on short screens such as 675 × 312 the strip stays a single row.
- Beside the side sheet, the top bar's row spans the screen instead of the centred 640 px row, so search results,
  notifications and the site menu start at the left edge, in line with the KPI strip. Messages such as
  "Screenshot saved" appear over the map left of the sheet.
- Beside the side sheet, each list row shows its progress or minutes under its status, so truck and forklift ids
  stay whole even on a 300 px sheet, with the carrier's colour dot and, where it fits, the carrier's name. A
  forklift's task can take two lines, and the network's five tabs fit without scrolling.
- On a desktop, resizing the window frames a site's starting view that nobody moved again for the new window, as
  Reset view does. A view you moved keeps its centre.

### Fixed

- Turning a phone re-fits a hall, or a site's starting view, that nobody moved to the new screen, whether the sheet
  is open or closed. Stepping back out of a hall after turning the phone shows the site's starting view framed for
  the screen as it is now. A view you moved keeps its centre.
- Switching between the perspective and isometric views re-fits a starting view or network view nobody moved for
  the new lens. A saved choice of isometric view is framed for it from the first moment.
- When the KPI labels wrap and the strip grows taller, a site's starting view that nobody moved is framed again
  under it.
- After the phone is turned, or the window is resized into or out of the phone layout, the "Back to the yard"
  banner and the desktop's camera tools size themselves for the layout they are shown in, so a hall is framed clear
  of them.
- A hall opened directly in a short desktop window is framed around the camera tools that fit there, not around all
  of them.
- The blue pin over a flagged pallet now acts as the pallet. Pointing at it shows the pallet's name and the pointer
  cursor, a click or tap opens the pallet's card, a double click centres it, and a drag that starts on it picks
  nothing. The pallet's name shows above the pin instead of covering it.
- On a desktop window too short for the right-hand card as it is (for example 1280 × 800, 1280 × 720, or a
  maximised 1920 × 1080 screen at 125 %), the card takes less room between its head, status line, tiles, section
  headings and action row, so more of its rows show. At 1280 × 720 the site card shows two inventory rows instead
  of a sliver. Rows keep their height. The card is fitted to the room left when the operations panel under it is at
  its tallest, so its spacing stays the same on every tab of that panel and as trucks come and go. A card that fits
  even then is left as it is, and the phone layout is unchanged.
- On a very short desktop window (for example 1280 × 680 or 1280 × 600) the right-hand card's head stays at the top
  while the card scrolls, so the card is always named and can be closed. At the top it shows the whole head; once
  the rows are scrolled it takes one line, the name with its centre, follow and close buttons, so more rows show,
  and it is whole again back at the top. The rows do not move as it changes.
- In the dark theme the dock timeline shows each visit in its carrier's colour, lightened just enough to stand out
  on the panel, with the truck's id readable on it. Bluepeak's navy no longer sinks into the panel or looks like
  WareTrack's blue, and stays the darker of the two. Visits that are over still show their carrier. A deployment's
  own carrier colours keep their hue and stay distinct, even ones that differ only in lightness, such as black and
  a grey, including carriers a deployment adds as it starts or later. The light theme is unchanged.
- In the dark theme every carrier's dot (the Trucks and Docks lists, a visit's details, the network map) has the
  same colour as its timeline bars. The dots stand out on the glass card and panel, even over a light part of the
  scene. The network map no longer draws Bluepeak's trucks in a navy that disappears into it.

## [0.1.7] - 2026-12-11

### Added

- `npm run check:browsers` builds the app with its default settings and checks it in Chromium, Firefox and WebKit,
  on a desktop and on a touch phone: it loads without errors, the 3D view draws and keeps its WebGL context,
  picking from the top bar and the lists opens their cards, the phone sheet opens and closes, the dark theme and
  Chinese apply, the keyboard focus stays on the timeline's bars and returns to a list's row, and the main states,
  the timeline with a chosen truck among them, pass the WCAG 2.2 A and AA rules of axe-core. It takes 3 to 6
  minutes (CONTRIBUTING.md).

### Changed

- In the phone layout on a wide screen (a touch laptop, a short desktop window, a phone on its side, a tablet held
  upright) the top bar's row and the KPI strip are as wide as the sheet, 640 px, and centred over it, instead of
  stretching across the screen; the site menu, notifications and search results span that row. Screens narrower
  than 736 px are unchanged.
- Without the right-hand card (`features=-detail`) the camera tools stand at the right edge, above the operations
  panel, and the network view uses the room the card would take.

### Fixed

- On the timeline a visit the chart's edge cuts is drawn at least 16 px wide, square where it runs off the edge,
  and never thinner than any other bar, so it can be pointed at, tapped and seen when focused; it still opens its
  details, and leaves 4 px before the next visit.
- In the dark theme a dark carrier colour such as Bluepeak's navy is lightened just enough to stand out on the card
  and on a chosen or hovered row, so every carrier's dot (the Trucks and Docks lists, a visit's details) reads as a
  solid dot; a deployment's own carrier colours are treated the same way, and the light theme is unchanged.
- A site's code on its own colour (the top bar's chip, the site menu, the network card, the site cards on the
  network map, the banner inside a hall) is written in white or dark, whichever reads, as on the teal Eastport
  Cold Chain; the chips' colour fades a little less, so white stays readable across the whole chip.
- Stepping into a hall shows the whole hall, its walls and the top of its racking, at least 8 px clear of the top
  bar, the KPI cards, the operations panel, the shipment tracker, the camera tools, the right-hand card and the
  "Back to the yard" banner, measured as drawn in each language; on large screens the hall is a little smaller to
  stay clear. On a phone the hall stays inside the screen, clear of the KPI strip, the sheet, the camera controls
  and the banner, instead of running past the right edge; on a phone held on its side it is shown smaller, but
  never below a readable size: where even that cannot clear the panels, as little of it as possible lies under
  them. The hall is framed again when the KPI strip's labels wrap.
- On a 2-in-1 the camera tools' "Keyboard shortcuts" button comes and goes with the keyboard and trackpad,
  without a reload.
- Screen readers and voice control: the phone's site chooser is named by the words it shows; the language switch
  says which language is on, and "中" is marked as Chinese.

## [0.1.6] - 2026-12-10

### Changed

- Every number, weight, distance, percentage and time is written as the reader's language writes it: "7,200 kg"
  and "96.4%" in English, "7.200 kg" and "96,4 %" for a language whose `locale` is `de-DE`. A language added
  without a locale, or with one the browser has no data for, gets English figures.
- The site card's stock reads "1,411 / 1,800 pallets" (on a narrow phone the unit goes to the next line whole) and
  the operations lists' progress "2/6 pallets" (on a phone, whose cell has no room for the word, "2/6"); the
  operations tabs' numbers count the rows of their lists; an empty Trucks list says "No trucks right now", and a
  charger whose forklift is full says "Charged" instead of "Docked".
- On the timeline a truck reversing onto its bay is drawn on the bay, as the counts call it docked, until its
  load is done; an opened visit's details come right after its bar for the Tab key.
- Pills over the scene are at most three fifths of the screen wide: a long site name ends in an ellipsis and its
  code stays whole; in a hall's stock pill the product name gives way and its units and stock state stay whole.
- On a window under 500 px tall a card's head, status line and action row are a little tighter, so its meter
  shows whole above the actions.
- Touch screens too short for the larger touch panels get the phone layout (below about 660 px tall when
  narrower than 1360 px, below about 530 px when wider).

### Fixed

- On a phone the network view keeps every site's name clear of the KPI strip, the open sheet and the camera
  controls (312 × 675 with the sheet open; at 360 × 640 with the sheet open, where five names need more room than
  there is, each stays whole and at most a few pixels under them), and is framed again after a language switch, when fonts
  arrive late and when the KPI strip changes height, unless the reader has moved it since.
- On a phone without the KPI strip or the top bar (`features=-kpi`, `ui=compact`) the network uses the room at
  the top, and the open sheet and the camera controls on it stand where the view is fitted for: site names no
  longer end up under the sheet.
- Turning the view with a right-drag, a two-finger twist or the tour's slow turn keeps what is picked where it
  is, as Q and E do, and framing the network again for a new window size keeps the heading.
- Without the right-hand card (`ui=none`, `features=-detail`) a site's home view is centred.
- A truck of the open hall's site on the road or at the gate, picked from inside, steps out and is flown to.
- On the timeline the keyboard focus stays on a visit's bar as its details open and close (Enter, Esc, the Close
  button, a click); it went to the page.
- A time or count missing from a backend's message (a visit without its pallets, a clock or an event time that is
  not a number) shows "—" instead of blanking the whole interface.
- On a 2-in-1 switched between touch and mouse, the interface's scale follows at once; it waited for the window
  to be resized.
- On a phone the Docks list says "No truck" for a free bay, ending in an ellipsis where it does not fit (it was
  cut to "No truck ass" at 312 px), and a one-site Trucks list names the bay without the site.

## [0.1.5] - 2026-12-10

### Added

- Follow works inside a building: a picked truck or forklift is kept in view as it moves, and the button reads
  "Stop following" until the view is moved or the hall is left.
- On the timeline, a visit that is over opens its details under its bay (truck, carrier, from–to, pallets, and the
  truck while it is still about), by touch or keyboard. Bars show "TRK-2051" where it fits; on a phone the rows
  and every bar are 44 px tall to tap.
- The phone sheet follows the finger while it is dragged and settles open or collapsed when let go; its handle is
  44 px.
- On a touch screen that gets the desktop layout (a tablet on its side), the camera controls, the top bar's
  buttons, search, the site picker, the operations tabs and rows, the notifications and the hall banner are 44 px;
  the clock's speed, the theme and the language move into the More menu there. A card's head buttons, its actions
  and links, Step inside, the network map button and the operations tabs keep their size and take taps in a 44 px
  box around them, so a card's head keeps its room; the network card's site rows are 44 px tall.
- `getState().sites[].docksInUse`, and `docksInUse` on each site of MCP `get_yard_overview`: the bays with a truck
  docked or reversing in, the count the interface shows as "Truck bays … in use". `docksBusy` is unchanged; it also
  counts bays booked for a truck still on its way.

### Changed

- Every count says what it counts, in the same words everywhere: trucks at a bay or reversing in are "docked",
  those on the road or at the gate "inbound". The KPI "Trucks on site" is now "Docked trucks" (its line "1
  inbound"); the site switcher reads "78% full · 1 docked"; a site's "Truck bays" and the Docks tab count the bays
  in use; a truck's meter reads "2/6 pallets loaded", its cargo "3/7 pallet spaces · 1,200 kg", the tracker
  "Loading 2/6 pallets", and a distance beside a time is spelled out ("112 metres to go"). Weights are in kg,
  speeds in whole km/h, and a one-site list no longer names the site under every bay and forklift.
- A forklift at its charger says which one ("Charging at C3"); one sent to charge says "no jobs until full"
  (it said "Stood down"), and the buttons that send it say so before they are pressed. A forklift on its way back
  to charge is no longer counted as working.
- Follow shows a map's location arrow, filled while following.
- Turning the view (Q, E, the rotate buttons) turns it about the point a pick is framed at, so the pick stays
  where it is instead of swinging under the panels.
- Inside a building, H and the Reset view button show the hall as it was stepped into and keep the pick; H used
  to leave for the yard.
- On a desktop narrower than 1440 px a hall opens in the same share of the room beside the card as at
  1440 × 900, instead of mostly under the card. On a phone with the sheet open, a pick is framed in the middle of
  the room left of the zoom buttons.
- The network view on a short window is zoomed out and moved just enough for every site card to clear the KPI
  cards, the tracker, the camera controls and the operations panel; on a phone it is fitted above the open sheet.
- "More tools" shows each tool's key at the right of its line, and the keyboard shortcut list names Q, E and H
  as the buttons do. The More menu labels the simulation speed; on a phone on its side the clock stands beside who
  is signed in, so the menu fits. The phone sheet takes the full width until a 640 px sheet leaves 48 px of map
  either side (from 736 px); wider, it is 640 px, centred.
- A list or card with more below shows a short, soft shadow at its foot (8 px, fading out) instead of fading its
  last row out; there is none where less than a row shows above it, as on a phone on its side.
- Esc in the search box first clears it, then leaves. Search results mark their kind with an icon and name the
  site at the right of every row.
- Site names and cards on the map are no longer Tab stops; the site menu and keys 1–5 reach every site, and
  screen readers still read and press them.
- A card's head, with its name and Close, stays at the top while a short card scrolls (not on windows under
  500 px tall).
- On a phone narrower than 340 px the top bar's mark gives its room to the site's line, so it is no longer cut at
  125 % text.
- Interface strings renamed, for deployments that translate them: "Trucks on site" → "Docked trucks"; the
  "on the way", "busy", "m left", "Stood down", "at bay", "Loading/Unloading {a}/{b}", status-line, low-stock,
  cleared-to-leave and stood-down-to-recharge strings, and the site switcher's and site cards' "{a}/{b} docked",
  are replaced by the wording above (`src/sim/wording.ts`, `src/i18n/zh.ts`). A translation of an old string
  falls back to English until it is translated again.

### Fixed

- Turning a phone or resizing a window with something picked frames it again once the window settles, in the
  yard and inside a building; with nothing picked, what was in the middle stays there.
- A link into a building (`?inside=`) opens on the hall at once, without a few frames of the yard's panels, and
  "Back to the yard" leads out of that site, not the first one.
- A yard pallet or container picked from inside its site's building (search, host or assistant) steps out and
  flies to it instead of showing nothing.
- A truck at a side door (WH-04 Out 1–3) is framed where other picks are, also while it reverses in.
- Without a right-hand card (`ui=none`, `features=-detail`) picks and the hall are framed in the middle of the
  view, not to the left.
- On a short landscape phone the picked forklift's name pill no longer sits under the top bar; on a narrow phone
  whose KPI labels wrap, the KPI strip makes way where the zoom buttons would overlap it.
- The focus ring of a row in the operations list, and of the phone sheet's tabs, was cut off; it is drawn inside.
- Up and Down on a focused tab strip panned the camera; they stay with the strip.
- Closing a card with the keyboard dropped the focus on the page; it goes back to what opened it.
- On the low rendering tier the top bar kept its blur; it is solid, as the cards are.
- In the dark theme, booked bars lost their stripes on a dark carrier colour; they are hatched with light stripes.
- On a phone layout too short for the camera controls' column, they stand in a row above the sheet, or make way.
- Low stock reads right for a plural name ("Nitrile Gloves stock is low at WH-02"), and in Chinese a Latin
  product name no longer runs into the words around it.
- With larger text on a phone, the line under a card's name and its status line wrap between their parts instead
  of being cut, and the KPI says "On time" where "On-time delivery" would take two lines.
- MCP `list_trucks` with status `docked` lists trucks reversing into their bay too, as `trucksDocked` counts them.
- The example configuration translated "Trucks on site"; it translates "Docked trucks".
- The network view keeps the site cards clear of the KPI cards on windows narrower than 1120 px, and allows for
  cards as wide as they are drawn, long customer names included.
- An embed collapsed to 0 × 0 and shown again draws its scene again instead of staying blank; one opened while
  hidden (display:none or a 0 × 0 frame) shows the site, network, hall or pick its link asks for once it is shown,
  and "Back to the yard" from a hall opened that way shows the yard. An embed hidden and shown again keeps the
  view the reader had set, and a pick asked for while hidden opens as close as one made in view.
- In the desktop network view the site cards keep clear of the network map, open or closed, and move as the map
  opens or closes.
- On a phone, a keyboard that resizes the page (an Android app's web view) no longer moves the view the reader had
  set, coming up or going down, also when the search field has lost focus by then.
- Following a truck inside a building ends when it drives out of its door.
- Stepping from one building straight into another (host API, MCP), "Back to the yard" goes to the second site.


## [0.1.4] - 2026-12-10

### Added

- Keyboard: the site menu opens on the site in view, the arrows, Home and End move through it without panning
  the camera, and Esc or Tab past its end closes it and gives the focus back; the notifications now do the
  same, opening on their first row. The tab strips of the operations panel, the phone's sheet and the
  notifications are one Tab stop each, moved through with the arrow keys, and screen readers hear each list
  as its tab's panel.
- A bay, a truck at its door, a forklift or a charger picked inside a hall gets the yard's corner brackets and
  name pill, which follow it as it moves. A forklift out of sight among the racks shows through them as a
  faint box, and "Centre on this" goes to the pick, not the middle of the hall. A pick from a list, the
  scene or a link is brought into view as in the yard: clear of the panels, on a phone above the sheet,
  also one by a wall.

### Changed

- The desktop timeline: bars 18 px tall with 10.5 px text (were 15 px and 9 px), the clock in 10 px and rows
  of 27 px, so four bays still show whole. A list in the operations panel with more rows than it shows fades
  its last row out while more lies below.
- On a forklift charging, or on its way back to its charger, "Send to charger" reads "Charge to full"; one
  already full is offered no rest there, since it would end at once.
- The network card says "tap a site" on a touch screen, and names the region its sites are in.
- Site names on the network map stand at each block's back corner, clear of the truck dots, with a halo, and
  the dots have a white ring, so a dark carrier colour shows on the dark theme.

### Fixed

- Labels drawn in the scene (site cards, name pills) could lie over the panels, menus and zoom buttons
  beside them; they now stay under them.
- In Chrome and Edge the panels drew no blur over what lies behind them: the build kept only Safari's
  prefixed copy of the rule. They now blur it, as in Safari; on the low rendering tier, chosen for a slow
  device, they are solid instead.
- At 360 px a site's five tabs in the sheet fit (the network's, longer, still scroll), and below 380 px a
  card's head gives its picture's room to the driver and plate.
- A link to the timeline on a deployment that turns the timeline off showed it anyway; it shows the docks.
- A link opening inside a hall on something picked sometimes lost the pick: it could be made before stepping
  in, which clears it. It now waits until the hall is entered.
- The phone's home view of WH-02 cut the forklifts on their chargers at the right edge.

## [0.1.3] - 2026-12-10

### Added

- A "Keyboard shortcuts" button at the foot of the camera controls opens the list that `?` opens; it shows
  where there is a mouse or trackpad.

### Changed

- The phone layout is used by windows narrower than 760 px (was 600 px), by touch screens narrower than
  1024 px and by windows too short for the desktop's panels (under about 560 px below 1360 px wide, where the
  operations panel stands on the tracker, and under about 430 px wider; counted only for the panels a
  deployment draws, so the compact preset keeps its side card in a small embed), so a landscape phone, a
  tablet held upright, a window on half a laptop screen and a short embed get it too. While the sheet is open
  on a short phone, the KPI strip makes way for the map (below about 640 px of height), and below about 500 px
  the camera controls too. The desktop layout is never shrunk
  below its own size: below 1440 px the top bar shows the user's name on pointing at the picture (screen
  readers still read it), below 1300 px it moves the clock's speed, the theme, the language and who is signed
  in into a "More" menu, and below 930 px it shows the logo without its name. Below 1120 px the KPI cards
  stand in a column, and on a window too short for the network map beside them it is not offered.
- The detail card ends above the operations panel, and above the shipment tracker where that reaches under
  it, or near the foot of the window, and scrolls inside itself, instead of running under them on a short
  window. Its action row (Step inside, Depart
  now, Close bay…) stays in view at its foot, here and in the phone's sheet, with a fade over the rows while
  more of the card lies below. Inside a building on a phone, the banner above the sheet is the way out, and
  the site's card does not repeat it.
- The camera controls end above the operations panel and the tracker too: on a short window, such as a 1920 × 1080 laptop
  screen at 150 % scaling, the tools that do not fit go into a "More tools" menu at the foot of the column,
  each named in full, which ends above the window's foot and scrolls what is left.

### Fixed

- On tablets, landscape phones and laptops narrower than 1440 px the whole desktop was scaled down, with
  text of 5–8 px; text now stays at its own size (9 px and up) at every width.
- A window wider than 1440 px and up to about 640 px tall scaled the desktop up by its width alone, so far
  that the camera controls covered the operations panel; it now scales up only as far as its height leaves
  the panels room.
- Without the top bar (the compact preset, or `features=-topbar`), on a window wider than 1440 px the panels
  moved up by more than the bar's height: they sat too high, and above about 1960 px wide their tops were cut
  off at the window's edge.
- Inside a building on a desktop window narrower than about 800 px, the banner with the way back to the yard
  was hidden. It shows, ending beside the operations panel (or the camera controls without one), and reads
  "Northgate DC · Inside", so where it is cut short the site's name is the last to go.
- The dock timeline: a bar shows its truck's number instead of an id cut mid-letter (the whole id where it
  is not a prefix and a number, or where two trucks on a bay share one; the full id is in its tooltip and
  read out by screen readers), and a bar too short for a few letters shows none; a key below the chart, in
  grey, says what solid, hatched and faded bars mean; the clock stays in view while the rows scroll (a site with many bays,
  the network), and its "now" label no longer covers the half hour beside it; a truck that has left opens
  its own card while it is still about, its bay's once it is gone.
- A search result chosen with the keyboard (arrows and Enter, or Tab and Enter) moves the focus to the card
  that opens, instead of dropping it on the page, also when that card was already open; one chosen with the
  mouse leaves focus as before.
- The MCP server reports the version it was built from, also when started with `node` directly instead of
  through npm.

## [0.1.2] - 2026-12-10

### Added

- A layout for phones (windows narrower than 600 px), which are no longer shown a shrunken desktop. The top
  bar keeps the logo, the site picker, search, notifications and a "More" menu holding the clock with pause
  and speed, the theme, the language, the tour and who is signed in. The KPIs are one row of three cards,
  the camera controls are zoom and reset, and the detail card, the operations lists and the shipment
  tracker share a bottom sheet: collapsed it shows its tabs, a tap or a swipe opens it, and a selection
  opens it on its details while the camera keeps the selection in view above it. Each site opens framed on
  its building and the trucks at its bays, and the network view fills the screen with the sites' names clear
  of each other, their figures in the sheet. Opening the sheet moves the view up so that what was in view
  stays above it, and collapsing it moves the view back. Stepping into or out of a building collapses the
  sheet, and a bay or forklift picked inside is brought into view above it; a pull down from the top of the
  sheet's content collapses it, and tabs cut off at the edge fade out. With a keyboard, Esc closes the
  search and the More menu back to their buttons, tabbing out of the More menu closes it, and tabbing into
  the collapsed sheet opens it.

### Changed

- A truck reversing into its bay is on site, not inbound, for programs too: `StateSummary.sites[].trucksInbound`
  no longer counts it (it was also in `trucksOnSite`), and in `get_yard_overview` it moves from `trucksInbound`
  to `trucksDocked`, which now means at a bay or reversing into one.

### Fixed

- A truck reversing into its bay is counted on site, not also on its way: the KPI card's second line now
  reads "N on the way" (on the road or at the gate), and "inbound" counts the same trucks everywhere: the
  site picker, the overview's site list, the site labels in the scene and the site and network cards, whose
  "arriving" also counted trucks reversing in. "Docked" counts a truck reversing into its bay, as "on site"
  does, so each truck on its way or at a bay is in one of the two.
- The network overview's top bar counted only the trucks working at a bay; its "docked" now agrees with
  "Trucks on site".
- The network overview no longer shows the last opened site in the operations panel and the shipment
  tracker: the panel lists the bays, forklifts and trucks of every site, the timeline names each site above
  its bays, and the tracker follows the network's most active shipment.
- A truck reversing into its bay reads "Docking" on the bay as on the truck (the bay said "Arriving"), and
  the lists' last column keeps to times and progress instead of repeating "docking" or "leaving".
- The shipment card no longer cuts off the minutes left: they sit beside the truck's state, and the line
  below says where the truck is or when it arrives.
- A site code no longer breaks over two lines in the site picker and the overview's site list: the badge
  grows with a longer code, and the picker is wide enough for every built-in site's name.
- A page in the dark theme no longer shows light while it loads: the theme is set before the first paint
  (from the link, the reader's choice or the system), a thin bar shows that it is loading, and a phone
  browser's own bar takes the page's colour in either theme.
- The search field's hint fits the bar ("Search sites, trucks…") instead of breaking off mid-word, and a
  screen reader names the field with everything it finds rather than reading "/".
- Menus and the search list in the top bar are opaque: the text of the cards behind no longer shows through.
- A button drawn as a card, such as the network map's, shows the keyboard focus ring like every control.
- An extension module that could not be loaded is said on screen until dismissed and listed in
  `getState().startup.skipped`, not only on the console.
- `ALLOWED_HOSTS` entries that could never match a name (`*.*.example.com`, `..example.com`, `*example.com`,
  `*.10.0.0.1`) or would match another than written (`@x`) are reported and left out.
- The MCP server says which host name to add to `ALLOWED_HOSTS` when the backend refuses its snapshot with 403.
- Tests no longer print Node's localStorage warning once per file.
- The label over a selected bay, truck or site is written in full white on the brand colour, which reads at
  4.5:1 or better in both themes (it was 4.4:1 and 4.0:1).
- Amber is kept for what asks someone to act (a hold, low stock, a site that needs attention). A truck
  checking in at the gate, a forklift on charge and a charging charger are work going ahead, and are blue,
  as is a charger's lamp, which breathes like a dock lamp. Inside a site, a bay's lamp takes the colour of
  the lamp over the same door outside (it was amber for a truck at the gate or reversing in).
- In the network overview a site's card no longer covers another's on a smaller window: the farther card
  is lifted clear, with a line down to its site that passes behind the cards below.
- An action the backend did not confirm (no connection, no answer within 10 s, or an error status) no longer
  says "nothing was changed", which a slow backend could make untrue: it says "The backend did not confirm
  this — if nothing changes, try again". Sending it again does no harm: a command for the state that already
  holds changes nothing, and a truck already sent off is not sent off twice.

## [0.1.1] - 2026-12-09

### Security

- The reference server listens on `127.0.0.1` unless `--host` or `WARETRACK_HOST` says otherwise (not
  `HOST`, which some shells set to the machine's name); the Docker image passes `--host 0.0.0.0` itself.
- It answers only to this machine's names, IP addresses and the names in `ALLOWED_HOSTS`, wherever it
  listens and behind a proxy (every `X-Forwarded-Host` name is checked), so a site that points its own name
  at the server's address (DNS rebinding) is refused, also in the Docker image published on 127.0.0.1.
  The refused page names the host it was asked for, and an API request gets the protocol's `forbidden`
  answer. A refused name is logged once an hour, in printable ASCII and cut to 100 characters (said so);
  after 50 names one line says the rest are not logged until the hour is up.
- It refuses commands and debug drops sent by a page on another site (403), and commands that are not
  `application/json` (415). Same-origin pages and programs that send no `Origin` keep working; other
  origins are trusted only when `CORS_ORIGIN` names them, and `*` never trusts one for writes. Behind a
  proxy that rewrites `Host`, `X-Forwarded-Host` is what the page's origin is compared with.
  `CORS_ORIGIN` entries are read as browsers send origins, and ones that are not are reported.
- A backend's unknown refusal answers 400, and an error inside the server answers 500 without details.
- A request body is cut off at 16 KiB counted in bytes (413), and the server stops reading it.
- A static file that cannot be read answers 404 or 500 instead of taking the server down.
- The SDK's cross-origin header is decided on the resolved file path, not the raw URL.
- Ids from a backend or the config file are looked up as own keys only, so a site named `__proto__`
  cannot write onto `Object.prototype`; carriers, products and alert thresholds named like an object's
  own machinery (`__proto__`, `constructor`, `toString`…) are refused.

### Fixed

- The live view reconnects by itself, with backoff, after the stream fails; a snapshot that fails, or
  arrives in a shape it cannot use, is asked for again; a late snapshot never overwrites a newer one;
  requests time out; messages held while a snapshot loads are bounded. 413 and 415 are answers, not a lost
  link, in the view and in the MCP server.
- The SDK handshake no longer blocks the host page when the frame cannot be reached, gives up when its
  timeout is up, and a failed request is cleaned up.
- The quality tier's pixel-ratio cap is no longer undone by a re-render of the canvas.
- Entering a building with no known stock, and opening a card without WebGL2, no longer crash the page;
  "Try again" after a failure inside a building goes back to the yard. A start-up that fails still shows
  the view, on the source the settings name, and says so on screen until dismissed. A config file that is
  there but cannot be used (an error status, not a JSON object, no answer in 10 s) is said the same way and
  in `getState().startup`; a field of the wrong type is ignored on its own. A config file or extension
  module that never answers no longer leaves a blank page; extension modules load together, so several
  that never answer cost one wait, and a file whose body stops arriving is reported as late, not as bad JSON.
- The KPI cards show a change only when the view has seen one, over the last hour of the clock, with its
  sign, hidden at zero and with "Change since" in its tooltip. Only on-time delivery is coloured good or
  bad; stock and trucks on site rise and fall in a normal day, so theirs is neutral. The made-up deltas are
  gone, and the network overview no longer takes the first site's.
- A site's status comes from its operational alerts and the link (Operational, Needs attention, Action
  needed, Status unknown) instead of always "Operational". Low stock stays on its inventory row and in the
  bell, so a site with a product to reorder still reads Operational.
- A booked bay shows the same state in the ops panel as on its card and label, and the truck on its way is
  listed once; truck ids are no longer cut off. A closed bay reads "Closed" everywhere, even with a truck
  still booked, which the line beside it names. Booked and arriving are blue, the plan going ahead, not
  the amber of something to act on. The lamp beside each dock door sits in a dark housing, so its colour
  reads on any wall or trim, in both themes; an idle lamp is dark, and a booked one breathes between half
  and full colour, so it never passes for an idle one. A charger's LED no longer shows a green edge of the
  model behind it, which made a free charger look switched on.
- The built-in simulation is labelled "Demo", in the brand's colour rather than the green of a live link,
  and the alerts header says "demo"; "Live" is kept for a backend.
- The account chip and the "Automation status" button, which did nothing, are no longer buttons.
- Operator buttons no longer stay busy in development or when a command fails.
- Search says "No results for …" when nothing matches.
- The shortcuts card keeps focus inside, lets no key through to the view behind it, and gives focus back
  when it closes.
- Text meets WCAG AA contrast in both themes: muted text, status chips, brand-coloured text in the dark
  theme, white text on the brand colour, and the dock timeline's bars.
- With reduced motion, lights in the scene stay lit instead of flashing and pins do not bob.
- The scene follows the latest visibility change, so it no longer stays paused while on screen.
- A command with a missing or wrong-typed id answers 400 `invalid`, not 404 `not_found`.
- The MCP server marks `depart_truck_now` as destructive, and a one-site `get_yard_overview` lists only
  that site's forklifts. `ForkliftState` gains an optional `siteId` for this.

### Fixed after review

- English can be reworded through `messages.en`; `messages` no longer creates a language as a side effect.
- A browser with no WebGL is reported as `view.graphics: 'failed'`, not only shown on screen.
- Extension modules can be named in the config file (`extensions`), so a deployment does not have to edit
  `index.html`.
- A read-only view refuses an added tool whose effect is `operation`, as it refuses the built-in ones.
- The governor measures the display's refresh rate at start-up and scales its thresholds on displays slower
  than 60 Hz.
- A carrier or product that is rejected is named in a console warning; a failing alert rule is reported once.

WareTrack packaged as a module: configurable and extensible per deployment, embeddable through an SDK, and
usable by an assistant through tools and an MCP server. The view also adapts its rendering cost to the
device and says what is wrong when it cannot draw.

### Added

#### Configuration

- Settings resolved from four layers, each overriding the one before: defaults, build-time variables, the
  deployment's `waretrack.config.json` (or `window.WARETRACK_CONFIG`), and the URL (`src/app/config.ts`).
- A deployment config with `brand.name`, `user`, `language`, `theme`, `source`, `apiBase`, `ui`, `features`,
  `sites` (display names) and `embedOrigins`, with an example and a JSON Schema in `public/`.
- Feature switches for every panel and capability: `topbar`, `search`, `notifications`, `account`, `kpi`,
  `detail`, `controls`, `minimap`, `tracker`, `operations`, `timeline`, `interior`, `tour`, `capture`,
  `actions`. `ui=compact` and `ui=none` are presets over them.
- `?features=-name,-name` to switch features off from the URL. A URL cannot switch a feature on and cannot
  name a trusted origin.
- Read-only mode: with `actions` off, the action buttons are hidden and every command answers
  `{ ok: false, reason: 'forbidden' }` without being sent.
- Trusted embed origins can be listed in the deployment config as well as in `VITE_EMBED_ORIGINS`.

#### Embedding SDK

- `sdk/index.ts`, built by `npm run build:sdk` to `dist/sdk/waretrack-embed.js`: `embed(container, options)`,
  `WareTrackClient` (a handshake that does not depend on the `ready` event, promise methods for the whole
  host API, `on`, `destroy`), `viewUrl`, and a `<ware-track>` custom element with `waretrack:*` DOM events.
- Type declarations for the SDK: `npm run build:sdk` also writes `dist/sdk/waretrack-embed.d.ts` and
  `dist/sdk/types/` (`tsconfig.sdk.json`), and `package.json` has an `exports` entry for `./sdk`.
- The SDK exports `toAnthropicTools` and `toOpenAITools`, and a compile-time check (`COVERS_HOST_API`) that
  the client offers every method of the host API.
- The host API's types in a file of their own, `src/embed/api.ts`.

#### Tools for assistants

- Tool definitions with an `effect` of `read`, `view` or `operation`: eight view tools (`get_state`, `find`,
  `select`, `clear_selection`, `go_to_site`, `show_network`, `enter_building`, `exit_building`) in
  `src/embed/tools.ts` and four operation tools (`set_dock_closed`, `set_truck_held`, `depart_truck_now`,
  `set_forklift_resting`) in `src/protocol/tools.ts`.
- `tools()` and `callTool(name, input)` on the host API, also callable over `postMessage`. `callTool` checks
  input against the schema and answers a bad call instead of throwing.
- `toAnthropicTools` and `toOpenAITools` to convert the definitions, and `summariseSnapshot` to reduce a
  snapshot to what a model needs.
- A shared search (`src/sim/search.ts`) behind both the search box and the `find` tool; it now also finds
  dock bays.

#### MCP server

- `server/mcpCore.ts` and `server/mcp.ts`: a Model Context Protocol server on stdio over the backend
  contract, with `get_yard_overview`, `list_trucks`, `find_free_docks` and the four operation tools.
  `npm run build:mcp` writes `dist-mcp/mcp.js`; `npm run mcp` builds and runs it. `--api` / `WARETRACK_API`
  selects the backend and `--read-only` / `WARETRACK_READ_ONLY=1` leaves the operation tools out.

#### Extension points

- Through the config file: `catalog` (carriers and products of the deployment's own; a truck of an added
  carrier is painted in its colour with its name, and added carriers also drive in the demo), `languages`
  (further languages, listed by the language switch, with untranslated strings falling back to English),
  `messages` (rewording of an existing language) and `alerts` (thresholds of the built-in alert rules).
- Through a script: functions on `window.WARETRACK_EXTENSIONS` receive an API with `addAlertRule`,
  `addTool`, `addCarrier`, `addProduct`, `addLanguage` and `alertRules`. An extension or a rule that throws
  is logged and skipped.
- Sites can be switched off: `"sites": { "WH-04": { "enabled": false } }` removes a site from the
  deployment. Its block becomes ordinary city, the world is built for the sites that remain, and nothing
  lists, counts, draws or accepts it. Entity ids stay what they are with every site on.
- Carrier and product ids are open string types. `docs/EXTENDING.md` describes all of the above and what
  cannot be extended without changing the source.

#### Performance

- Three rendering tiers (`high`, `medium`, `low`) that cap the pixel ratio and size the shadow map, chosen
  with `quality` in the config file or `?quality=`. With `auto`, the default, a governor steps down after
  three slow seconds and back up cautiously, waiting longer after a step up that did not hold.
- Static building parts are merged by material when a site is built. Draw calls, including the shadow
  pass: yard view 236 to 162, network overview 1149 to 598.
- The scene stops rendering while it is off screen and, in live mode, takes the backend's state again when
  it comes back after more than five seconds (`WorldSource.resync`).
- `?stats` also shows the tier in force and the time to the first frame. `__wt.bench(frames)` in development
  builds times frames back to back.
- `docs/PERFORMANCE.md`, with the measurements that exist and how to take your own.

#### Reliability and accessibility

- A browser without WebGL gets an explanation instead of a blank view; a scene that throws is replaced by a
  notice with "Try again"; a lost graphics context is covered with "Restoring the 3D view…" and restored.
  `getState().view.graphics` reports `ok`, `lost` or `failed`.
- With `prefers-reduced-motion`, the camera cuts instead of gliding, panels and pulses do not animate, and
  the tour does not drift.
- Keyboard focus is always visible, and `?` opens a card listing the keyboard shortcuts the deployment
  offers.

#### Reference server

- CORS headers for `/sdk/`, so the SDK can be imported by pages on other origins.
- `X-Content-Type-Options: nosniff` on every static file and `Referrer-Policy: no-referrer` on pages.
- `--frame-ancestors` (or `FRAME_ANCESTORS`) sends `Content-Security-Policy: frame-ancestors ...` on pages.
  A list with an invalid entry becomes `frame-ancestors 'none'`.
- Static-file resolution and these headers in `server/static.ts`, with tests.

#### Contract

- `forbidden` as a `RejectReason`, carried by HTTP `403`, for a backend that enforces its own access rules.
  The HTTP feed and the MCP server's HTTP client treat `403` as an answer, not as a broken link.

#### Engineering

- Tests for configuration, tools, the SDK, the MCP server, what a backend reports that the build does not
  know, the rendering governor, extensions, a deployment with some of the sites, and `docs/openapi.yaml`
  against the code. `yaml` added as a development dependency for the last. 137 tests in 18 files.
- The CI workflow also builds the MCP server.
- `engines.node` set to `>=22.12`.
- Screenshots in `docs/images/`.

### Changed

- The demo host page is now `embed-demo.html` at the repository root, a second entry of the Vite build that
  uses the SDK. It is still served at `/embed-demo.html`.
- `npm run build` also builds the SDK.
- From a URL, `ui` can only ask for less interface than the deployment draws, and `?source=` is ignored when
  the deployment config sets `source`.
- A feature that is off is off for every caller: with `interior` off `enterSite()` returns `false`, with
  `tour` off `setTour(true)` does nothing, and a read-only view leaves the operation tools out of `tools()`.
- `index.html` has a meta description and a `noscript` line.
- A truck from a carrier the build does not know is drawn in the first carrier's livery, and an inventory
  line for an unknown product is left out, each reported once on the console, instead of failing.
- The tour can be started from inside a building; it walks back out to the yard first.
- The Docker runtime stage no longer installs `node_modules`: the server bundle imports only Node built-ins.
- The top bar shows the configured brand name and user.

## [0.1.0] - 2026-10-09

First public version.

### Added

#### Scene

- Five sites (depot, distribution centre, cold store, cross-dock, automated high-bay) on one continuous city
  grid, built entirely from procedural geometry with no model files.
- Trucks that arrive by road, check in at the gate, reverse onto a bay, are worked pallet by pallet and
  leave; forklifts that shuttle between door and trailer and return to their chargers.
- Staged pallets, sea containers, chargers, status lights over dock doors and chargers, and ambient traffic.
- A camera with fixed elevation, pan, zoom and turn, and two lenses with the same framing: narrow perspective
  and true isometric. Mouse, keyboard and touch (pan, pinch, twist) input.
- Step inside a building (double-click it, the site card button, the door button or `I`): a hall at true
  scale with racking filled from the site's stock, a door per dock, trucks backed up to the doors and
  forklifts working between door and racking.
- Light and dark themes for both the interface and the scene lighting.

#### Operations

- A demo simulation that makes every decision locally and can be paused or run at 1×, 2× or 4×.
- Operator actions from the detail cards: close or reopen a bay, hold or release a truck at the gate, send a
  part-worked truck away, stand a forklift down or put it back on call. Each reports whether it was accepted
  and, if not, why.
- Alerts derived from the state of the world: lost connection, held truck, stalled truck, closed bay,
  forklift battery, low stock, site nearly full. Thresholds are in `ALERT_RULES`.
- Dock visit history per bay, with an estimate of when each booked truck will occupy its bay.
- An activity feed worded on the client from event codes and parameters.

#### Interface

- Top bar with global search, site selector, clock and connection status, language and theme switches, and a
  bell with Alerts and Activity tabs.
- KPI cards, a detail card per entity type, a shipment tracker, and an operations panel with Docks,
  Forklifts, Trucks and Timeline tabs.
- Network overview with a live status card per site, and a minimap that can be clicked or dragged to fly.
- Deep links: the URL carries site, network view, selection, tab, lens and interior, and is kept up to date
  as the view changes.
- Tour mode, PNG screenshot of the scene, full screen, and an optional frame-rate readout (`?stats`).
- English and Simplified Chinese, with English strings as keys.
- Keyboard shortcuts for sites, overview, pan, zoom, turn, home, follow, minimap, lens, interior, tour, pause
  and search.

#### Integration

- A backend contract (`src/protocol/contract.ts`): a snapshot, a sequenced stream of whole-entity messages
  and four operator commands with accepted or rejected results.
- A live world source that follows a backend through a `Feed`, takes a fresh snapshot whenever the link comes
  up, ignores messages a snapshot already covers and replays those that arrived while it loaded.
- An HTTP feed (JSON snapshot, server-sent events, POST commands) selected with `?source=live` or
  `VITE_WORLD_SOURCE=live`, pointed at a backend with `VITE_API_BASE`.
- A reference backend that runs the simulation server-side and speaks the contract: mounted on the Vite dev
  server at `/api/v1`, and available as a standalone Node server (`npm run api`, `npm run serve`) with
  `--port`, `--static` and `CORS_ORIGIN`.
- An embed bridge: `window.WareTrack` in the page and the same calls over `postMessage` from a framing page
  whose origin is listed in `VITE_EMBED_ORIGINS`; `ready`, `selection`, `site` and `alerts` events; a compact
  `getState()` summary.
- `?ui=full`, `?ui=compact` and `?ui=none` to choose how much interface is drawn around the scene.
- A stand-in host application served at `/embed-demo.html` that frames the view and drives it over
  `postMessage`.
- Static-file serving in the standalone server that never leaves the served folder (`server/static.ts`).
- An OpenAPI 3.1 description of the reference API (`docs/openapi.yaml`).

#### Engineering

- Vitest suites for operator commands, the demo simulation, the live source and reference backend, alerts
  and bay history, the interior floor plan, the view-in-URL codec, the host API, static-file resolution in
  the reference server, and translation coverage.
- Production build split into app, vendor and three.js chunks.
- Type-checking with `tsc -b` across the app, the server and the config files; linting with oxlint;
  `npm run check` runs type-check, lint, tests and build.
- GitHub Actions workflow that type-checks, lints, tests and builds the app and the reference API.
- Dockerfile that builds the app and the reference backend and serves both from port 8787.
- Architecture, integration, contributing and security documentation; MIT license.
