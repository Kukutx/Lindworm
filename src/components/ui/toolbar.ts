/** The desktop camera controls, in px: a button, the rule between groups, the gap between items, the card's padding. */
export const TOOL = { button: 31, rule: 7, gap: 1, pad: 6 }

/**
 * How many tools, taken in order, the column shows in `room` px of height;
 * `groups` are the sizes of its groups, which rules divide. All of them when
 * they fit; otherwise as many as fit with, after a rule, a last button that
 * opens the rest. Zoom in and out stay whatever the room.
 */
export function toolsThatFit(groups: number[], room: number): number {
  const total = groups.reduce((sum, size) => sum + size, 0)
  const height = (shown: number, more: boolean) => {
    let items = 0
    let px = TOOL.pad
    let left = shown
    for (const size of groups) {
      if (left <= 0) break
      const take = Math.min(size, left)
      if (items) {
        px += TOOL.rule
        items++
      }
      px += take * TOOL.button
      items += take
      left -= take
    }
    if (more) {
      px += TOOL.rule + TOOL.button
      items += 2
    }
    return px + TOOL.gap * Math.max(0, items - 1)
  }
  if (total <= 2 || height(total, false) <= room) return total
  let shown = total - 1
  while (shown > 2 && height(shown, true) > room) shown--
  return shown
}
