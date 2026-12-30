# People and forklifts in a hall

[简体中文](README.zh-CN.md)

A hall in Lindworm where people and forklifts move as a tracking system reports them: cameras, tags people carry, or anything else that
says where each one is several times a second. Such a system says no more than that. How fast each goes, which way it faces, who is
in which area and who came too close to a moving forklift is worked out here.

The hall and its areas are an example. This has been run with invented positions, and with the two minutes of tracks published with
[warehouse-digital-twin](https://github.com/Erol444/warehouse-digital-twin), whose 36 cameras film a simulated warehouse. It has not been connected to
a tracking system in a real hall.

## Start it

With Node.js 22.12 or later, in the root of the repository:

```bash
npm ci
npm run build
npm run build:api
cp examples/tracking/hall.json examples/tracking/lindworm.config.json dist/
node dist-api/standalone.js --static dist --twin examples/tracking/gateway.json
```

Open <http://localhost:8787/>, and in a second terminal have somebody walk about:

```bash
node examples/tracking/play.mjs
```

## Give it tracks of your own

`play.mjs` also plays a recording at the pace it was made, and passes on a file that is still being written:

```bash
node examples/tracking/play.mjs tracks.json
tail -F run/live.jsonl | node examples/tracking/play.mjs -
```

One line is one moment, with everybody who is seen in it. This is the form warehouse-digital-twin writes:

```json
{ "wall_seconds": 51.0, "tracks": [{ "id": 4, "kind": "person", "xy": [42.7, -38.7], "inferred": false }] }
```

Any other form needs only another `mapping` in `gateway.json`; [docs/MODELS.md](../../docs/MODELS.md#connect-it-to-real-systems) says how.
Three settings there matter for trackers:

- `flipZ`: on the plan z grows towards the viewer; in most tracking systems y grows away from them.
- `forget`: seconds after which somebody the messages no longer name is taken out. In the tracks mentioned above, people were lost for up to six
  seconds and then found again under the same number.
- `within`, in `pose`: how many metres a position may be off, 0.3 unless said.

## What it tells you

| | |
| --- | --- |
| Too close | Less than 2 m between somebody and a moving forklift, from edge to edge. The alert goes once they are 3 m apart or the forklift stands; the line in the feed stays |
| On a forklift | Whose position is on a forklift's own ground drives it, and is in nobody's way |
| Along a walkway | A forklift has been driving on a walkway for three seconds |
| Too many people | More in an area than its `most`, for half a minute |

Areas are coloured by how many people are in them. The last four hours can be replayed (`R`). `hall.json` has the areas and the limits.

A number stands for one person only as long as the system does not lose them: who is lost for long comes back under another.
The figures are as good as the positions. This records what happened and shows it; it is no safety device.
In many countries, following people at work needs an agreement or a permit first.
