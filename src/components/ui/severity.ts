import type { Severity } from '../../domain'
import { t } from '../../i18n'

/** `color` marks the dot; `ink` is the same tone dark enough to read as text in the theme. */
export const SEVERITY: Record<Severity, { color: string; ink: string; label: () => string }> = {
  critical: { color: '#e04848', ink: 'var(--color-bad-ink)', label: () => t('Critical') },
  warning: { color: '#e08a1e', ink: 'var(--color-warn-ink)', label: () => t('Warning') },
  info: { color: '#6f7890', ink: 'var(--color-mute)', label: () => t('Notice') },
}
