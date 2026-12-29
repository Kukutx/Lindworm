# Future work

Known defects, open questions and ideas that are not done yet, by area. The ones that affect most users come first
in each area. Items marked "to check" could not be
settled from the code and need a look on screen before work starts. What Lindworm does not do by design is listed
under "Status" in the [README](../README.md).

Remove an item in the commit that fixes it; the [CHANGELOG](../CHANGELOG.md) records the fix. Each item says what a
reader sees, then where the code is and when it was found.

## The platform

- OPC UA and Modbus need a plugin (`--plugin`) or a bridge that posts to `/telemetry`; MQTT messages in Sparkplug B's
  binary form are not read. None of these has been needed yet. (`server/sources.ts`)
- Nothing calibrates a model: the numbers in its formulas are as whoever wrote them set them. A gateway keeps a record,
  so a fit of a formula's constants to it, with the error it leaves, could be worked out and shown beside a what-if.
  (`src/twin/simulate.ts`, `server/journal.ts`)
- A model's places cannot be stepped into; only the warehouse has halls. A place with floors would need them.
  (`Domain.interior`, `src/domains/model/`)
- A floor plan drawn elsewhere (DXF, GeoJSON) cannot be loaded: outlines and positions are typed in or reported. Files
  compressed with Draco or meshopt, and pictures on their surfaces, are not used of a glTF body.
  (`src/domains/model/scene/meshes.ts`)
- A view with one of a model's places switched off cannot show the gateway's own record, which is of all of them; it says
  that the recording is of another setup. Its own replay works. (`Memory.fits` in `src/twin/memory.ts`)
- Neither the server nor the view knows who is looking: roles, and who may give which command, are left to a proxy and
  to the systems behind. (SECURITY.md)

- The renderer is WebGL. React Three Fiber's WebGPU support is in the 10.0 beta and drei's in an alpha; the scene uses no
  shader code of its own, so the change waits only for those releases. See [PERFORMANCE.md](PERFORMANCE.md#what-was-looked-at-and-left).

## Layout and phone

- On a phone, pulling the open sheet down from its content (a list or a card scrolled to the top) does not move the
  sheet with the finger: nothing moves until the finger lifts, then the sheet drops closed. Dragging its handle or
  tabs does follow the finger. (`src/components/ui/PhoneSheet.tsx`, the body's `onTouchStart`/`onTouchEnd`; found
  2026-12-10)
- On common phone widths the network view's sheet tabs (Network, Docks, Forklifts, Trucks, Timeline, each with its
  count) are wider than the screen and scroll sideways (about 377 px of tabs at 360 px, 407 px at 390 px), and
  "Timeline" shows as "Timel…". Hiding the counts below about 410 px of sheet would let all five fit.
  (`src/components/ui/PhoneSheet.tsx`, counts hidden only below 360 px of sheet; found 2026-12-10)
- Inside a hall on a narrow desktop window (760 to about 800 px wide), the "Back to the yard" banner beside the
  operations panel shows only about 54 px of the site's name; the badge still names the site. A two-line label, as
  on the phone, would show more. (`src/components/ui/InsideBanner.tsx`; found 2026-12-10)
- A window that switches between the phone and the desktop layout and back (a 2-in-1 turned, a window resized)
  forgets which sheet tab was open, and a sheet the reader had collapsed with something picked comes back open. The
  state lives in the sheet, which the desktop layout does not draw. (`src/components/ui/PhoneSheet.tsx`,
  `src/App.tsx`; found 2026-12-10)
- The site pill in the top bar behaves differently by layout: on a desktop its main part goes to the site and only
  its arrow opens the list of sites; on a phone the whole pill opens the list. Making it the site switcher
  everywhere was proposed. (`src/components/ui/TopBar.tsx`; found 2026-12-10)
