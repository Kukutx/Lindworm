import { describe, expect, it } from 'vitest'
import { declutter, type Box } from './declutter'

const box = (left: number, top: number, width = 150, height = 50): Box => ({ left, right: left + width, top, bottom: top + height })
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const lifted = (boxes: Box[], lifts: number[]) => boxes.map((b, i) => ({ ...b, top: b.top - lifts[i], bottom: b.bottom - lifts[i] }))

describe('labels that would cover each other', () => {
  it('leaves labels that do not touch where they are', () => {
    expect(declutter([box(0, 0), box(200, 0), box(0, 100)])).toEqual([0, 0, 0])
  })

  it('keeps the lowest on its anchor and lifts the one above it clear', () => {
    // The network overview at 1280 x 720: Eastport over Northgate, Southfield against Riverside.
    const boxes = [box(724, 248, 152, 49), box(587, 165, 152, 49), box(462, 196, 156, 49), box(555, 283, 171, 49), box(545, 414, 173, 49)]
    const lifts = declutter(boxes)
    const after = lifted(boxes, lifts)
    for (let i = 0; i < after.length; i++) for (let j = i + 1; j < after.length; j++) expect(overlap(after[i], after[j]), `${i} and ${j}`).toBe(false)
    // Only ever upwards, and the nearest one (lowest) not at all.
    expect(lifts.every((lift) => lift >= 0)).toBe(true)
    expect(lifts[4]).toBe(0)
  })

  it('moves the upper of two overlapping labels, never the lower one', () => {
    const [lower, upper] = declutter([box(0, 100), box(40, 80)])
    expect(lower).toBe(0)
    expect(upper).toBe(130 - 100 + 6)
  })

  it('clears a stack of labels on one spot, each above the last, by the gap', () => {
    const boxes = [box(0, 100), box(10, 95), box(20, 90)]
    const lifts = declutter(boxes, 6)
    const after = lifted(boxes, lifts).sort((a, b) => b.bottom - a.bottom)
    expect(after[0].top - after[1].bottom).toBe(6)
    expect(after[1].top - after[2].bottom).toBe(6)
  })
})
