import { describe, expect, it } from 'vitest'
import { clockAt, daylight, momentOf, sunAt, sunWay } from './sun'

const BOLOGNA: [number, number] = [44.4938, 11.3426]
const near = (minutes: number, clock: string) => {
  const [h, m, s] = clock.split(':').map(Number)
  expect(Math.abs(minutes - (h * 60 + m + s / 60))).toBeLessThan(1.5)
}

describe('sunAt', () => {
  // Worked out apart from this program, with the Python package astral, without refraction.
  it.each([
    ['2026-12-21T11:00:00Z', 22.007, 176.862],
    ['2026-06-21T06:30:00Z', 29.034, 84.699],
    ['2027-03-20T16:00:00Z', 14.428, 255.249],
  ])('stands where another program has it at %s', (time, altitude, azimuth) => {
    const sun = sunAt(Date.parse(time), BOLOGNA)
    expect(sun.altitude).toBeCloseTo(altitude, 1)
    expect(sun.azimuth).toBeCloseTo(azimuth, 1)
  })
  it('stands in the north at noon south of the tropics', () => {
    const { azimuth } = sunAt(Date.parse('2026-06-21T02:00:00Z'), [-33.87, 151.21])
    expect(Math.min(azimuth, 360 - azimuth)).toBeLessThan(5)
  })
})

describe('sunWay', () => {
  const round = (v: readonly number[]) => v.map((n) => Math.round(n * 1000) / 1000 + 0)
  it('points to the reader in the south, and to the right in the east', () => {
    expect(round(sunWay({ altitude: 0, azimuth: 180 }))).toEqual([0, 0, 1])
    expect(round(sunWay({ altitude: 0, azimuth: 90 }))).toEqual([1, 0, 0])
    expect(round(sunWay({ altitude: 90, azimuth: 0 }))).toEqual([0, 1, 0])
  })
  it('turns with a plan whose far side does not look north', () => {
    expect(round(sunWay({ altitude: 0, azimuth: 90 }, 90))).toEqual([0, 0, -1])
  })
})

describe('the clocks of a place', () => {
  it('reads and writes its own time, in summer and in winter', () => {
    const winter = { date: '2026-12-21', zone: 'Europe/Rome' }
    const summer = { date: '2026-06-21', zone: 'Europe/Rome' }
    expect(new Date(momentOf(winter, 720, BOLOGNA)).toISOString()).toBe('2026-12-21T11:00:00.000Z')
    expect(new Date(momentOf(summer, 720, BOLOGNA)).toISOString()).toBe('2026-06-21T10:00:00.000Z')
    expect(clockAt(Date.parse('2026-06-21T22:30:00Z'), 'Europe/Rome', BOLOGNA)).toEqual({ date: '2026-06-22', minutes: 30 })
  })
  it('stays right on the day the clocks are changed', () => {
    const day = { date: '2026-03-29', zone: 'Europe/Rome' }
    expect(new Date(momentOf(day, 60, BOLOGNA)).toISOString()).toBe('2026-03-29T00:00:00.000Z')
    expect(new Date(momentOf(day, 240, BOLOGNA)).toISOString()).toBe('2026-03-29T02:00:00.000Z')
  })
  it('goes by the sun where no zone is said', () => {
    expect(clockAt(momentOf({ date: '2026-03-20' }, 600, BOLOGNA), undefined, BOLOGNA)).toEqual({ date: '2026-03-20', minutes: 600 })
  })
  it('knows when the sun comes up and goes down', () => {
    const winter = daylight({ date: '2026-12-21', zone: 'Europe/Rome' }, { at: BOLOGNA })!
    near(winter.rise, '07:48:08')
    near(winter.set, '16:37:15')
    const summer = daylight({ date: '2026-06-21', zone: 'Europe/Rome' }, { at: BOLOGNA })!
    near(summer.rise, '05:30:10')
    near(summer.set, '21:02:43')
  })
  it('knows the days on which it does neither', () => {
    expect(daylight({ date: '2026-06-21' }, { at: [78.2, 15.6] })).toBeNull()
  })
})
