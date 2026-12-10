/** A label's place on screen, in pixels. */
export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * How far to lift each label so that none covers another. The label lowest on
 * screen (the nearest) stays on its anchor; one that would overlap a label
 * already placed moves up until it clears it by `gap`, so labels only ever move
 * away from the panels along the bottom.
 */
export function declutter(boxes: readonly Box[], gap = 6): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].bottom - boxes[a].bottom)
  const lifts = boxes.map(() => 0)
  const placed: Box[] = []
  for (const i of order) {
    const b = boxes[i]
    let lift = 0
    // Each move raises the label to just above another placed label, so it needs at most one pass per
    // placed label; the cap keeps a mistake here from hanging the frame loop this runs in.
    for (let moved = true, pass = 0; moved && pass <= placed.length; pass++) {
      moved = false
      for (const p of placed) {
        const across = b.left < p.right + gap && p.left < b.right + gap
        const down = b.top - lift < p.bottom + gap && p.top < b.bottom - lift + gap
        if (across && down) {
          lift = b.bottom - p.top + gap
          moved = true
        }
      }
    }
    lifts[i] = lift
    placed.push({ ...b, top: b.top - lift, bottom: b.bottom - lift })
  }
  return lifts
}
