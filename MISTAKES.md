# Mistakes and what to do instead

- 2026-12-10 (round 7): a lane ran `git stash` / `pop` in its worktree to compare lint counts while another lane
  worked in a worktree of the same repository. The stash list is shared by every worktree, so a `pop` can apply
  another lane's entry (nothing was lost this time; the coordinator caught it). Instead: never stash in a
  worktree; set work aside by committing on the branch, and run old code in a detached worktree of your own.
- 2026-12-10: a desktop card's "more below" fade stayed on even when the card fitted or was scrolled to its
  end (64ce998, found by the focused code review; the scroller's padding was counted twice). The browser
  check had looked only where the fade must show (the phone sheet), and the unit test was built on the
  same assumed geometry. Instead: for anything that switches on and off (a fade, a highlight, a badge),
  check in the browser a case where it must show and one where it must not, and take the numbers a test
  rests on from the real page.
- 2026-12-10 (round 6, found by the code reviews before release): opening a timeline visit's details
  swapped its row's wrapper, so React remounted the bars and keyboard focus fell to the page; a 60vw cap
  for site pills also cut the units and state off the hall's rack pill; and a fix checked on a pill placed
  in the middle of the screen hid that it ran off the edge at a real rack. Markup tests and the centred
  placement all passed. Instead: check focus in a browser (`document.activeElement` after each key and
  click), and measure overlays on the real element at real anchor positions, the screen's edges included.
- 2026-12-11: helpers outlived their rounds. A server started for round 3 with nohup (port 48178) and
  round 4's vite (48190) were never stopped; eleven `until grep ...` wait loops, waiting for lines from runs
  that had ended (round 5, finished reviews), waited up to a day; seven `tail -F` from expired watches went
  on following dead logs. They held ports and showed as 29 tasks in the owner's session. Instead: give every
  wait loop an end (a time limit, and the run's exit as well as its success line); start servers as tracked
  background tasks, not with nohup or `&`; and when a round or a review ends, stop every server and watcher
  it started, checked by listing the processes that still point at its folders.
- 2026-12-11 (round 9): to undo a mutation probe a lane ran `git checkout <file>`, which also threw away that file's
  uncommitted change (a timeout line just added; put back at once, nothing lost). Instead: commit the change before
  probing, then undo the probe with `git checkout <file>` or `git diff | git apply -R` against that commit.
- 2026-12-29 (rename to Lindworm): a commit went out and its review comment was answered "fixed, with a test" while that
  test still failed (ee3e2fb, put right in 35c1ed3). Test, commit, push and reply stood in one chain of commands whose
  output was cut by a pipe, so the failure did not stop it. Instead: run the test as a call of its own, read its
  result, and only then commit, push and answer.
- 2026-12-29 (PR 21): outlines were built on three's `BatchedMesh` and called "one draw call" from a run in Chromium only; in
  Firefox it was a call for each outline and a warning, which its browser check caught (498cfba). Instead: before resting a
  design on a WebGL extension, look up which browsers have it, and run a new scene in all three engines before the push.
- 2026-12-30: Italian was merged while two status labels in the warehouse overran their coloured box; nobody saw it until every
  example was opened in Italian (PR 31). Instead: after adding a language or a longer
  word, open every example in it, and measure each label's text against its box.
