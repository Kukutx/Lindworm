# Future work

Known defects, open questions and ideas that are not done yet, by area. The ones that affect most users come first
in each area. Items marked "to check" could not be
settled from the code and need a look on screen before work starts. What Lindworm does not do by design is listed
under "Status" in the [README](../README.md).

Remove an item in the commit that fixes it; the [CHANGELOG](../CHANGELOG.md) records the fix. Each item says what a
reader sees, then where the code is and when it was found. In what order to take the larger ones, and why, is in
[HANDOVER.md](HANDOVER.md#what-to-do-next).

## The platform

- OPC UA and Modbus need a plugin (`--plugin`) or a bridge that posts to `/telemetry`; MQTT messages in Sparkplug B's
  binary form are not read. None of these has been needed yet. (`server/sources.ts`)
- Of devices that describe themselves over MQTT, covers, locks, thermostats and the like are read as far as their state topic goes and
  cannot be told anything yet; brightness and colour of a light neither. None has been needed yet. (`server/discovery.ts`)
- A message the broker had kept is taken for news when a gateway of the kind `mqtt` connects, however old it is: `silent` counts
  from then. The kind `homeassistant` goes by what the device or the broker says of it being there. (`server/sources.ts`)
- Nothing calibrates a model: the numbers in its formulas are as whoever wrote them set them. A gateway keeps a record,
  so a fit of a formula's constants to it, with the error it leaves, could be worked out and shown beside a what-if.
  (`src/twin/simulate.ts`, `server/journal.ts`)
- Where things have been is kept in the record and shown only by replaying it: no trail behind what is picked, as the warehouse
  has for vehicles, and no picture of how busy each spot was over a shift. (`src/domains/model/scene/`, `src/twin/recorder.ts`)
- Files compressed with Draco or meshopt, and pictures on their surfaces, are not used of a glTF body.
  (`src/domains/model/scene/meshes.ts`)
- A view with one of a model's places switched off cannot show the gateway's own record, which is of all of them; it says
  that the recording is of another setup. Its own replay works. (`Memory.fits` in `src/twin/memory.ts`)
- Neither the server nor the view knows who is looking: roles, and who may give which command, are left to a proxy and
  to the systems behind. (SECURITY.md)
- The renderer is WebGL. React Three Fiber's WebGPU support is in the 10.0 beta and drei's in an alpha; the scene uses no
  shader code of its own, so the change waits only for those releases. See [PERFORMANCE.md](PERFORMANCE.md#what-was-looked-at-and-left).
- City models in CityGML, CityJSON or 3D Tiles are not read, and the ground of a town is flat; shadows on a slope are off. (`server/town.ts`, `src/twin/shade.ts`)
- A town is loaded whole, 1.7 MB for a disc of 1.8 km (0.6 MB compressed). A whole city needs tiles that come and go with the view. (`src/domains/model/surroundings.ts`)

- A forklift's card says what it is doing now, not the steps behind and ahead. The simulation knows them; a backend reports only that it
  is working, so the contract would have to carry them. Steps that were not reported must not be shown as if they were.
  (`src/domains/warehouse/panels/details.tsx`, `protocol/contract.ts`)

## Layout and phone

- Inside a hall on a narrow desktop window (760 to about 800 px wide), the "Back to the yard" banner beside the
  operations panel shows only about 54 px of the site's name; the badge still names the site. A two-line label, as
  on the phone, would show more. (`src/components/ui/InsideBanner.tsx`; found 2026-12-10)
- The site pill in the top bar behaves differently by layout: on a desktop its main part goes to the site and only
  its arrow opens the list of sites; on a phone the whole pill opens the list. Making it the site switcher
  everywhere was proposed. (`src/components/ui/TopBar.tsx`; found 2026-12-10)
- On a phone whose browser reports a page height different from the one its styles use (while zoomed, or with its
  bars moving), a pick can be framed for the KPI strip while the strip has made way for the open sheet, or the other
  way round, so it sits a little high or low. (`src/app/layout.ts` compares `innerHeight` with `STRIP_BELOW`, while
  the strip follows its media query in `src/hooks/usePhone.ts`; low; found 2026-12-10)
- The operations list's load column holds "18/18 pallets" with 0.6 px to spare. A language added by a deployment
  whose word for pallets is wider (by 2 to 3 px) runs into the gap before the row's arrow
  instead of wrapping. Trucks never carry three-digit loads. (`src/components/ui/OpsPanel.tsx`, `Line` with
  `count`; found 2026-12-11)
- To check: on a tall phone (390 × 844) the open sheet leaves about 250 px of map under the KPI cards; hiding the
  KPI strip while the sheet is open, as already done below about 637 px of height, would give the map more room.
  Compare screenshots with and without the strip against mature map apps. (`src/app/layout.ts`; found 2026-12-10)
- To check: with something picked and the sheet collapsed, the peek shows only the card's head; it could also show
  the status line. (`src/components/ui/PhoneSheet.tsx`; found 2026-12-10)
- To check: whether the phone sheet needs a full-height position; it has two, collapsed and 56 % open.
  (`src/app/layout.ts`; found 2026-12-10)
- To check: on a desktop 1200 to 1299 px wide there can be up to about 120 px of empty bar between the search box
  and the site picker. A matter of taste. (`src/components/ui/TopBar.tsx`; found 2026-12-10)
- To check: when a window grows so that the interface scale rises (for example 2560 × 209 to 313 with
  `?features=-operations,-kpi,-topbar`), the camera tools' card can run past the window's foot for 2 or 3 frames,
  an open More tools menu with it. Sizes are measured a frame late on purpose (`src/hooks/useHeight.ts`), which
  explains one frame, not three. Needs a frame-by-frame capture. (found 2026-12-10)

## Camera and picking

- Inside a hall, parked forklifts are small targets for a mouse, about 15 px at the default zoom; a finger's tap has
  some reach. (`src/domains/warehouse/scene/interior/InteriorScene.tsx`; found 2026-12-10)
- A reader who drags the view right off a picked item, to look elsewhere with its card still open, is taken back
  to the pick when the phone is turned or the window resized: a turn keeps the reader's place only while the pick
  stays in view, as 0.1.8 framed the pick on every turn. Noting whether the pick was in view before the turn (when
  a drag ends, or against the previous window size) would keep the place in that case too. (`reframe()` in
  `src/store/useStore.ts`; found 2026-12-11)
- On a desktop, whether a pick stays in view after a resize is judged against the room beside the card, without
  the panels inside it (the open network map, a hall's banner, the KPI column on narrow windows), so a pick that
  ends up under the open map counts as in view and stays hidden. (`inRoom()` in `src/scene/camera.ts`; low; found
  2026-12-11)

## Words and numbers

- In Chinese, bay names stay English ("Bay 1", "Bay 2") in the lists, cards, timeline and messages, while
  everything around them is Chinese. The names are data from the site definitions, as door labels are; a
  translated label would need the contract or the site data to carry one. (`src/domains/warehouse/data/sites.ts`; found 2026-12-10)
- A deployment that rewords an English count and later puts the original wording back does not get the built-in
  singular back ("1 units"); listing the `|one` form again restores it. (`registerLanguage` in
  `src/i18n/index.ts`; found 2026-12-11)

## Keyboard and focus

- On a phone, after choosing a search result with the keyboard and then closing its card with the keyboard, the
  focus does not go back to the Search button: the search field is gone, so the focus goes to the item's row in the
  sheet's list if one is shown, otherwise to the page. (`src/components/ui/returnFocus.ts`,
  `src/components/ui/TopBar.tsx`; found 2026-12-10)
- To check: Shift+Tab back into a card whose head is pinned at the top may bring a control into view under the
  head; the scroll padding added in 0.1.9 covers the list's edges, not the pinned head. (`src/index.css`,
  `.thin-scroll`; found 2026-12-11)

## Scene and rendering

- With many bays at work, forklifts drive through one another where the lane along the building crosses the way of one that
  is loading, and on a cold store's platform; trucks wait for each other, forklifts do not. A way round, or a wait that
  cannot block both, would be needed. (`stepForklift` in `src/domains/warehouse/sim/simulation.ts`; found 2026-12-29)
- To check: inside a hall, the tail of a picked item's name pill disappears against the blue racking behind it.
  Screenshot inside WH-01 with a forklift picked in front of the racks, light theme, 1440 × 900. (found 2026-12-10)
- To check: in the dark theme the amber status chips look muted and low in contrast, though they pass the WCAG
  contrast check. Compare with a mature dashboard's chips. (found 2026-12-10)
- To check: on the open network map the outline of the area in view crosses the "WH-01" label; it stays readable.
  (`src/components/ui/MiniMap.tsx`, the outline is drawn after the labels; found 2026-12-10)
- To check: a forklift standing at a rack face once showed a white patch where part of the hall's see-through shell
  lay inside the rack; not reproduced since. Watch WH-01 with a forklift picked at a rack face, zoom 4,
  perspective. (found 2026-12-10)
- To check: the panels' background blur has been measured only on one PC (56 to 57 fps in Chrome and Edge), not on
  a weak GPU or a high-DPI laptop; the low rendering tier drops it. Measure with `?stats`. (found 2026-12-10)

## Tests and tooling

- Nothing measures a status label against its box in each example and language, so a longer word in a new language can overrun it
  unseen, as Italian did. A pass over every list in `e2e/` that compares the text's width with the label's would. (`src/components/ui/ListRow.tsx`)
- Nothing holds the size of the bundle or the time of a simulation step to a limit; the figures in PERFORMANCE.md were taken by hand.
- The check that every count passes its number reads only calls written as plain `t(...)`; a call through another
  name (`i18n.t`, a renamed import) or with an explicit `undefined` count is not checked. None exist today.
  (`src/i18n/i18n.test.ts`; found 2026-12-11)
- `src/components/ui/toolbar.test.ts` repeats the camera tools' groups and their expected 389 px instead of reading
  them from the controls, so it would not notice a tool added to `CameraControls`. (low; found 2026-12-10)
