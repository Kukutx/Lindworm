/**
 * How start-up went, for whoever looks: the view's notice and an embedding
 * host through `getState().startup`. `config` is `none` when there is no
 * config file, `loaded`, or `unreadable` when there is one that could not be
 * used, in which case the defaults stand in for it. `skipped` lists the
 * extension modules that could not be loaded, as the config names them.
 */
export const startupState: { finished: boolean; config: 'none' | 'loaded' | 'unreadable'; skipped: string[] } = { finished: false, config: 'none', skipped: [] }

/**
 * Sets up, then starts the world whatever happened while setting up: the
 * source the settings name by then (a live deployment's backend, not the
 * demo in its place). The set-up's failure is passed on.
 */
export async function bootInOrder(setUp: () => Promise<void>, refresh: Promise<unknown>, startWorld: () => void): Promise<void> {
  try {
    await setUp()
  } finally {
    await refresh.catch(() => {})
    startWorld()
  }
}

/**
 * Waits for start-up, and for whatever else the first paint should have, then
 * lets the view mount. A start-up that fails is reported, and the view is shown
 * all the same with what was set up by then: a blank page tells nobody anything.
 * Resolves with whether start-up finished.
 */
export function whenReady(booted: Promise<unknown>, ...waits: Promise<unknown>[]): Promise<boolean> {
  const reported = booted.then(
    () => true,
    (error: unknown) => {
      console.error('[waretrack] start-up did not finish; showing the view with what was set up', error)
      return false
    },
  )
  // The others are only worth waiting for; none of them is a reason not to show anything.
  return Promise.all([reported, ...waits.map((wait) => wait.catch(() => {}))]).then(([finished]) => finished)
}
