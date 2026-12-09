import { AnimatePresence, motion } from 'framer-motion'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { t } from '../../i18n'
import { useStore, type Toast } from '../../store/useStore'

const TONE: Record<Toast['tone'], { color: string; Icon: typeof Info }> = {
  red: { color: '#d93636', Icon: CircleAlert },
  amber: { color: '#d07a12', Icon: CircleAlert },
  green: { color: '#1c9a4e', Icon: CircleCheck },
  blue: { color: '#2f5cea', Icon: Info },
}

/** Short-lived messages: a refused command, a saved screenshot. */
export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[76px] z-40 flex flex-col items-center gap-[7px] @max-[600px]:top-[64px] @max-[600px]:px-[8px]" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const { color, Icon } = TONE[toast.tone]
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="card pointer-events-auto flex h-[36px] max-w-[440px] items-center gap-[9px] !rounded-[12px] pr-[6px] pl-[11px] shadow-pop @max-[600px]:h-[44px] @max-[600px]:max-w-full @max-[600px]:pr-[2px]"
            >
              <Icon size={15} strokeWidth={2.3} style={{ color }} className="shrink-0" />
              <span className="truncate text-[12px] font-medium text-ink @max-[600px]:text-[12.5px]">{toast.text}</span>
              <button className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md text-mute hover:bg-tile hover:text-ink @max-[600px]:h-[40px] @max-[600px]:w-[40px] @max-[600px]:rounded-[10px]" onClick={() => dismiss(toast.id)} aria-label={t('Dismiss')}>
                <X size={12} strokeWidth={2.4} />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
