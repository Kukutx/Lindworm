/**
 * A callback ref for the element that holds a card's rows and its action row
 * (`.card-foot`, pinned at the foot of the scroller), or a list's rows. It marks
 * the scroller, its parent, `data-more` while the rows run on below what it shows,
 * so that the action row casts a shadow over the rows it covers (index.css); a card
 * or a list without one shows that shadow at its own foot (`.card-end`), and a list
 * keeps the row the keyboard reaches clear of it (`.fade-more`). Checked as it scrolls and as
 * either changes size. The scroller must be positioned; the mark is its own, so
 * cards that take turns never share it.
 */
export function markRunsOn(rows: HTMLElement | null) {
  const scroller = rows?.parentElement
  if (!rows || !scroller) return
  const mark = () => {
    // Rows, not the scroller's end: under a card without an action row the scroller's bottom padding
    // is empty, and an action row's own padding already covers it (its negative margin, index.css).
    const below = rows.offsetTop + rows.offsetHeight - scroller.scrollTop - scroller.clientHeight
    scroller.toggleAttribute('data-more', below > 1)
  }
  const watch = new ResizeObserver(mark)
  watch.observe(rows)
  watch.observe(scroller)
  scroller.addEventListener('scroll', mark, { passive: true })
  return () => {
    watch.disconnect()
    scroller.removeEventListener('scroll', mark)
    scroller.removeAttribute('data-more')
  }
}
