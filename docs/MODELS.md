# Models: a twin described by a file

Lindworm shows a business through a *domain*. The warehouse is a domain written in code. Every other business can
be described by a **model file**: JSON that says which places there are, what kinds of things stand in them, what is
known of each, how they look, what may be done to them and what to watch for. The scene, the lists, the detail
cards, the KPI cards, the alerts, search, replay, what-if, the host API and the assistant's tools are all worked out
from that file. Showing another business is writing another file, not another program.

Six models come with the build. Five are invented: `factory` (two halls and a utilities yard), `microgrid` (a
campus's solar field, wind turbines, batteries, grid connection and consumers), `hospital` (a building of three
storeys with its patients, beds, nurses and ambulances, who come, wait, are looked after and leave), `city` (two
quarters on both banks of a river, two kilometres across: streets and their traffic, blocks, bus lines, car parks, air) and `home`
(a house of two storeys and its roof: rooms with their heating and air, lights, windows, appliances, solar panels, a battery and a
car, and one command for leaving it all). The sixth, `bologna`, is a real place with
nothing simulated: the city from open maps and the city's survey, with three car parks read live ([CITIES.md](CITIES.md)). They are in `src/domains/model/models/` and are the best place to copy from.

- [Show one](#show-one)
- [A first model](#a-first-model)
- [What a model says](#what-a-model-says)
- [Formulas](#formulas)
- [From a map or a drawing](#from-a-map-or-a-drawing)
- [A town around it](#a-town-around-it)
- [Open data](#open-data)
- [Connect it to real systems](#connect-it-to-real-systems)
- [Put it into a program of your own](#put-it-into-a-program-of-your-own)
- [What a model cannot do](#what-a-model-cannot-do)

## Show one

```
http://localhost:5173/?domain=factory
http://localhost:5173/?domain=microgrid
http://localhost:5173/?domain=hospital
http://localhost:5173/?domain=city
http://localhost:5173/?domain=home
http://localhost:5173/?domain=bologna
```

A deployment names its own in `lindworm.config.json`:

```json
{ "domain": "model", "model": "./plant.json", "brand": { "name": "Acme Plant" } }
```

`model` is the name of a built-in model, the address of a file (relative to the page) or the model itself. A link can
choose among the built-in models (`?domain=factory`, or `?domain=model&model=factory`), and only where the deployment
names none; it can never give an address to load a model from.

A file with anything wrong in it is not shown at all: the page lists every problem with where it stands, such as
`types.pump.simulate.level: pump has no property "inflw"`. Misspelt settings, formulas that do not read, and names that
refer to nothing are all found when the file is read. `public/lindworm.model.schema.json` gives an editor completion
and checks while typing.

## A first model

Two pumps that fill a tank, complete and usable as it stands:

```json
{
  "$schema": "./lindworm.model.schema.json",
  "id": "waterworks",
  "title": "Waterworks",
  "about": "a pumping station that fills one storage tank",
  "places": [
    {
      "id": "STATION",
      "name": "Pumping Station",
      "origin": [0, 0],
      "size": [40, 24],
      "measure": { "value": "avg('tank.level')", "label": "full" },
      "line": "{count('pump', 'running')} of {count('pump')} pumps running"
    }
  ],
  "types": {
    "pump": {
      "label": "Pump",
      "plural": "Pumps",
      "icon": "droplets",
      "size": [1.6, 1.4, 1.2],
      "parts": [
        { "size": [1.6, 0.2, 1.2], "color": "#aab2c6" },
        { "shape": "cylinder", "size": [0.8, 1], "at": [0, 0.2, 0], "status": true }
      ],
      "properties": {
        "on": { "label": "Switched on", "kind": "flag", "initial": true },
        "flow": { "label": "Flow", "unit": "m³/h", "decimals": 0, "min": 0, "max": 60, "initial": 40, "chart": true }
      },
      "status": {
        "value": "on ? 'running' : 'stopped'",
        "states": {
          "running": { "label": "Running", "tone": "green" },
          "stopped": { "label": "Stopped", "tone": "grey", "say": "{id} has stopped" }
        }
      },
      "list": { "columns": ["flow"] },
      "commands": {
        "stop": { "label": "Stop", "when": "on", "set": { "on": "false" } },
        "start": { "label": "Start", "when": "on == false", "set": { "on": "true" } }
      },
      "simulate": { "flow": "approach(flow, on ? 40 * lever('pressure') / 100 : 0, 20 * dt)" }
    },
    "tank": {
      "label": "Tank",
      "plural": "Tanks",
      "icon": "gauge",
      "size": [8, 7, 8],
      "parts": [
        { "shape": "cylinder", "size": [8, 7], "color": "#cfd5e4", "glass": true },
        { "shape": "cylinder", "size": [7.6, 6.6], "at": [0, 0.1, 0], "color": "#5b8def", "level": "level / 100" }
      ],
      "properties": {
        "level": {
          "label": "Level", "unit": "%", "decimals": 0, "min": 0, "max": 100, "initial": 55, "chart": true,
          "forecast": [{ "reach": "100", "label": "Full in" }, { "reach": "0", "label": "Empty in" }]
        }
      },
      "simulate": { "level": "clamp(level + (sum('pump.flow') - 70) / 60 * dt, 0, 100)" }
    }
  },
  "entities": [
    { "id": "P-{n}", "type": "pump", "place": "STATION", "at": [-12, 0], "repeat": { "count": 2, "step": [4, 0] } },
    { "id": "TANK", "type": "tank", "place": "STATION", "at": [8, 0], "properties": { "level": 62 } }
  ],
  "kpis": [
    { "key": "level", "label": "Water stored", "icon": "droplets", "value": "avg('tank.level')", "unit": "%", "better": "more", "project": true }
  ],
  "rules": [
    { "id": "low", "type": "tank", "when": "level < 20", "until": "level > 25", "for": 2, "severity": "warning", "text": "{id} is low: {level | 0}%" }
  ],
  "levers": [{ "key": "pressure", "label": "Pump pressure", "unit": "%", "min": 50, "max": 120, "step": 5, "now": 100 }],
  "horizons": [60, 240],
  "messages": { "it": { "Pumping Station": "Stazione di pompaggio", "Level": "Livello" } }
}
```

Without `parts` a type is drawn as a plain box in the colour of its state, so a model can start from a list of
things and positions and be given its looks later.

## What a model says

Lengths are metres on one ground plan: x to the right, z towards the viewer, y up. Things stand relative to the origin
of their place. Headings are degrees, 0 facing +z and 90 facing +x. Colours are CSS hex. Durations are minutes. The
types in `src/twin/model.ts` and the schema describe every field; this is what they are for.

| Part | What it says |
| --- | --- |
| `id`, `title`, `about` | The model's name in addresses and files, the words in the page's title, and one line that tells an assistant what it is looking at |
| `version` | The form of the file: `1`, or left out. A later form is refused by a program that does not know it |
| `clock` | The demo's: `start`, minutes since midnight; `rate`, minutes that pass in a second; `step`, the longest step its formulas are run in, half a minute unless said. What is over in seconds needs a shorter one |
| `geo` | Where on the earth it lies: `at`, latitude and longitude of the plan's origin; `north`, the compass direction the plan's far side looks in, 0 unless said; `zone`, its time zone. With it the view offers the study of sun and shade |
| `surroundings` | The town drawn around it; see [A town around it](#a-town-around-it) |
| `feeds` | Public interfaces the view asks by itself; see [Open data](#open-data) |
| `places` | The ground of each place, its buildings (`structures`), marked floor (`zones`), home `view`, and what its plate says: one figure from 0 to 100 (`measure`) and a `line`. Without a `zoom` in its `view` it is framed whole, whatever the window. `bare` leaves out the slab: a quarter of a town lies on the ground itself. A building has `floors`; see [Storeys](#storeys). `desk` is the id of the thing in it that speaks for the whole of it: its commands are on the place's own card |
| `types` | The kinds of things; see below |
| `entities` | The things themselves: type, place, position, and what is particular to one (`properties`, and `size` where it is larger or smaller than its type, or an `outline` of its own: a room, a field, a road; see [Outlines of their own](#outlines-of-their-own)). `repeat` lays out a row or a grid of them, `{n}` in the id counting |
| `arrivals` | Things that come by themselves in the demo; see [What comes, stays and goes](#what-comes-stays-and-goes) |
| `routes` | Paths that things with a `speed` follow, with `stops`. Drawn in its `color`, `width` metres wide; without a colour not at all, where there is a road already |
| `flows` | What runs from one place to another without being a thing: power in a cable, water in a pipe. Drawn moving, as fast and in the direction of its `value` |
| `kpis` | The cards at the top. `better` says which way is good; `project` puts the figure into a what-if |
| `rules` | What to raise an alert for, how long it has to hold (`for`), what ends it (`until`), a line for the feed when it is found (`say`), which stays there after the alert is over, and what else it has a hold on (`affects`): `["machine[air]"]` names the machines whose `air` is the thing it was found at, `["feed"]` what its own `feed` names. The bell, the thing's card and the assistant's overview list them |
| `levers`, `horizons` | What a what-if can change, and how many minutes ahead it can look |
| `messages` | The model's own words in other languages, keyed by the words as written in the file |

A model in which nothing goes on, with no `simulate`, no commands and nothing that comes or moves, is shown as what it is: the
top bar says “Static data” beside the hour of the place, and there is no pause, no replay and no what-if.

A type has:

| Field | Meaning |
| --- | --- |
| `label`, `plural`, `icon` | What it is called. Icons go by the names in `src/domains/model/panels/icons.ts` |
| `size` | The box round it: what is picked, framed and labelled |
| `parts` | Its body: boxes, cylinders, cones, spheres, floor plans that stand up (`prism`) and glTF files (`mesh`); see [Shapes](#shapes). A part can take the colour of the state (`status`), turn (`spin`), fill (`level`), move (`slide`), tilt (`lean`) or be there only at times (`when`), each by a formula. It can take its colour from a figure (`shade`), and be drawn only while its thing is picked (`picked`): what a camera sees, how far a crane reaches |
| `properties` | What is known of it: number, text, flag, or a reference to another thing. `min` and `max` draw a bar, `chart` draws its recent past, `forecast` says when it will reach a value at its present pace |
| `status` | A formula that gives the name of one of its `states`, each with a label and a tone |
| `title` | The property that says what one is called, shown where its id would be: for things whose id is a serial number |
| `line`, `list`, `zoom` | The second line of its name pill, the columns of its list (or `false` for no list), how close the camera goes |
| `commands` | What an operator can do: when it is allowed, what it has to be told (`inputs`), and what it sets in the demo; see [Commands](#commands) |
| `simulate` | The demo's part: what becomes of each property in a step |
| `speed` | Metres a minute along its route, or to where it stands |
| `stands`, `spots`, `leaves` | Which of its properties names the thing it stands at; where others stand at it; when it goes for good. See [What comes, stays and goes](#what-comes-stays-and-goes) |
| `silent` | Minutes without a report after which its state reads “No data” and an alert says how long nothing has been heard of it. A formula where one may be silent with good reason: `online == false ? 0 : 3` |

A model holds at most 5,000 things. Things of one type are drawn together, one draw call per part and not per thing.

### Storeys

A place that is a building lists its `floors` from the lowest up. Each has an `id` (short: it is what the switch at the
side of the view shows), a `name`, its height above the ground `y`, and walls, slabs and marked floor of its own
(`structures`, `zones`):

```json
{
  "id": "MAIN", "name": "Main Building", "origin": [0, 0], "size": [48, 28],
  "view": { "floor": "G" },
  "floors": [
    { "id": "G", "name": "Emergency", "y": 0, "structures": [{ "size": [48, 1.2, 0.2], "at": [0, 0, -14] }] },
    { "id": "1", "name": "Wards", "y": 4 }
  ]
}
```

An entity, a route, a flow or an arrival says its `floor`; its `y` counts from there. The view shows one storey at a time,
or the whole building from outside, which is where the place's own `structures`, such as the roof, are drawn. The lists
are of the storey shown, and picking something shows the storey it is on. `view.floor` is the storey the place opens at. A report can say
`floor`, and a mapping can read it.

### What comes, stays and goes

People, parcels and jobs are not there all day, and a bed or a parking space is about who is in it. Four settings say so:

```json
{
  "types": {
    "patient": {
      "label": "Patient", "size": [0.6, 1.7, 0.6], "stands": "at", "speed": "60",
      "properties": { "at": { "label": "At", "kind": "ref" }, "left": { "label": "Time left", "unit": "min", "initial": 30 } },
      "simulate": { "at": "at == null ? next('bed', 'free') : at", "left": "at == null ? left : left - dt" },
      "leaves": "left <= 0"
    },
    "bed": {
      "label": "Bed", "size": [1, 0.6, 2], "spots": [[0, 0, 0.6]],
      "status": { "value": "count('patient[at]') > 0 ? 'taken' : 'free'", "states": { "free": { "label": "Free", "tone": "green" }, "taken": { "label": "Taken", "tone": "blue" } } }
    }
  },
  "arrivals": [{ "type": "patient", "id": "P-{n}", "place": "MAIN", "floor": "G", "at": [-20, 10], "rate": "8 / 60" }]
}
```

- `stands` names the `ref` property that says where a thing stands: a patient at a bed, a pallet on a truck, a tool in a
  bay. It is drawn there, on that storey, goes along when that moves, and walks there at its `speed`, straight, if it has one. The card
  of the other lists it under “Here now”. Behind a gateway this needs no position to be reported.
- `spots` are the places at a thing, `[x, z]` or `[x, z, y]` from its middle. Without them, or past the last, those who come stand in
  rows on its floor, each keeping the spot it took.
- `arrivals` bring things in the demo: `rate` a minute (a formula, so it may follow `clock` or a `lever`), with what `set`
  gives each. Chance spreads them. `most` caps how many of them may be there at once: 500 unless said.
- `leaves` is when one goes for good, in the demo.

### Colour by a figure

```json
{ "size": [6, 0.05, 5], "shade": { "value": "temperature", "from": 16, "to": 28, "label": "Room temperature", "unit": "°C" } }
```

A room by how warm it is, a road by how full, a field by how dry. `colors` lists two or more, evenly spread from `from` to `to`;
without them it goes from pale to deep blue. The card of the place shows the scale.

### Outlines of their own

Fields, roads, rooms and blocks have no two of the same form. A type that has a part of the shape `plan` takes the form each
thing gives:

```json
{
  "types": {
    "field": { "label": "Field", "size": [100, 0.2, 100], "parts": [{ "shape": "plan", "size": [0.2], "shade": { "value": "moisture", "from": 10, "to": 40 } }] },
    "road": { "label": "Road", "size": [100, 0.2, 8], "parts": [{ "shape": "plan", "size": [0.2], "status": true }] }
  },
  "entities": [
    { "id": "F-1", "type": "field", "outline": [[0, 0], [120, 10], [110, 90], [-5, 80]], "holes": [[[40, 30], [60, 30], [50, 50]]] },
    { "id": "R-1", "type": "road", "line": [[-20, -10], [60, -14], [140, 0]], "width": 8 }
  ]
}
```

- `outline` lists `[x, z]` corners, with `holes` cut out of it; `line` lists the points along the middle of a road or a pipe,
  as wide as `width`, or as its type is deep. Both are positions in the place, or, with `at`, from there.
- `height` is how high one is where that is not its type's: a block of eight floors beside one of three. The parts grow with it.
- A `plan` part takes the state's colour, a `shade`, a `level` and `when` like any other. It does not turn, slide or repeat.
- What is picked shows its outline, its card and its list are as for anything else, and those who stand at it stay within it.

Such a part is one draw call for all things of its type. Outlines drawn on a map or in a drawing need not be typed in: see
[From a map or a drawing](#from-a-map-or-a-drawing).

### Shapes

| `shape` | `size` | Drawn as |
| --- | --- | --- |
| `box` (when none is said) | width, height, depth | A box, with rounded edges if `round` is given |
| `cylinder`, `cone` | diameter, height; or top, height, bottom | |
| `sphere` | diameter | |
| `prism` | height | The floor plan in `outline`, a list of `[x, z]` corners, standing up; `holes` are cut out of it. An L-shaped hall, a pond, a slab with a stairwell |
| `plan` | height | Each thing's own `outline` or `line`; see [Outlines of their own](#outlines-of-their-own) |
| `mesh` | width, height, depth to fit into | The glTF file (`.glb`) in `file`, an address beside the model's own |

```json
[
  { "shape": "prism", "size": [6], "outline": [[0, 0], [30, 0], [30, 12], [12, 12], [12, 24], [0, 24]], "color": "#f1f3f9" },
  { "shape": "mesh", "file": "./pump.glb", "size": [2, 1.6, 1.2] }
]
```

Of a glTF file its solids and the plain colours of their materials are used, scaled to fit and stood on the floor. Pictures,
lights, bones and movement are not, a file compressed with Draco or meshopt is not read, and one has to hold everything
it needs: it cannot fetch anything else. A body may have 100,000 triangles. One that cannot be loaded is named in the
browser's console, and a box of its size stands in its place.

### Commands

A command can ask for what it needs to be told. The card then shows a form, the assistant's `operate` tool says what is
expected, and the value is `input.name` in the command's own `set` and `say`:

```json
{
  "limit": {
    "label": "Limit its power",
    "when": "on",
    "inputs": {
      "power": { "label": "Most power", "unit": "kW", "min": 0, "max": 250, "step": 10, "initial": "most" },
      "why": { "label": "Reason", "kind": "choice", "options": { "price": "Price", "wear": "Spare the cells" } }
    },
    "set": { "most": "input.power" },
    "say": "{id} is limited to {input.power | 0} kW"
  }
}
```

An input is a `number` (unless said otherwise), a `text`, a `flag` or a `choice`; `initial` is a formula for what the form
starts with. All of them have to be given and within their limits, or the command is refused before it goes anywhere.
What `set` lists is worked out in that order, and each sees what those before it changed, in sums too.

One command can reach many things: `light.on` in `set` is that of every light in the place of the thing it is given to,
`light[room].on` of those whose `room` names it, wherever they are. The formula is then worked out for each of them, from what is its own.

```json
{
  "leave": {
    "label": "Leave home",
    "set": { "mode": "'away'", "light.on": "false", "door.locked": "true", "heater.target": "min(target, 16)" }
  }
}
```

This is what the demo and a gateway without a backend do. A gateway with one passes the one command on, and what becomes of the others is
in their reports.

## Formulas

Wherever a figure depends on something, the file says how in a small language of its own. It has no assignment, no
loops and no way to reach the page, so a model file from elsewhere is data and not a program.

```
temperature > 80 && status == 'running'
sum('machine.output') / count('machine')
clamp(level + (inflow - outflow) * dt, 0, capacity)
```

| | |
| --- | --- |
| Values | Numbers, `'texts'`, `true`, `false`, `null` |
| Operators | `+ - * / %`, `== != < <= > >=`, `&& \|\| !`, `condition ? this : that`, brackets |
| Names | A property of the thing itself; `supplier.pressure`, a property of the thing its `ref` property names; `id`, `place`, `moving` and `pace`, metres a minute; `clock`, minutes since midnight; `dt`, the minutes of a step |
| Functions | `min max clamp abs round floor ceil sqrt pow exp sin cos` (of degrees), `approach(value, target, most)`, `ramp(value, from, to)` |
| Over many things | `sum('pump.flow')`, `avg`, `highest`, `lowest`, `count('pump')`, `count('pump', 'running')` by state. They take in the place they are asked for; `total('pump.flow')` always takes in everything |
| Over what refers to a thing | `sum('sensor[room].heat')` asked of a room: the sensors whose `ref` property `room` names it, wherever they stand. All of the functions above take it |
| The next one free | `next('bed', 'free')`: the id of a bed in that state, at the thing's own place first, or `null`. Within a step it gives each only once, so two patients never get the same bed |
| A command's inputs | `input.name`, in that command's `set` and `say` |
| What is where | `distance('truck')`, `nearest('truck')`, `near('truck', 5)`, `inside('person')`, `area('zone')`; see [What is where](#what-is-where) |
| Chance | `rand()`, from 0 to 1; `chance(0.1)`, true about once in ten minutes, whatever the step |
| What-if | `lever('demand')` |

In a step, the types are worked out one after another in the order the file lists them, and everything of one type sees that
type as it was before the step. The order of the things themselves makes no difference.

In texts, a formula stands in braces: `{id} is at {temperature | 1} °C`. After the bar comes the number of decimals.

What is missing counts as nothing in arithmetic: an unknown property is 0 in a sum, and a division by zero is 0.
Comparisons with something unknown are false, except `==` and `!=`. **Write `on == false`, not `!on`,** for a flag that
a real system reports: before the first report `on` is unknown, `!on` would hold, and a card would offer to start a
machine nobody has heard from.

### What is where

A formula of a thing can ask what stands about it:

| | |
| --- | --- |
| `distance('truck')` | Metres to the nearest truck, from edge to edge as each is turned: 0 where they touch, `null` where there is none |
| `nearest('truck')` | The id of that one, or `null` |
| `near('truck', 5)` | How many are within 5 m |
| `inside('person')` | How many have their middle on its own ground: people in an area, vehicles on a road |
| `area('zone')` | The id of the zone its own middle is on, the smallest where one lies in another, or `null` |

All take one more argument, a state: `distance('truck', 'driving')`. They look at the same storey of the same place. A thing is
never near itself, nor near what it stands at or what stands at it: a driver is not in the way of the truck. An area is a type like any other,
drawn as flat as wanted, with the box or the [outline](#outlines-of-their-own) its things have.

```json
{
  "person": {
    "label": "Person", "size": [0.5, 1.8, 0.5],
    "status": {
      "value": "distance('truck', 'driving') < 2 ? 'close' : 'safe'",
      "states": {
        "safe": { "label": "Safe", "tone": "green" },
        "close": { "label": "Too close", "tone": "red", "say": "{id} is {distance('truck') | 1} m from {nearest('truck')}" }
      }
    }
  },
  "crossing": { "label": "Crossing", "size": [6, 0.02, 4], "status": { "value": "inside('person') > 0 ? 'taken' : 'free'", "states": { "taken": { "label": "Taken", "tone": "amber" }, "free": { "label": "Free", "tone": "green" } } } }
}
```

An alert of a rule lasts as long as its cause; what `say` writes in the feed, for a state or for a rule, stays there. For a figure that
hovers about its limit, a rule with `until` says it once where a state would say it each time. Distances are as good as the positions
reported: this shows and records what happened, and is no safety device.

## From a map or a drawing

Fields, roads and buildings are often in a map already (GeoJSON, which GIS programs and OpenStreetMap tools export), and halls in
a drawing (DXF, which CAD programs export). One command turns either into the entities or structures of a model:

```bash
npm run -s plan -- town.geojson --where building --type building --place TOWN --property name=name --height height > buildings.json
npm run -s plan -- town.geojson --where highway=residential --type road --place TOWN --width 8 > roads.json
npm run -s plan -- hall.dxf --layer WALLS --as structures --height 3 > walls.json
```

What it writes, `{ "entities": [...] }` or `{ "structures": [...] }`, is pasted into the model file and is then like the rest of it.

- A map's degrees (WGS 84) become metres from the middle of all it holds, or from `--origin LAT,LON`; give the same origin to
  each run, so that what comes from several files fits together. `--north` turns the plan.
- A drawing's units are those its header names; `--scale` says how many metres one is where that is wrong or missing.
- Areas become outlines, lines become lines, points and inserted blocks become things at a place, turned as they are.
  `--within 0.5` leaves out corners less than half a metre off the line.
- What it cannot use (splines, hatches, dimensions, what a block is made of) it leaves out, and names.
- `npm run -s plan -- --help` lists the options. A program can do the same with `readGeoJson`, `readDxf`, `entitiesOf` and
  `structuresOf` from the [portable core](#put-it-into-a-program-of-your-own).

## A town around it

A model that lies somewhere (`geo`) can have the town around it: tens of thousands of buildings, the streets, parks, water and
trees. They are scenery that knows what it is: a building can be found by its name and picked, its card says how high it is and how that is
known, and it casts its shadow in the study of the sun. They count for no list, no formula and none of the 5,000 things.

```json
{
  "geo": { "at": [44.4938, 11.3426], "zone": "Europe/Rome" },
  "surroundings": { "file": "towns/bologna.json", "walls": ["#f2d5a8", "#edc193"], "roofs": ["#dda084", "#d4937a"] }
}
```

`file` is beside the model file (for a built-in model, beside the page). It is made from maps in GeoJSON:

```bash
npm run -s town -- --origin 44.4938,11.3426 --within districts.geojson --title Bologna --height 4 \
  --buildings survey.geojson --height-from altezza_gr --names building.geojson --ways segment.geojson \
  --grounds land_use.geojson --grounds water.geojson --grounds land.geojson --trees land.geojson \
  --credit "© OpenStreetMap contributors, Overture Maps Foundation, Comune di Bologna" --link https://www.openstreetmap.org/copyright --licence ODbL-1.0 \
  --relief heights.geojson --relief contours.geojson --tile 500 --out public/towns/bologna.json
```

It reads the fields of [Overture Maps](https://docs.overturemaps.org/) and of OpenStreetMap's exports. A city's survey knows heights that open maps do not:
`--height-from KEY` names the property that has them, and `--names` gives the same buildings from an open map, which says what they are called and what they are, and how high where the survey says nothing or 0. Without a survey
give the open map as `--buildings`, and its `--parts`; `npm run -s town -- --help` lists the rest. The view shows `--credit` in its corner.

`--within FILE` keeps what lies in the outlines of a file, such as the districts of a municipality; `--radius METRES` what lies in a circle. Buildings and grounds across the edge are whole or
not there, streets end at it.

**Hills.** `--relief FILE` (again for each file) takes points and contours that say how high the ground is, by the property `ele`, `elevation`, `quota` or a like one, or the one `--relief-from KEY` names.
The town file then has a height every 50 m (`--relief-cell METRES`), told from that of the origin of the plan, which stays at 0. Without it the ground is level. Things on open ground (`place` none, or one with
`"bare": true`) stand on the land where they are, and their `plan` parts lie on it; a place with a floor of its own is level, as high as the land at its middle.
The land is not dug away for such a floor, and `routes`, `flows` and the `structures` of a place do not bend: on a slope they sink in on one side, so give those a place on level ground.

A **city model in CityJSON** (1.0 to 2.0, as one file or a line to each feature) goes in as `--buildings` too: each building's outline where it meets the ground, and as its height
that of a flat roof with as much room under it. Its roofs themselves, windows and trees are not taken; streets and grounds come from the open maps as before. The UTM grids of WGS 84, ETRS89 and RDN2008, the Dutch
grid and degrees are known; for another system `--origin-at X,Y` says where the origin lies in it. CityGML becomes CityJSON with
[citygml-tools](https://github.com/citygml4j/citygml-tools). Of a tile of [3DBAG](https://3dbag.nl), the model of all buildings in the Netherlands
(1,211 buildings, 2.0, with roofs), every one was read, and its volume was within 0.3% of what the publisher says.

`--tile METRES` cuts the town into squares, for more than a few thousand buildings: `--out` is then a small file with the town as it looks from afar, and the squares
lie in a folder of its name beside it. The view fetches those it looks at and lets go of them later, so a town may be as large as a whole city: the first file
is held to so many buildings, streets and grounds, and is 0.5 MB compressed for the 62,532 buildings of Bologna. 500 suits most; a square takes about 15 kB. Nothing changes in the model.
`npm run -s town -- --cut town.json --tile 500 --out FILE` cuts a file that is made already.

A place that is a part of a town has `"bare": true`, so that no slab lies over the streets, and a `view` with a `focus` and a `zoom`.

**Sun and shade** (`S`) looks at any hour of any day, counts the hours of sun at a point, draws them on the ground, and lets a building be tried
out: its size, its place and what it takes from the ground around it. Nothing of that is sent or recorded. What it rests on is in
[CITIES.md](CITIES.md#what-the-figures-rest-on).

## Open data

Figures anybody may read need no gateway. A model names the addresses, and each view asks them by itself:

```json
{
  "feeds": [
    {
      "url": "https://data.example.org/api/car-parks",
      "every": 120,
      "credit": "City of Example, CC BY 4.0",
      "link": "https://data.example.org/terms",
      "mapping": { "items": "results", "id": "name", "type": "park", "forget": 600, "properties": { "free": "free_spaces" } }
    }
  ]
}
```

- `mapping` is what a gateway's connectors have ([Sources](#sources)).
- The address has to be `https` and has to allow other pages to read it (CORS); many open data portals do. It is asked with no cookie and without the address of the page, every
  `every` seconds (120 unless said, 20 at least), and not while the page is hidden.
- With feeds nothing is simulated. A thing with a figure that a feed reports and that has not come yet reads “No data”; what no feed reports is as the model says. The
  clock is the one of the place, and commands are refused.
- What needs a key, what is to be kept for later, and what is to be operated goes through a gateway. Where the deployment follows one (`"source": "live"`), the
  feeds are not asked.

## Connect it to real systems

The demo runs on the model's own formulas. To show real things, run the **gateway**: it takes in reports, keeps the
state they add up to, passes changes on to the views, and remembers.

```
PLC, MES, BMS, IoT hub, ERP …  ──►  gateway  ──►  views (?source=live)
        reports, or an API it asks        /api/v2/{model}: snapshot, stream, commands, history
```

```bash
npm run build
npm run api -- --static dist --twin plant.gateway.json --data ./data
```

The views then follow it with `"source": "live"` in the deployment config, or `?source=live`. They look for it at
`/api/v2/{model id}` on their own origin; `apiBase` names another.

`--twin` takes a built-in model's name, a model file, or a settings file such as this one, and may be given several
times:

```json
{
  "model": "./plant.json",
  "connectors": [
    {
      "name": "MES",
      "url": "https://mes.example.com/api/machines",
      "every": 10,
      "headers": { "Authorization": "Bearer $MES_TOKEN" },
      "mapping": {
        "items": "data.machines",
        "id": "code",
        "prefix": "M-",
        "at": "updatedAt",
        "properties": {
          "temperature": "sensors.temp",
          "rate": { "path": "unitsPerHour", "scale": 0.016667 },
          "mode": { "path": "state", "names": { "1": "running", "2": "idle", "9": "down" } }
        }
      }
    }
  ],
  "commands": { "url": "https://mes.example.com/api/commands", "headers": { "Authorization": "Bearer $MES_TOKEN" } },
  "history": { "every": 0.5, "keep": 1440 }
}
```

| Setting | Meaning |
| --- | --- |
| `connectors` | The systems it takes its reports from; see [Sources](#sources) |
| `mappings` | Mappings by name, for systems that send their own JSON: `POST /telemetry?mapping=name` |
| `commands` | Where an operator's command goes. With a `url` it is posted there, as `{ model, entity, type, command, inputs }`, with who gave it as `by` where `people` says how to know, and the HTTP status is the answer; with `via` it goes through a connector, see [Commands to devices](#commands-to-devices). Without it every command is refused, because nothing could carry it out |
| `people` | Who may give which command, by what a proxy says of who is asking; see [Who may give which command](#who-may-give-which-command). Without it, whoever reaches the gateway may give every one |
| `history` | Minutes between two moments kept, and minutes they reach back (a day by default); `room`, the most memory they may take in MB (256 by default), past which the oldest go |
| `simulate` | Whether the model's own formulas run it. On by default only when nothing is connected; `/health` and the log say so |

`$NAME` in a header, or in what a source says of itself, is read from the environment, so no key stands in the file.

### Sources

| `kind` | What it does | Its settings |
| --- | --- | --- |
| `http` (when none is said) | Asks an address for JSON every so many seconds | `every` (10), `headers` |
| `websocket` | Listens to a WebSocket, and connects again when it closes | `hello`: what it says first, one message or a list |
| `mqtt` | Listens to topics of an MQTT broker | `topics`, `username`, `password`, `clientId`, `qos` |
| `homeassistant` | Finds the devices on an MQTT broker that describe themselves; see [Devices that describe themselves](#devices-that-describe-themselves) | `prefix` (`homeassistant`), `username`, `password`, `clientId` |

```json
{
  "kind": "mqtt",
  "name": "Plant broker",
  "url": "mqtts://broker.example:8883",
  "topics": ["plant/+/state"],
  "username": "lindworm",
  "password": "$MQTT_PASSWORD",
  "mapping": { "id": "$topic.1", "properties": { "temperature": "temp" } }
}
```

An MQTT message that is an object is read as it is, any other as its `value`; `$topic.1` is the topic's second level,
counted from 0. Payloads are JSON or text: Sparkplug B's binary form is not read.

#### Devices that describe themselves

Many small devices say by themselves what they measure and what they can be told, in the form
[Home Assistant](https://www.home-assistant.io/integrations/mqtt/#mqtt-discovery) defined for it: ESPHome, Zigbee2MQTT, Tasmota and
[Wyvern](https://github.com/Kukutx/Wyvern)'s nodes among them. A connector of the kind `homeassistant` reads that. Home
Assistant itself is not needed, and may listen to the same broker. A new device is in the twin as soon as it is switched on:

```json
{
  "kind": "homeassistant",
  "name": "Home broker",
  "url": "mqtt://broker.local:1883",
  "username": "lindworm",
  "password": "$MQTT_PASSWORD",
  "mapping": {
    "only": { "model": ["Wyvern env-node", "TH01"] },
    "id": "id",
    "gone": "removed",
    "type": "node",
    "place": "HOME",
    "properties": {
      "online": "online",
      "temperature": "values.temperature",
      "room": { "path": "slug", "names": { "kitchen": "kitchen", "*": "unplaced" } }
    }
  }
}
```

The mapping is given one message for each device whenever something is heard of it:

| | |
| --- | --- |
| `id`, `name`, `slug` | What it calls itself; `slug` is the name in small letters with dashes, in any script |
| `model`, `manufacturer`, `version`, `area` | Where it says so |
| `online` | Whether it is there. The broker says so when one is cut off without a word |
| `values` | Its figures by their names in small letters with underscores: `dew_point`. By what they measure (`temperature`) where they have no name. All are `null` while it is offline |
| `removed` | `true` once all it described has been taken back |

What the broker has kept of a device is not used before it is known whether the device is there. Of the templates devices send
with their descriptions, paths and simple filters are read (`{{ value_json.t | float | round(1) }}`); a figure that needs more
is left out, and the log names it. This has been run with the firmware of Wyvern's nodes; the others have not been tried yet.

#### Commands to devices

A command can go through the connector the readings come from. `send` says what each of the model's commands goes to there:

```json
{
  "commands": {
    "via": "Home broker",
    "send": {
      "identify": { "to": "identify" },
      "heat": { "to": "target_temperature", "value": "input.to" }
    }
  }
}
```

- `to` is, for the kind `homeassistant`, one of the device's components, by the same name as its figure: a button, or a switch,
  light, fan, number, select or text, which are given a `value`. For the kind `mqtt` it is a topic, `{id}` in it being the thing's.
- `value` is a formula, of the thing's properties and `input.name`. What the device did not say it takes is refused.
- That it was sent means that the broker has it. What the device made of it is in its next report. One that cannot be handed
  over within four seconds is dropped and refused: it never arrives later, when nobody expects it any more.

**A protocol of another kind**, such as OPC UA or Modbus, is a module of your own, named with `--plugin ./opcua.mjs` (or
`LINDWORM_PLUGINS`). It exports `sources`, by the name used as `kind`:

```js
export const sources = {
  opcua: {
    settings: ['nodes'],
    problems: ({ nodes }) => (Array.isArray(nodes) ? [] : ['nodes: expected a list']),
    open: (connector, { fill }) => ({
      start(on) { /* connect; then on.up(), on.message(json), on.down('why') */ },
      stop() {},
    }),
  },
}
```

The mapping, the record, the reconnecting state in `/health` and everything after it are the gateway's.
`server/sources.ts` has the types and the kinds above as examples. One with `sends: true` whose sources have a `send` takes commands too.

**A mapping** says where in a foreign message each thing's id, position and figures are. Paths go down with dots.
`items` leads to the list (an object's values count as one, its keys as `$key`); `type`, `place` and `floor` are fixed or read
from a path; `pose` gives the paths of `x` and `z` and turns their unit into metres (`scale`, `offset`, `flipZ`); a
property can be scaled, shifted or translated from codes (`names`, where `*` stands for any other). `only` picks messages by
what they say, on a broker that carries more than one kind; `gone` is the path of what is true once a thing has left, and `forget` is for a system
that never says so.
`src/twin/mapping.ts` has every field.

- **Positions on the earth.** `"pose": { "lat": "gps.lat", "lon": "gps.lon", "heading": "gps.course", "origin": [45.4642, 9.19], "north": 0 }`
  turns degrees (WGS 84) into metres from the place's origin. `north` is the compass direction the plan's far side looks in.
- **What is followed as it moves.** Cameras, tags and trackers mostly say where something is and nothing more. The gateway works out from the
  positions how fast it goes (`pace`), whether it does (`moving`) and which way it faces, unless `pace` or `heading` in `pose` lead to what the
  system says itself. A way shorter than a position may be off is not taken for one: `within`, in metres or a path, 0.3 unless said; 5 suits GPS.
  `"forget": 6` takes out what the messages of that mapping have not named for six seconds, which is how such a system says that somebody has
  left. What the model lists stays, and nothing is forgotten while the system itself is not heard. [examples/tracking](../examples/tracking) has all of it.
- **One figure a message.** `"property": { "name": "metric", "value": "value", "names": { "TT-101": "temperature" } }`, for a
  message that names a figure and gives its value.
- **A list of tags**, as control systems and historians have:
  `"tags": { "name": "tag", "value": "v", "of": { "PLC1.DB4.W2": { "id": "P-1", "property": "flow", "scale": 0.1 } } }`.

**Sending reports.** A system, or a bridge from one, posts what it knows, one report or a list:

```bash
curl -X POST http://localhost:8787/api/v2/waterworks/telemetry \
  -H 'Content-Type: application/json' -H "Authorization: Bearer $LINDWORM_INGEST_TOKEN" \
  -d '[{ "id": "P-1", "properties": { "flow": 38.2, "on": true } }]'
```

A report says only what it knows: what it leaves out stays as it was. It can also carry a `pose` (`x`, `z`,
`heading`, and `pace` in metres a minute), the `place` and `floor` it is on, and `at`, when it was measured. A thing the model does not list appears if the report says its `type`.
`{ "type": "gone", "id": … }` takes one away, and `{ "type": "event", "event": { "text": … } }` writes a line in the
activity feed. The answer says how many reports were taken and what was wrong with the others. A
protocol the gateway does not speak can also reach it through a bridge, such as Node-RED or Telegraf, that posts to it.

A gateway takes at most 5,000 things, listed and reported together.

Without `LINDWORM_INGEST_TOKEN` only programs on the same machine may send reports. Whoever can reach the gateway can
read it and, unless [`people`](#who-may-give-which-command) says who may, send commands; see [SECURITY.md](../SECURITY.md).

### Who may give which command

The gateway signs nobody in. A proxy before it does (oauth2-proxy, Authelia, Authentik, a company's own), and names the person in
a header. `people` says which header, and who may give each command:

```json
{
  "people": {
    "header": "X-Forwarded-User",
    "groups": "X-Forwarded-Groups",
    "may": {
      "restart": ["group:maintenance", "anna@example.com"],
      "oven.restart": ["anna@example.com"],
      "*": ["group:operators"]
    }
  }
}
```

- A command goes by its name, or by its type and name where one type is to be stricter; `*` is for those not named. The closest
  one counts alone: above, nobody but Anna restarts an oven.
- Groups are separated by commas in their header, or by the one character in `separator`.
- A list holds people exactly as the proxy writes them, `group:` with a group's name, and `*` for whoever is signed in. What no
  list names can be given by nobody, and neither can anything by somebody the proxy did not name.
- A view offers each person the buttons they may use, and the tools of the [MCP server](INTEGRATION.md#part-c-use-it-from-an-mcp-client) name only the commands its caller could give
  when it started. Whoever asks for another is refused all the same.
- The gateway's log says who gave which command to what, with which inputs, and whether it was accepted or refused.
- Reports need `LINDWORM_INGEST_TOKEN` then, from this machine too: everybody who comes through a proxy here calls from here.

**The header is believed only from the proxy.** One on the same machine is, and so is whatever else on it passes callers on (an SSH or
`kubectl` port forward, some container networks): set the token where there is any. One elsewhere has to send `X-Lindworm-Proxy` with the
value of the gateway's `LINDWORM_PROXY_TOKEN`, and once that is set every proxy has to. The proxy must set these headers itself on
every request, the groups as well, or a visitor could send their own. With nginx and oauth2-proxy (`--set-xauthrequest`), beside the
`/oauth2/` locations and the `error_page 401` of [its own guide](https://oauth2-proxy.github.io/oauth2-proxy/configuration/integrations/nginx):

```nginx
location / {
  auth_request /oauth2/auth;
  auth_request_set $user   $upstream_http_x_auth_request_email;
  auth_request_set $groups $upstream_http_x_auth_request_groups;
  proxy_set_header X-Forwarded-User   $user;
  proxy_set_header X-Forwarded-Groups $groups;
  proxy_set_header X-Lindworm-Proxy   "the value of LINDWORM_PROXY_TOKEN";
  proxy_set_header X-Forwarded-Host   $host;
  proxy_pass http://lindworm:8787;
}
```

The gateway answers only to names it knows: `ALLOWED_HOSTS` needs both the public name and the one nginx calls it by, here `lindworm`
([INTEGRATION.md](INTEGRATION.md)).

Who may *look* is for the proxy to say: whoever it lets through sees everything the gateway knows.

**What is measured and what is not.** Behind a gateway, every property that the model's `simulate` or a command would
change is a *reading*, and is unknown until something reports it. The view says "No data" or "—" and never shows the
demo's starting value in its place. What is not a reading, such as a tank's capacity, is as the model says. A total
covers what has been reported so far. A thing that has nothing to report, because every property has its figure in the model and it does not
move (no `speed`, `stands`, `route` or `silent`), is as the model says from the start: a marked area counts who is in it at once.

**Restarts.** With `--data` (or `LINDWORM_DATA`), reports are written to one file a day,
`{model}-2026-01-31.jsonl`, and read again at start-up as far back as `history.keep` reaches. The gateway never
deletes these files; how long to keep them is for whoever runs it to decide. The clock is the local time of the
machine it runs on.

**Another backend.** The gateway is a convenience. Any server that answers `GET snapshot`, `GET stream` (server-sent
events) and `POST commands` as in `src/twin/protocol.ts` can feed a view directly; `GET history` is optional.
A snapshot names under `gone` what the model lists and is no longer there: what it simply leaves out is shown with no
data. `watch` may say for how long the rules have been seeing something; without it a view begins to count when it opens.
`may` may name, by type, the commands that whoever asked may give; without it a view offers them all.

**What-if.** A projection runs the model's formulas forward from the present state, twice, with and without the
changes. It is as good as the formulas are. Behind a gateway, readings nobody has reported are taken from the model's
starting values, and the card names what the figures rest on.

## Put it into a program of your own

`npm run build:core` writes `dist-core/lindworm-core.js`: the model reader, the formulas, the state, the simulation, the
recorder and the whole gateway as one module, with its type declarations. It uses the web's standard `Request`, `Response`
and `fetch` and nothing of Node, so it runs in Node, Deno, Bun or a worker. `mqtt` is the one package it may ask for, and
only when a source is of that kind or of `homeassistant`.

```js
import { createApi, createGateway, createHandler, parseCors, readModel } from './lindworm-core.js'

const { model, problems } = readModel(JSON.parse(await Deno.readTextFile('plant.json')))
if (!model) throw new Error(problems.join('\n'))
const gateway = createGateway({ model })
const twins = new Map([[model.id, createApi(() => gateway)]])
const handler = createHandler({ api: null, twins, cors: parseCors('*') })
Deno.serve((request, info) => handler(request, { address: info.remoteAddr.hostname }))
```

`address` is who is asking: without it, telemetry is taken only with a token. It has been run in Node 22.24, Deno 2.9.10 and
Bun 1.5.0, each with an MQTT broker behind it. In a runtime that ends a program between requests, such as most hosted
workers, a gateway forgets what it was told; it needs one that stays up.

## What a model cannot do

- Find a way round walls: what has a `speed` walks straight to where it stands, or along a route the file draws.
- Bring its own panels. A business that needs a card, a chart or a scene of its own is a domain in code: an object
  that implements `Domain` (`src/domain/types.ts`) with a line in `src/domains/index.ts`, as the warehouse does.
- Show two storeys side by side: one is shown, or the whole building from outside.
