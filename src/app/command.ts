import { domain, type CommandAnswer } from '../domain'
import { useStore } from '../store/useStore'
import { has } from './config'

/** Why a command would not leave the view now; null when it would. */
const refused = () => (!has('actions') ? 'forbidden' : useStore.getState().replay ? 'invalid_state' : null)

/**
 * The one way an operator command leaves the view, whether it came from a button, a host page or an assistant. A view
 * set up read-only sends nothing, and neither does one that shows the past: what it shows is not what would be acted on.
 */
export function sendCommand(command: unknown): Promise<CommandAnswer> {
  const reason = refused()
  return reason ? Promise.resolve({ ok: false, reason }) : domain().runtime.command(command)
}

/** Whether to offer what an operator can do: not in a read-only view, and not in a replay. */
export const useCanAct = () => useStore((s) => !s.replay) && has('actions')
