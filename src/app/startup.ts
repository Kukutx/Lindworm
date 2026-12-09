/**
 * Waits for start-up, and for whatever else the first paint should have, then
 * lets the view mount. A start-up that fails is reported, and the view is shown
 * all the same with what was set up by then: a blank page tells nobody anything.
 */
export function whenReady(booted: Promise<unknown>, ...waits: Promise<unknown>[]): Promise<void> {
  const reported = booted.catch((error: unknown) => console.error('[waretrack] start-up did not finish; showing the view with what was set up', error))
  // The others are only worth waiting for; none of them is a reason not to show anything.
  return Promise.all([reported, ...waits.map((wait) => wait.catch(() => {}))]).then(() => undefined)
}
