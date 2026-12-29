# Models: a twin described by a file

WareTrack shows a business through a *domain*. The warehouse is a domain written in code. Every other business can
be described by a **model file**: JSON that says which places there are, what kinds of things stand in them, what is
known of each, how they look, what may be done to them and what to watch for. The scene, the lists, the detail
cards, the KPI cards, the alerts, search, replay, what-if, the host API and the assistant's tools are all worked out
from that file. Showing another business is writing another file, not another program.

Two models come with the build, both invented: `factory` (two halls and a utilities yard) and `microgrid` (a
campus's solar field, wind turbines, batteries, grid connection and consumers). They are in
`src/domains/model/models/` and are the best place to copy from.

- [Show one](#show-one)
- [A first model](#a-first-model)
- [What a model says](#what-a-model-says)
- [Formulas](#formulas)
- [Connect it to real systems](#connect-it-to-real-systems)
- [What a model cannot do](#what-a-model-cannot-do)

## Show one

```
http://localhost:5173/?domain=factory
http://localhost:5173/?domain=microgrid
```

A deployment names its own in `waretrack.config.json`:

```json
{ "domain": "model", "model": "./plant.json", "brand": { "name": "Acme Plant" } }
```

`model` is the name of a built-in model, the address of a file (relative to the page) or the model itself. A link can
choose among the built-in models (`?domain=factory`, or `?domain=model&model=factory`), and only where the deployment
names none; it can never give an address to load a model from.

A file with anything wrong in it is not shown at all: the page lists every problem with where it stands, such as
`types.pump.simulate.level: pump has no property "inflw"`. Misspelt settings, formulas that do not read, and names that
refer to nothing are all found when the file is read. `public/waretrack.model.schema.json` gives an editor completion
and checks while typing.

## A first model

Two pumps that fill a tank, complete and usable as it stands:

```json
{
  "$schema": "./waretrack.model.schema.json",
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
| `clock` | The demo's: `start`, minutes since midnight, and `rate`, minutes that pass in a second |
| `places` | The ground of each place, its buildings (`structures`), marked floor (`zones`), home `view`, and what its plate says: one figure from 0 to 100 (`measure`) and a `line` |
| `types` | The kinds of things; see below |
| `entities` | The things themselves: type, place, position, and what is particular to one (`properties`). `repeat` lays out a row or a grid of them, `{n}` in the id counting |
| `routes` | Paths that things with a `speed` follow, with `stops` |
| `flows` | What runs from one place to another without being a thing: power in a cable, water in a pipe. Drawn moving, as fast and in the direction of its `value` |
| `kpis` | The cards at the top. `better` says which way is good; `project` puts the figure into a what-if |
| `rules` | What to raise an alert for, how long it has to hold (`for`), and what ends it (`until`) |
| `levers`, `horizons` | What a what-if can change, and how many minutes ahead it can look |
| `messages` | The model's own words in other languages, keyed by the words as written in the file |

A type has:

| Field | Meaning |
| --- | --- |
| `label`, `plural`, `icon` | What it is called. Icons go by the names in `src/domains/model/panels/icons.ts` |
| `size` | The box round it: what is picked, framed and labelled |
| `parts` | Its body: boxes, cylinders, cones and spheres. A part can take the colour of the state (`status`), turn (`spin`), fill (`level`), move (`slide`), tilt (`lean`) or be there only at times (`when`), each by a formula |
| `properties` | What is known of it: number, text, flag, or a reference to another thing. `min` and `max` draw a bar, `chart` draws its recent past, `forecast` says when it will reach a value at its present pace |
| `status` | A formula that gives the name of one of its `states`, each with a label and a tone |
| `line`, `list`, `zoom` | The second line of its name pill, the columns of its list (or `false` for no list), how close the camera goes |
| `commands` | What an operator can do: when it is allowed, and what it sets in the demo |
| `simulate` | The demo's part: what becomes of each property in a step |
| `speed` | Metres a minute along its route |
| `silent` | Minutes without a report after which its state reads “No data” and an alert says how long nothing has been heard of it |

A model holds at most 5,000 things. Things of one type are drawn together, one draw call per part and not per thing.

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
| Names | A property of the thing itself; `supplier.pressure`, a property of the thing its `ref` property names; `id`, `place`, `moving`; `clock`, minutes since midnight; `dt`, the minutes of a step |
| Functions | `min max clamp abs round floor ceil sqrt pow exp sin cos` (of degrees), `approach(value, target, most)`, `ramp(value, from, to)` |
| Over many things | `sum('pump.flow')`, `avg`, `highest`, `lowest`, `count('pump')`, `count('pump', 'running')` by state. They take in the place they are asked for; `total('pump.flow')` always takes in everything |
| Chance | `rand()`, from 0 to 1; `chance(0.1)`, true about once in ten minutes, whatever the step |
| What-if | `lever('demand')` |

In texts, a formula stands in braces: `{id} is at {temperature | 1} °C`. After the bar comes the number of decimals.

What is missing counts as nothing in arithmetic: an unknown property is 0 in a sum, and a division by zero is 0.
Comparisons with something unknown are false, except `==` and `!=`. **Write `on == false`, not `!on`,** for a flag that
a real system reports: before the first report `on` is unknown, `!on` would hold, and a card would offer to start a
machine nobody has heard from.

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
| `connectors` | APIs asked for JSON every so many seconds (`every`, 10 by default) |
| `mappings` | Mappings by name, for systems that send their own JSON: `POST /telemetry?mapping=name` |
| `commands` | Where an operator's command is posted, as `{ model, entity, type, command }`. Its HTTP status is the answer. Without it every command is refused, because nothing could carry it out |
| `history` | Minutes between two moments kept, and minutes they reach back (a day by default) |
| `simulate` | Whether the model's own formulas run it. On by default only when nothing is connected; `/health` and the log say so |

`$NAME` in a header is read from the environment, so no key stands in the file.

**A mapping** says where in a foreign message each thing's id, position and figures are. Paths go down with dots.
`items` leads to the list (an object's values count as one, its keys as `$key`); `type` and `place` are fixed or read
from a path; `pose` gives the paths of `x` and `z` and turns their unit into metres (`scale`, `offset`, `flipZ`); a
property can be scaled, shifted or translated from codes (`names`). `src/twin/mapping.ts` has every field.

**Sending reports.** A system, or a bridge from MQTT, OPC UA or Modbus, posts what it knows, one report or a list:

```bash
curl -X POST http://localhost:8787/api/v2/waterworks/telemetry \
  -H 'Content-Type: application/json' -H "Authorization: Bearer $WARETRACK_INGEST_TOKEN" \
  -d '[{ "id": "P-1", "properties": { "flow": 38.2, "on": true } }]'
```

A report says only what it knows: what it leaves out stays as it was. It can also carry a `pose` (`x`, `z`,
`heading`) and `at`, when it was measured. A thing the model does not list appears if the report says its `type`.
`{ "type": "gone", "id": … }` takes one away, and `{ "type": "event", "event": { "text": … } }` writes a line in the
activity feed. The answer says how many reports were taken and what was wrong with the others. The gateway itself
speaks HTTP and JSON only; other protocols need a bridge, such as Node-RED or Telegraf, that posts to it.

Without `WARETRACK_INGEST_TOKEN` only programs on the same machine may send reports. Whoever can reach the gateway can
read it and send commands; see [SECURITY.md](../SECURITY.md).

**What is measured and what is not.** Behind a gateway, every property that the model's `simulate` or a command would
change is a *reading*, and is unknown until something reports it. The view says "No data" or "—" and never shows the
demo's starting value in its place. What is not a reading, such as a tank's capacity, is as the model says. A total
covers what has been reported so far.

**Restarts.** With `--data` (or `WARETRACK_DATA`), reports are written to one file a day,
`{model}-2026-01-31.jsonl`, and read again at start-up as far back as `history.keep` reaches. The gateway never
deletes these files; how long to keep them is for whoever runs it to decide. The clock is the local time of the
machine it runs on.

**Another backend.** The gateway is a convenience. Any server that answers `GET snapshot`, `GET stream` (server-sent
events) and `POST commands` as in `src/twin/protocol.ts` can feed a view directly; `GET history` is optional.
A snapshot names under `gone` what the model lists and is no longer there: what it simply leaves out is shown with no
data.

**What-if.** A projection runs the model's formulas forward from the present state, twice, with and without the
changes. It is as good as the formulas are. Behind a gateway, readings nobody has reported are taken from the model's
starting values, and the card names what the figures rest on.

## What a model cannot do

- Load 3D files. Bodies are put together from simple solids.
- Show the inside of a building separately from its outside. Walls can be left low or drawn as glass.
- Bring its own panels. A business that needs a card, a chart or a scene of its own is a domain in code: an object
  that implements `Domain` (`src/domain/types.ts`) with a line in `src/domains/index.ts`, as the warehouse does.
- Place things by latitude and longitude, or in more than one level above another. `y` lifts a thing off the ground,
  but the camera's plan is one floor.
