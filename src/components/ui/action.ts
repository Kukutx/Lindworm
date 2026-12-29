import type { CommandAnswer } from '../../domain'
import { t } from '../../i18n'

/** Why the world's owner said no to an operator action. */
export function rejectText(reason: string): string {
  switch (reason) {
    case 'not_found':
      return t('That is no longer on site')
    case 'invalid_state':
      return t('Not possible right now — its status has changed')
    case 'forbidden':
      return t('You are not allowed to do that here')
    case 'network':
      // No answer the contract knows: no link, no answer in time, or an error status. The command may still have
      // been carried out, and sending it again does no harm (see applyCommand).
      return t('The backend did not confirm this — if nothing changes, try again')
    default:
      return t('The request was not understood')
  }
}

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
export async function perform(action: () => Promise<CommandAnswer>, say: (text: string) => void): Promise<void> {
  try {
    const result = await action()
    if (!result.ok) say(rejectText(result.reason))
  } catch (error) {
    console.error('[waretrack] an operator action failed', error)
    say(t('That did not work — please try again'))
  }
}
