# Performance

This document says what a frame of the scene costs, what the view does to keep that cost in bounds, what has
been measured and what has not, and how to measure on your own machine. The code is in
`src/scene/quality.ts`, `src/scene/Scene.tsx`, `src/domains/warehouse/scene/buildings.ts` and `src/scene/capture.ts`.

## What dominates a frame

On the one machine measured (see [What was measured](#what-was-measured)), a frame of the yard is dominated
by the GPU, not by JavaScript:

- The shadow pass was more than half of the frame: about 7.7 ms of 13.6 ms.
- The rest scales with the number of pixels drawn.
- The JavaScript side of a frame was about 1.3 ms, and the simulation step about 0.02 ms of that.

So the two dials that matter are the size of the shadow map and the resolution. Draw calls are the third:
each mesh that casts a shadow is drawn twice, once for the picture and once for the shadow map.

## Rendering tiers

There are three tiers (`TIERS` in `src/scene/quality.ts`). Each sets an upper limit on the device pixel ratio
and the side of the shadow map.

| Tier | Pixel ratio, at most | Shadow map | What it looks like |
| --- | --- | --- | --- |
| `high` | 1.75 | 4096 × 4096 | The look the scene was designed for |
| `medium` | 1.25 | 2048 × 2048 | Softer shadow edges, slightly less sharp on dense displays |
| `low` | 1 | none | No shadows; one rendered pixel per CSS pixel |

The pixel ratio used is the device's own, capped by the tier and never below 1. On a display with a pixel
ratio of 1 the three tiers therefore differ only in their shadows.

The tier is chosen by the `quality` setting:

| Setting | Where | Effect |
| --- | --- | --- |
| `"quality": "auto"` | `lindworm.config.json` | The default. The governor chooses, starting from `high` |
| `"quality": "high"`, `"medium"` or `"low"` | `lindworm.config.json` | Pins the tier for the deployment. The governor does not run |
| `?quality=auto`, `high`, `medium` or `low` | URL | The same, for one page load. It takes precedence over the config file |

Pin a tier when you know the hardware, for example `low` for a wall of many embedded views or for thin
clients, or `high` for a showcase machine. Otherwise leave it on `auto`.

## The governor

In `auto` mode a `Governor` watches frame times and moves between tiers. It is a small class that only looks
at the numbers it is given, so it is tested without a GPU (`src/scene/quality.test.ts`). The thresholds are
in `GOVERNOR`:

| Constant | Value | Meaning |
| --- | --- | --- |
| `slowFps` | 42 | A second with a lower frame rate counts as slow |
| `fastFps` | 57 | A second with a higher frame rate counts as comfortable |
| `slowSeconds` | 3 | Slow seconds in a row before stepping down |
| `patience` | 10 | Comfortable seconds in a row before trying a step up, to begin with |
| `settle` | 4 | Seconds after any change, and at start-up, during which nothing is judged |
| `regret` | 20 | A step up that is undone within this many seconds was a mistake |
| `maxPatience` | 600 | The longest it will wait before trying a step up |

How it behaves:

- It starts at `high` and judges once per second of rendered time, from the average frame rate of that
  second.
- **Down is quick.** Three slow seconds in a row step down one tier. If that is still slow it steps down
  again after the settling time and another three seconds.
- **Up is cautious.** A step up needs `patience` comfortable seconds in a row. If a step up has to be undone
  within 20 seconds, `patience` is tripled, up to ten minutes, so the view settles on a tier instead of
  flapping between two.
- **Changes are not judged.** For four seconds after a change, and for the first four seconds after the
  scene starts, frames are ignored: the shadow map is reallocated and frames hitch.
- **Pauses are not judged.** A frame longer than a quarter of a second (a hidden tab, a breakpoint, a long
  task) says nothing about rendering speed and resets the current second.

The browser never renders faster than the display refreshes, so the thresholds are set against the display.
At start-up, before anything heavy is drawn, `measureRefreshRate` times a dozen of the browser's own frame
callbacks and takes the median. On a display of 60 Hz or more the thresholds are the ones above. On a slower
one they scale down with it: slow is below 70 % of the refresh rate and comfortable is above 95 % of it, so
on a 30 Hz panel 30 frames a second is comfortable and 20 is slow. Where the rate cannot be measured (a
hidden tab, for instance) 60 Hz is assumed. On a 60 Hz display a step up still needs the view to be holding
the refresh rate.

The tier in force is shown in the `?stats` readout.

## Fewer draw calls

A site building is assembled from a hundred or so boxes, panels and trims. `mergeStatic` in
`src/domains/warehouse/scene/buildings.ts` bakes them together when the building is built: every mesh that shares a material,
shadow flags, render order and set of vertex attributes becomes one geometry. The roller doors, which move,
are left as they are.

Draw calls per frame before and after, as reported by the renderer, both including the shadow pass:

| View | Before | After |
| --- | --- | --- |
| Yard, one site | 236 | 162 |
| Network overview | 1149 | 598 |

A model's scene has no code of its own to merge, so it is instanced throughout: a type takes one draw call for each
piece of its body, however many of it there are (`src/domains/model/scene/crowd.ts`), and only instances that changed
are written. Draw calls per frame in the opening view at 1440 × 900 on the `high` tier, shadow pass included: 158 for
the warehouse, 90 for the factory, 68 for the microgrid.

The rest of the warehouse's scene already avoided per-object draw calls: each vehicle is one merged vertex-coloured mesh,
and things that repeat (markings, trees, fences, parked trailers, status lights, rack loads) are instanced.
See [ARCHITECTURE.md](ARCHITECTURE.md#rendering).

## Nothing is drawn while the view is off screen

The canvas is watched with an `IntersectionObserver`. When no part of it is on screen (scrolled away, or in a
hidden tab of its host page) the render loop is stopped (`frameloop='never'`) and starts again when it comes
back. The simulation is stepped from the render loop, so the demo stands still meanwhile.

In live mode, messages from the backend are still applied while the picture stands still. When the view
comes back after more than five seconds it asks the live source for the backend's whole state again
(`WorldSource.resync`), so vehicles are placed where they now are instead of driving there from where they
were left.

## What was measured

These are the figures that exist. They are from one machine and one run each.

**Setup.** Intel UHD integrated graphics (ANGLE on Direct3D 11), a 1980 × 1142 drawing buffer, the window
visible, and before the building meshes were merged.

| What | Time per frame |
| --- | --- |
| Yard view | 13.6 ms |
| Yard view, shadow pass alone | about 7.7 ms |
| Yard view with shadows off | 5.9 ms |
| Network overview | 22.3 ms |

**JavaScript side.** With the GPU not presenting, a frame cost about 1.3 ms. The simulation step costs about
0.02 ms.

**A machine without a GPU.** Chromium's software renderer on a 4-core Linux container, 1440 × 900, `low` tier, two
8-second runs each, so only figures side by side mean anything:

| What | Before the split into core, shell and domains | After |
| --- | --- | --- |
| Draw calls, warehouse, one site | 91 to 92 | 92 |
| Script time per frame, recording for the replay included | 4.1 to 4.3 ms | 4.0 to 4.5 ms |

At about 6 frames a second, almost every one of those frames also updates the panels, which an ordinary machine does on
one frame in twelve.

**What-if.** On the same machine a projection of the microgrid six hours ahead takes about 1.4 s and one of the warehouse
an hour ahead about 1.1 s, starting the worker included. Both run in a worker, so the page goes on drawing.

**Many outlines.** On the same machine, a town of 4,900 blocks, each of its own outline and coloured by a figure that changes,
is one draw call in every browser and takes less than 1 ms of script a frame.

**A real town.** The middle of Bologna (17,464 blocks), when it was one file of 1.7 MB, 0.6 MB compressed: script time on a 4-core Linux container in Node 22, the
last of three runs in a row and the first:

| What | Warm | First time |
| --- | --- | --- |
| Reading the town file | 37 ms | 72 ms |
| Sorting its buildings for the sun's rays | 38 ms | 49 ms |
| Hours of sun on 128 × 128 cells of 3 m, every five minutes of the shortest day | 0.97 s | 1.00 s |
| What a building tried out takes from them, while it is dragged | 4 to 8 ms | 15 ms |

The hours are worked out in slices between frames, and there is a coarse picture after the first of them. The opening view takes about 125
draw calls and 0.9 million triangles.

**A town in squares.** Cut into 52 squares of 500 m the same town shows after a file of 0.22 MB compressed instead of 0.6 MB, and the opening view then fetches the 30
squares it shows. Nine copies of it side by side, 157,176 buildings in 448 squares, begin with a file of the same 0.22 MB. In Chrome on a laptop
(Windows, 1440 × 900) that town took 18 ms a frame in the middle of 90 frames, looked at as a whole, from the opening view and near by after panning across it, which is the pace of
that window with an empty scene too, and the page's memory stayed between 100 and 150 MB. Those are single runs.

**A whole municipality.** Bologna as it is shown now, 62,532 buildings in 628 squares: 7 MB in all, of which the opening view fetches the first file (0.48 MB compressed, 0.06 of it the land) and 30
squares. On the same laptop, while it flew to three places one after another and their squares came: 17 to 18 ms a frame in the middle and 25 to 29 ms at the 95th of 100, on the land with its hills as on
level ground before. Streets and parks are cut where the land bends, which is more work than laying them level; so a square is made a few ms in each frame.

**The download.** 439 kB compressed before anything shows: three.js 160, the other libraries 172, the app 93, styles 14. A business
adds its own part, the warehouse 58, a model 43 and its file 8 to 16. `npm run check:size` holds these to a limit. Of three.js the scenes
register what they use (`src/scene/catalogue.ts`), and of the motion library the panels take what they use (`src/components/ui/motion.ts`):
left to themselves both libraries arrive whole, 50 kB more.

What these figures do not tell you:

- They are single-machine, single-run figures. They are not a benchmark across devices.
- Time per frame including the GPU has not been re-measured since the meshes were merged and the tiers were
  added, because the test window was hidden at the time. The draw-call counts above were measured after the
  merge; the frame times were not.
- Nothing has been measured on a phone, a tablet or a discrete GPU.

### The core and the gateway

Measured in Node 22.24 on a 4-core Linux container with invented models: machines with four figures and four formulas each,
a rule and three KPIs, in ten places. "Before" is commit 3ff119d. The higher of two runs is given.

| What | Before | After |
| --- | --- | --- |
| One simulation step, 1,000 things | 1.9 ms | 0.5 ms |
| One simulation step, 4,900 things | 10.0 ms | 2.4 ms |
| One step of a gateway, 4,900 things | 16.8 ms | 5.8 ms |
| Finding what changed for the views, 4,900 things | 7.4 ms | 4.8 ms |
| One step where each of 4,900 things needs a sum over all of them | 1,879 ms | 12 ms |
| Memory for one recorded moment, 1,000 things with 4 figures | 368 KB | 41 KB |
| The same, for the day a gateway keeps by default | 1.09 GB | 0.12 GB |

What makes the difference:

- Each formula becomes a small function of its own when the model is read, and a type's formulas run as one program over its
  things (`src/twin/expression.ts`, `src/twin/simulate.ts`).
- A sum over a group is worked out once for as long as nothing in it changes (`sums` in `src/twin/state.ts`).
- A recording keeps numbers as packed arrays with a table of where each belongs, and has a limit in bytes: past it the
  oldest moments go (`src/twin/recorder.ts`).
- A message to many views is encoded, and compressed, once for all of them. A reader that is more than 8 MB behind is let
  go and connects again, so it costs the others nothing (`server/api.ts`, `server/node.ts`).

### What was looked at and left

- **WebGPU.** three.js has it, but React Three Fiber supports it only in its
  [10.0 beta](https://newreleases.io/project/npm/@react-three/fiber/release/10.0.0-beta.1) and drei in an alpha. The scene
  has no shader code of its own, so little stands in the way once they are released.
- **WebTransport** is [in every major browser](https://webrtc.ventures/2026/04/webtransport-is-now-baseline-what-it-means-for-real-time-media/).
  It gains where loss on the way holds up unrelated streams or where much is sent both ways. A view gets one ordered stream and
  sends a command now and then; server-sent events do that over plain HTTP, through any proxy, and reconnect by themselves.
- **WebAssembly for the core.** A step of the largest model takes 2.4 ms a few times a second. It would add a toolchain and a copy of
  the state on the other side for time nobody waits for.

## Measuring on your own machine

### The `?stats` readout

Add `?stats` to the URL (it is not shown under `ui=none`). The readout at the bottom of the view shows:

| Field | Meaning |
| --- | --- |
| `fps` | Frames per second, smoothed. Green from 55, amber from 30, red below |
| `ms` | Milliseconds per frame, smoothed |
| `draws` | Draw calls in the last frame, including the shadow pass |
| `tris` | Triangles in the last frame, in thousands |
| tier | `high`, `medium` or `low`: the tier in force |
| `first frame` | Seconds from navigation to the first rendered frame |

The frame rate here is capped by the display's refresh rate, so it tells you whether the view keeps up, not
how much headroom there is. Compare tiers with `?stats&quality=high`, `?stats&quality=medium` and
`?stats&quality=low`. Move to the network overview (`0`) for the heaviest view.

### `__wt.bench()`

In a development build (`npm run dev`), the browser console has `__wt.bench(frames)`. It renders that many
frames back to back, 120 by default, and waits for the GPU after each one (`gl.finish()`), so the result is
the cost of a frame and not the browser's pacing.

```js
__wt.bench(300)
// returns { msPerFrame, fps, calls, triangles, geometries, textures, dpr }
```

`msPerFrame` is the average over the run and `fps` is `1000 / msPerFrame`, so it can exceed the refresh
rate. `calls` and `triangles` are those of the last frame, `geometries` and `textures` are what the renderer
holds in memory, and `dpr` is the pixel ratio in use.

To get a figure that means something:

- Keep the window visible and in front. In a hidden or covered window the GPU may not present, and the
  result is close to the JavaScript cost alone.
- Pin the tier first with `?quality=`, so the governor does not change it during the run.
- A benchmark frame does the same per-frame work as an ordinary one, including the simulation step.
- Run it a few times and in both views. `__wt.gl.info` and `__wt.scene` are there for a closer look.

`__wt` exists only in development builds.

## What to do if it is slow

- Check the tier in `?stats`. If the governor has already stepped down to `low` and the view is still slow,
  the cost is in pixels: a smaller frame or window helps more than anything else.
- Pin `"quality": "low"` in the deployment config if the audience's hardware is known to be weak. That skips
  the seconds the governor would take to get there.
- When embedding several views on one page, remember that each is its own WebGL context. Views that are
  scrolled out of sight stop rendering by themselves.
