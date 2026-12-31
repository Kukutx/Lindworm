# For a town or a city

What Lindworm does for a municipality today, what it does not, and how to show a town of your own.

`/?domain=bologna` is the example: the whole municipality of Bologna, 140 km² and 62,532 buildings, from open maps and the
city's own survey. Its lists and figures are those of the whole municipality: 173 schools, 284 parks, 19 hospitals, 18 stations, 94 charging points and 53 car parks. **Nothing in it is invented and nothing is simulated.** Three car parks are live: the view reads their free spaces from the city's
[open data](https://opendata.comune.bologna.it/explore/dataset/disponibilita-parcheggi-vigente/), where they are counted every ten minutes. The rest is as
the maps have it, and no internal system of the city's is connected. `/?domain=city` is the other way round: an invented district whose traffic, parking, buses and air
are simulated, for trying what-ifs.

## What is there

| Work | What the view gives |
| --- | --- |
| Urban planning | The town in 3D with its streets, parks and trees. A building of any size can be put anywhere, dragged and turned; the view shows its shadow at any hour of any day, the hours of sun at a point, and how many of them the building takes from the ground around it |
| Public services | Schools, parks, hospitals, stations, car parks and charging points in lists, on the map and in the search. Formulas ask what is where: how far each school is from a park of half a hectare, which it is that has none within 300 m |
| Running the city | The same shell as for any other twin: figures that systems report, alerts, commands, replay and what-if. Existing systems are read by a [gateway](MODELS.md#connect-it-to-real-systems), and open data by the view itself ([Open data](MODELS.md#open-data)) |
| Informing residents | One page that runs in a browser, on a phone too, in Chinese, English and Italian, embedded in the city's own site |

The 300 m and the half hectare are the example's rule and not the program's: they stand in the model file. They follow what
the World Health Organization's Regional Office for Europe suggests for homes
([Urban green spaces: a brief for action](https://www.who.int/europe/publications/i/item/9789289052498)).

## What the figures rest on

- **Heights.** 86% of the 62,532 blocks of the example have the height of their eaves from the city's survey, or from OpenStreetMap where that has none
  ([Carta Tecnica Comunale](https://opendata.comune.bologna.it/explore/dataset/c_a944ctc_edifici_pl/), 1:2000, within 54 cm by its own account). The rest, mostly
  canopies and sheds, are drawn 4 m high. The card of a building says which it is, and the sun card how many are guessed. Open maps alone know far fewer: of
  the same buildings OpenStreetMap has a height or a number of storeys for 15%. So give the town file a survey where there is one.
- **The ground** is that of the city's technical map: 54,976 [heights](https://opendata.comune.bologna.it/explore/dataset/carta-tecnica-comunale-punti-quotati/) and the
  [contours](https://opendata.comune.bologna.it/explore/dataset/carta-tecnica-comunale-curve-livello-10-metri/) of every ten metres, brought to a grid of 50 m. Of one height in ten, left out to test it, half were
  within 0.3 m in the plain and 1.3 m in the hills, and nine in ten within 1.6 m and 4.5 m. A cutting, an embankment or a terrace smaller than the grid is not in it. A building stands on the ground at its middle.
  Hills take the sun as buildings do. Outside the sun study the light makes slopes look steeper than they are, as maps do; no height is drawn larger. Beyond the municipality nobody measured, and the land ends there.
- **Roofs count as flat**, and trees and clouds cast no shadow.
- **The sun** is right to about a hundredth of a degree in this century; the hours are counted every five minutes, from sunrise to sunset
  as geometry has them, without the refraction of the air.
- **What is not on the map is not known.** Of the 50 car parks that are not live only 12 say how many spaces they have, and the list shows which.
- **A school or a park counts** where the map has it as an area with a name: schools, preschools, nurseries and universities, and what OpenStreetMap calls a park, but for one that says it is private.
  11 schools without a name are left out, and so are 70 parks of half a hectare or more; with those, 2 more schools would be near one. Parks beyond the municipality would change it for none. The distance is as the crow
  flies, from the edge of the school's grounds to that of the park.
- **Hospitals, stations, car parks and charging points** are what the map calls so: clinics and care homes are among the hospitals. Of car parks those with a name are listed, without the ones for residents, staff or
  customers only. Stations beyond the municipality are not: one hospital, Villa Serena, has one of those nearer (0.8 km) than the one its card tells of (1.7 km).

This is enough to look at a proposal together. It is no daylight report for a permit.

## What is missing for a municipality's own use

- **Who may see what.** A gateway knows who may give which command, by the name a sign-in proxy gives it
  ([MODELS.md](MODELS.md#who-may-give-which-command)); whoever the proxy lets through sees everything.
- **Calibration.** What-ifs run by the formulas in the model file. None is fitted to a city's records, so a traffic what-if says which
  way a figure moves and not by how much.
- **City models.** CityJSON is read for its outlines and heights ([A town around it](MODELS.md#a-town-around-it)), CityGML once it is turned into that, 3D Tiles not. A town is drawn from outlines and heights: the
  form of a roof is the program's own.
- **Certificates and public procurement**: an accessibility statement, a security audit, support. The interface is checked against WCAG 2.2 AA
  by a program in three browsers; no person has audited it.

## Standards

Context brokers and sensor servers answer in JSON that a mapping reads. `src/twin/publicFeed.test.ts` has one of each: NGSI-LD
(ETSI GS CIM 009, FIWARE) and OGC SensorThings. Neither has been tried against a running city platform. GeoJSON goes in through `npm run town` and `npm run plan`, CityJSON through the first.

## A town of your own

1. Get the maps: buildings, roads, land use and trees as GeoJSON, from [Overture Maps](https://docs.overturemaps.org/getting-data/) or OpenStreetMap, or from the city's own survey or city model.
2. Make the town file with `npm run town` ([A town around it](MODELS.md#a-town-around-it)), in squares (`--tile 500`) where it is more than a quarter.
3. Write a model with `geo` and `surroundings`, and the things that matter in it. `npm run plan` turns areas and points of a map into things.
4. Name whose data it is. Bologna's own data is under CC BY 4.0 and asks to be named. OpenStreetMap's is under the ODbL: a file made of it stays under that licence, and its source is named wherever it is shown. The view
   shows the town file's `credit` in its corner and has no setting to hide it.
