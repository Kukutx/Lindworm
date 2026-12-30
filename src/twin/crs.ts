/**
 * Where a survey's coordinates lie on the earth: metres east and north of a grid, as latitude and longitude. Known are the UTM
 * grids of WGS 84, ETRS89 and RDN2008 and the Dutch one, which is what city models are mostly in, and degrees. Good to about a metre,
 * by which the systems themselves differ from one another.
 */
export type Unproject = (x: number, y: number) => [lat: number, lon: number]

const RAD = Math.PI / 180

/** Out of a transverse Mercator grid, by Krüger's series on the GRS 80 ellipsoid: to well below a millimetre within its zone. */
function utm(zone: number, south = false): Unproject {
  const f = 1 / 298.257222101
  const n = f / (2 - f)
  const A = (6378137 / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64)
  const beta = [n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96, n ** 2 / 48 + n ** 3 / 15, (17 * n ** 3) / 480]
  const delta = [2 * n - (2 * n ** 2) / 3 - 2 * n ** 3, (7 * n ** 2) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15]
  return (x, y) => {
    const [xi, eta] = [(y - (south ? 1e7 : 0)) / (0.9996 * A), (x - 5e5) / (0.9996 * A)]
    const [a, b] = beta.reduce(([a, b], k, i) => [a - k * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta), b - k * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta)], [xi, eta])
    const chi = Math.asin(Math.sin(a) / Math.cosh(b))
    return [delta.reduce((lat, k, i) => lat + k * Math.sin(2 * (i + 1) * chi), chi) / RAD, zone * 6 - 183 + Math.atan2(Math.sinh(b), Math.cos(a)) / RAD]
  }
}

/** Out of the Dutch grid (Rijksdriehoek), by the usual polynomials: seconds of arc to powers of the distance from Amersfoort. */
const LAT = [[0, 1, 3235.65389], [2, 0, -32.58297], [0, 2, -0.2475], [2, 1, -0.84978], [0, 3, -0.0655], [2, 2, -0.01709], [1, 0, -0.00738], [4, 0, 0.0053], [2, 3, -0.00039], [4, 1, 0.00033], [1, 1, -0.00012]]
const LON = [[1, 0, 5260.52916], [1, 1, 105.94684], [1, 2, 2.45656], [3, 0, -0.81885], [1, 3, 0.05594], [3, 1, -0.05607], [0, 1, 0.01199], [3, 2, -0.00256], [1, 4, 0.00128], [0, 2, 0.00022], [2, 0, -0.00022], [5, 0, 0.00026]]
const dutch: Unproject = (x, y) => {
  const [dx, dy] = [(x - 155000) / 1e5, (y - 463000) / 1e5]
  const sum = (terms: number[][]) => terms.reduce((s, [p, q, k]) => s + k * dx ** p * dy ** q, 0) / 3600
  return [52.1551744 + sum(LAT), 5.38720621 + sum(LON)]
}
/** Degrees as they are, longitude first. */
export const degrees: Unproject = (lon, lat) => [lat, lon]

/** By the number the EPSG register has for it, those that add a height above some sea level included. */
function known(code: number): Unproject | undefined {
  if (code > 32600 && code <= 32660) return utm(code - 32600)
  if (code > 32700 && code <= 32760) return utm(code - 32700, true)
  if (code >= 25828 && code <= 25838) return utm(code - 25800)
  const more: Record<number, Unproject> = { 28992: dutch, 7415: dutch, 4326: degrees, 4979: degrees, 4258: degrees, 4937: degrees }
  const zones: Record<number, number> = { 5554: 31, 5555: 32, 5556: 33, 5972: 32, 5973: 33, 6707: 32, 6708: 33, 6709: 34, 7791: 32, 7792: 33, 7793: 34 }
  return more[code] ?? (zones[code] === undefined ? undefined : utm(zones[code]))
}

/** The system a name stands for, such as `https://www.opengis.net/def/crs/EPSG/0/7415` or `EPSG:25832`; undefined where it is none of those known. x is east in all of them. */
export function unprojectOf(name: string): Unproject | undefined {
  if (/CRS:?84/i.test(name)) return degrees
  for (const [code] of name.matchAll(/\d{4,5}/g)) {
    const found = known(Number(code))
    if (found) return found
  }
  return undefined
}
