import { describe, expect, it } from 'vitest'
import { habitOf, written, type Past } from '../../server/habits'
import { expectedAt, readUsual, usualAt, weekdayOf, WEEK_HOURS, type Habit } from './usual'
import bologna from '../../public/usual/bologna.json'

const HOUR = 3_600_000
const flat = (over: Partial<Habit> = {}): Habit => ({ hours: Array.from({ length: WEEK_HOURS }, (_, i) => i), within: [1, 2], range: [0, 167], ...over })

describe('what is usual', () => {
  it('counts the days from Monday and goes from hour to hour, over the end of the week too', () => {
    expect(['2026-12-28', '2026-12-31', '2027-01-03'].map(weekdayOf)).toEqual([0, 3, 6])
    expect(usualAt(flat(), 0, 90)).toBe(1.5)
    expect(usualAt(flat(), 3, 0)).toBe(72)
    expect(usualAt(flat(), 6, 23 * 60 + 30), 'half way from Sunday 23:00 to Monday 0:00').toBe(83.5)
    expect(usualAt(flat(), 6, 25 * 60)).toBe(1)
  })

  it('goes on from what is now as it usually does, and not past what it has ever been', () => {
    expect(expectedAt(flat(), 0, 60, 50, 120)).toBe(52)
    expect(expectedAt(flat(), 0, 60, 166.5, 120)).toBe(167)
    expect(expectedAt(flat(), 6, 23 * 60, 20, 60), 'down by 167 at the end of the week').toBe(0)
    expect(expectedAt(flat({ range: [0, 40] }), 0, 60, 50, 60), 'where it is now is possible').toBe(50)
  })

  it('refuses a file that is not whole', () => {
    expect(() => readUsual({ things: {} })).toThrow('npm run usual')
    expect(() => readUsual({ version: 1, things: { A: { free: { ...flat(), hours: [1] } } } })).toThrow('"free" of "A"')
    expect(() => readUsual({ version: 1, things: { A: { free: { ...flat(), hours: flat().hours.map(() => null) } } } })).toThrow()
    expect([...readUsual({ version: 1, things: { A: { free: flat() } } }).keys()]).toEqual(['A.free'])
  })

  it("is there for Bologna's three car parks", () => {
    const usual = readUsual(bologna)
    expect([...usual.keys()]).toEqual(['Autostazione.free', 'Riva Reno.free', 'VIII Agosto.free'])
    // Emptier at night than at noon on a working day, as car parks of a centre are.
    for (const habit of usual.values()) expect(usualAt(habit, 1, 4 * 60)).toBeGreaterThan(usualAt(habit, 1, 12 * 60) + 40)
  })
})

describe('learning it from records', () => {
  /** Readings every half hour, 9 minutes past, for so many weeks from a Monday on. */
  const records = (weeks: number, value: (hour: number, week: number) => number): Past[] =>
    Array.from({ length: weeks * WEEK_HOURS * 2 }, (_, i) => {
      const t = Date.UTC(2025, 0, 6) + i * (HOUR / 2) + 9 * 60_000
      return { id: 'A', at: `${new Date(t).toISOString().slice(0, 16)}:00+00:00`, value: value(Math.floor(i / 2) % WEEK_HOURS, Math.floor(i / 2 / WEEK_HOURS)) }
    })

  it('finds the hours of the week, whatever the level, and says how far off it was', () => {
    // A week that goes up and down by the hour of the day, at a level that is another each week.
    const found = habitOf(records(70, (hour, week) => 100 + (hour % 24) * 4 + (week % 5)))
    if ('problem' in found) throw new Error(found.problem)
    expect(found.habit.hours.slice(0, 4)).toEqual([102, 106, 110, 114])
    expect(found.habit.within).toHaveLength(4)
    expect(found.tried[0].off).toBeLessThan(0.5)
    expect(found.tried[0].still).toBeGreaterThan(3)
  })

  it("leaves a counter's faults out, and says where there is too little", () => {
    const some = records(70, () => 50)
    some[some.length - 40].value = -5398
    const found = habitOf(some, 0)
    if ('problem' in found) throw new Error(found.problem)
    expect(found.habit.range).toEqual([50, 50])
    expect(habitOf(records(10, () => 1))).toEqual({ problem: expect.stringContaining('fewer than 4') })
    expect(habitOf([])).toEqual({ problem: 'no readings' })
  })

  it('writes a file that reads back the same', () => {
    const file = { version: 1 as const, credit: 'Somebody, CC BY 4.0', things: { 'A 1': { free: flat({ range: [-1.5, 167] }) } } }
    expect(JSON.parse(written(file))).toEqual(file)
    expect(written(file).split('\n').length).toBeLessThan(16)
  })
})
