import { describe, expect, it } from 'vitest'
import { unprojectOf } from './crs'

/** Metres between two positions near each other. */
const apart = ([a, b]: number[], [c, d]: number[]) => Math.hypot((a - c) * 111_320, (b - d) * 111_320 * Math.cos((a * Math.PI) / 180))

describe('unprojectOf', () => {
  it('puts known towers where they stand', () => {
    // The Westertoren in Amsterdam and the Martinitoren in Groningen, on the Dutch grid; the CN Tower on that of UTM.
    expect(apart(unprojectOf('EPSG:28992')!(120700.723, 487525.501), [52.37453253, 4.88352559])).toBeLessThan(0.5)
    expect(apart(unprojectOf('https://www.opengis.net/def/crs/EPSG/0/7415')!(233883.131, 582065.167), [53.21938317, 6.56820053])).toBeLessThan(0.5)
    expect(apart(unprojectOf('urn:ogc:def:crs:EPSG::32617')!(630084, 4833438), [43.642567, -79.387139])).toBeLessThan(1)
  })
  it('keeps to the middle of a zone, to the equator and to the scale of the grid', () => {
    const utm = unprojectOf('EPSG:25832')!
    expect(utm(500000, 0)).toEqual([0, 9])
    expect(utm(500000, 4_983_000)[1]).toBeCloseTo(9, 12)
    const [a, b] = [utm(500000, 4_983_000), utm(500000, 4_984_000)]
    // A degree of latitude is 111,128 m long at 45 degrees north.
    expect((b[0] - a[0]) * 111_128 * 0.9996).toBeCloseTo(1000, 0)
    expect(unprojectOf('EPSG:32732')!(500000, 1e7)[0]).toBeCloseTo(0, 9)
    expect(unprojectOf('EPSG:7791')!(690000, 4_929_000)).toEqual(utm(690000, 4_929_000))
  })
  it('knows degrees, a system with one for the height beside it, and says so of one it does not know', () => {
    expect(unprojectOf('urn:ogc:def:crs:OGC:1.3:CRS84')!(11.3, 44.5)).toEqual([44.5, 11.3])
    expect(unprojectOf('urn:ogc:def:crs,crs:EPSG::25833,crs:EPSG::7837')!(500000, 0)).toEqual([0, 15])
    expect(unprojectOf('EPSG:2056')).toBeUndefined()
    expect(unprojectOf('')).toBeUndefined()
  })
})
