import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { besideSideCss, sideStripRight } from '../../app/layout'
import { useSideSheet } from '../../hooks/usePhone'
import { t } from '../../i18n'
import { useStore, type Toast } from '../../store/useStore'
import { AnimatePresence, motion } from './motion'

const TONE: Record<Toast['tone'], { color: string; Icon: typeof Info }> = {
  red: { color: '#d93636', Icon: CircleAlert },
  amber: { color: '#d07a12', Icon: CircleAlert },
  green: { color: '#1c9a4e', Icon: CircleCheck },
  blue: { color: '#2f5cea', Icon: Info },
}

/** Short-lived messages: a refused command, a saved screenshot. Beside a side sheet, over the map left of it, as the KPI strip. */
export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  const side = useSideSheet()
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-[76px] z-40 flex flex-col items-center gap-[7px] phone:top-[64px] phone:px-[8px]"
      style={side ? { right: besideSideCss(sideStripRight() - 8) } : undefined}
      role="status"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const { color, Icon } = TONE[toast.tone]
          return (
            // It leaves its room as it goes, and those under it move up.
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97, height: 0, marginBottom: -7 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-full"
            >
              <div className="card pointer-events-auto flex h-[36px] max-w-[440px] items-center gap-[9px] !rounded-[12px] pr-[6px] pl-[11px] shadow-pop phone:h-[44px] phone:max-w-full phone:pr-[2px]">
                <Icon size={15} strokeWidth={2.3} style={{ color }} className="shrink-0" />
                <span className="truncate text-[12px] font-medium text-ink phone:text-[12.5px]">{toast.text}</span>
                <button className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-mute hover:bg-tile hover:text-ink phone:h-[40px] phone:w-[40px] phone:rounded-[10px] touch:h-[40px] touch:w-[40px] touch:rounded-[10px]" onClick={() => dismiss(toast.id)} aria-label={t('Dismiss')}>
                  <X size={12} strokeWidth={2.4} />
                </button>
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
