import { DEMO_USER, config, has } from '../../app/config'
import { domain } from '../../domain'

/** Who is shown as signed in. The demo's invented person is not shown beside figures that are real. */
export function signedIn() {
  const { live, still } = domain().runtime
  return has('account') && !(config.user === DEMO_USER && (live() || still?.())) ? config.user : null
}
