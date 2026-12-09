import { t } from '../../i18n'
import type { CommandResult } from '../../protocol/contract'
import { rejectText } from '../../sim/view'

/**
 * Effect for a "still mounted" flag. React's StrictMode runs an effect, its
 * cleanup and the effect again in development, so the effect sets the flag as
 * well as the cleanup clearing it.
 */
export function mounted(flag: { current: boolean }) {
  flag.current = true
  return () => {
    flag.current = false
  }
}

/**
 * Sends an operator action and says so when it is refused or fails. It always
 * settles, so whatever waits on it (a busy button) is released.
 */
export async function perform(action: () => Promise<CommandResult>, say: (text: string) => void): Promise<void> {
  try {
    const result = await action()
    if (!result.ok) say(rejectText(result.reason))
  } catch (error) {
    console.error('[waretrack] an operator action failed', error)
    say(t('That did not work — please try again'))
  }
}
