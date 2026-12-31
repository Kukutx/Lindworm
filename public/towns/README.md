# Towns

`bologna.json` and the squares in `bologna/` are made with `npm run town` from OpenStreetMap by way of [Overture Maps](https://overturemaps.org), and from the
[building volumes](https://opendata.comune.bologna.it/explore/dataset/c_a944ctc_edifici_pl/) of the Comune di Bologna's technical map, which are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (thinned and joined with the names of the other). The town is cut to the municipality by its [statistical areas](https://opendata.comune.bologna.it/explore/dataset/aree-statistiche/),
and its ground is made of the [heights](https://opendata.comune.bologna.it/explore/dataset/carta-tecnica-comunale-punti-quotati/) and
[contours](https://opendata.comune.bologna.it/explore/dataset/carta-tecnica-comunale-curve-livello-10-metri/) of the same map, all three under the same licence. It is not
under this repository's MIT licence but under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/):
© OpenStreetMap contributors, Overture Maps Foundation, Comune di Bologna. The same holds for the schools, parks, hospitals, stations, car parks
and charging points in `src/domains/model/models/bologna.json`.
