# Mistakes and what to do instead

- 2026-12-10: a desktop card's "more below" fade stayed on even when the card fitted or was scrolled to its
  end (64ce998, found by the focused code review; the scroller's padding was counted twice). The browser
  check had looked only where the fade must show (the phone sheet), and the unit test was built on the
  same assumed geometry. Instead: for anything that switches on and off (a fade, a highlight, a badge),
  check in the browser a case where it must show and one where it must not, and take the numbers a test
  rests on from the real page.
