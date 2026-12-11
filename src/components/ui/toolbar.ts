/** The desktop camera controls, in px: a button, the rule between groups, the gap between items, the card's padding. */
export const TOOL = { button: 31, rule: 7, gap: 1, pad: 6 }
/** A button's height on a touch screen given the desktop layout (`touch:` in index.css). */
export const TOUCH_BUTTON = 44

/**
 * The column's height in px showing the first `shown` tools of `groups` (the sizes of its groups, which rules
 * divide), each `button` tall, and with `more`, after a rule, a last button that opens the rest.
 */
export function toolsHeight(groups: number[], shown: number, more = false, button = TOOL.button) {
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
    px += take * button
    items += take
    left -= take
  }
  if (more) {
    px += TOOL.rule + button
    items += 2
  }
  return px + TOOL.gap * Math.max(0, items - 1)
}

/**
 * How many tools, taken in order, the column shows in `room` px of height;
 * `groups` are the sizes of its groups, which rules divide, and `button` each
 * button's height. All of them when they fit; otherwise as many as fit with,
 * after a rule, a last button that opens the rest. Zoom in and out stay
 * whatever the room.
 */
export function toolsThatFit(groups: number[], room: number, button = TOOL.button): number {
  const total = groups.reduce((sum, size) => sum + size, 0)
  if (total <= 2 || toolsHeight(groups, total, false, button) <= room) return total
  let shown = total - 1
  while (shown > 2 && toolsHeight(groups, shown, true, button) > room) shown--
  return shown
}

/**
 * A tool's name without the key hint its tooltip ends with ("Switch to
 * isometric (P)", or "（P）" in Chinese): a menu shows the key at the right.
 */
export const withoutKey = (name: string) => name.replace(/\s*[(（][^()（）]*[)）]\s*$/u, '')

/** The phone's camera controls, in px: three 44 px buttons in a column with a rule and padding, or in a row. */
export const PHONE_TOOLS = { column: 146, row: 48 }

/**
 * How the phone's camera controls stand in `room` px of height between the
 * panels at the top and the sheet: in their column, in a row where the column
 * does not fit, or not at all (a pinch zooms).
 */
export const phoneToolsFit = (room: number): 'column' | 'row' | 'none' => (room >= PHONE_TOOLS.column ? 'column' : room >= PHONE_TOOLS.row ? 'row' : 'none')