- On a phone whose browser reports a page height different from the one its styles use (while zoomed, or with its
  bars moving), a pick can be framed for the KPI strip while the strip has made way for the open sheet, or the other
  way round, so it sits a little high or low. (`src/app/layout.ts` compares `innerHeight` with `STRIP_BELOW`, while
  the strip follows its media query in `src/hooks/usePhone.ts`; low; found 2026-12-10)
- The operations list's load column holds "18/18 pallets" with 0.6 px to spare. A language added by a deployment
  whose word for pallets is wider (Italian "bancali" is 2 to 3 px wider) runs into the gap before the row's arrow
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

- On a phone, the browser's Back button or gesture leaves Lindworm instead of closing the open card: the address
  is kept current, but each pick replaces the history entry instead of adding one. A judgment call: mature map apps
  close the card on Back. (`src/App.tsx`, `history.replaceState`; found 2026-12-10)
- A low-stock alert in the bell opens the site's card but does not point at the product that is low: the row is
  neither highlighted nor scrolled to, and on a short window it may be below the rows in view. Alerts about a truck,
  a bay or a forklift open that item. (`src/domains/warehouse/sim/alerts.ts`, the alert refers to the site;
  `src/components/ui/Notifications.tsx`; found 2026-12-10)
- Inside a hall, parked forklifts are small targets, about 15 px at the default zoom, by mouse or finger, and
  chargers cannot be picked there at all (only from a forklift's card). (`src/domains/warehouse/scene/interior/InteriorScene.tsx`:
  the forklift's own meshes are the target, chargers are part of the hall's merged shell; found 2026-12-10)
- On a desktop the mouse wheel zooms about the middle of the map the panels leave free, wherever the cursor is;
  map apps zoom toward the cursor, which lets a reader zoom into what they point at. (`zoomBy` in
  `src/scene/camera.ts`, the wheel in `src/scene/interaction.ts`; found 2026-12-11)
- A reader who drags the view right off a picked item, to look elsewhere with its card still open, is taken back
  to the pick when the phone is turned or the window resized: a turn keeps the reader's place only while the pick
  stays in view, as 0.1.8 framed the pick on every turn. Noting whether the pick was in view before the turn (when
  a drag ends, or against the previous window size) would keep the place in that case too. (`reframe()` in
  `src/store/useStore.ts`; found 2026-12-11)
- On a desktop, whether a pick stays in view after a resize is judged against the room beside the card, without
  the panels inside it (the open network map, a hall's banner, the KPI column on narrow windows), so a pick that
  ends up under the open map counts as in view and stays hidden. (`inRoom()` in `src/scene/camera.ts`; low; found
  2026-12-11)
- To check: on a phone, a free truck bay may not be pickable by tapping its painted box in the yard (picking it
  from the Docks list works; every bay has an invisible pick area). Tap a free bay at WH-02 in a 390 × 844 touch
  emulation and with a mouse. (`src/domains/warehouse/scene/Warehouse.tsx`; found 2026-12-10)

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
- When the 3D view loses its graphics context, the "Restoring the 3D view" cover can be drawn under the scene's
  name pills and site cards, which then show through it: the cover has no z-index while the labels in the same
  layer have up to 40. Read in the code, not seen; check by forcing a context loss.
  (`src/components/ui/SceneGuard.tsx`, `src/scene/Marker.tsx`, `src/scene/Overlays.tsx`; found 2026-12-10)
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

- No browser test drags the phone sheet: the drag is tested through its pure helpers only, so broken pointer-event
  wiring would pass. (`src/components/ui/sheet.test.ts`; `e2e/` presses the handle and tabs but never drags; found
  2026-12-10)
- The check that every count passes its number reads only calls written as plain `t(...)`; a call through another
  name (`i18n.t`, a renamed import) or with an explicit `undefined` count is not checked. None exist today.
  (`src/i18n/i18n.test.ts`; found 2026-12-11)
- `src/components/ui/toolbar.test.ts` repeats the camera tools' groups and their expected 389 px instead of reading
  them from the controls, so it would not notice a tool added to `CameraControls`. (low; found 2026-12-10)
