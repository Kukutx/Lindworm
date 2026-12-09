import { motion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'
import { PHONE_PEEK, PHONE_SHEET } from '../../app/layout'
import { SITES } from '../../data/sites'
import { usePhone } from '../../hooks/usePhone'
import { t } from '../../i18n'
import { useLang, useStore } from '../../store/useStore'

/**
 * Says where you are while inside a building, and takes you back out. On a
 * phone it sits above the bottom sheet, beside the camera controls.
 */
export function InsideBanner() {
  useLang()
  const inside = useStore((s) => s.inside)
  const exit = useStore((s) => s.exitSite)
  const sheet = useStore((s) => s.sheet)
  const phone = usePhone()
  if (!inside) return null
  const site = SITES[inside]
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute bottom-[157px] left-[31px] z-10 flex h-[38px] items-center gap-[9px] !rounded-[12px] pr-[13px] pl-[5px] @max-[1339px]:hidden @max-[600px]:flex @max-[600px]:h-[52px] @max-[600px]:max-w-[calc(100%-72px)] @max-[600px]:!rounded-[14px] @max-[600px]:pl-[4px] @max-[600px]:transition-[bottom] @max-[600px]:duration-300"
      style={phone ? { left: 8, bottom: sheet ? `calc(${PHONE_SHEET * 100}% + 10px)` : PHONE_PEEK + 10 } : undefined}
    >
      <button className="flex h-[28px] shrink-0 items-center gap-[6px] rounded-[8px] bg-brand px-[10px] text-[11.5px] font-semibold text-white transition-colors hover:bg-brand-600 @max-[600px]:h-[44px] @max-[600px]:rounded-[11px] @max-[600px]:px-[12px] @max-[600px]:text-[12.5px]" onClick={exit}>
        <ArrowLeft size={13} strokeWidth={2.5} />
        {t('Back to the yard')}
      </button>
      {phone ? (
        // Two short lines rather than one long one, so the name fits beside the button.
        <span className="flex min-w-0 flex-col gap-[3px] leading-none">
          <span className="text-[10.5px] font-semibold tracking-[0.04em] text-mute uppercase">{t('Inside')}</span>
          <span className="truncate text-[12.5px] font-semibold text-ink">{site.name}</span>
        </span>
      ) : (
        <>
          <span className="grid h-[20px] shrink-0 place-items-center rounded-[6px] px-[6px] text-[9.5px] font-bold text-white" style={{ background: site.accent }}>
            {site.id}
          </span>
          <span className="truncate text-[12px] font-semibold text-ink">{t('Inside · {site}', { site: site.name })}</span>
        </>
      )}
    </motion.div>
  )
}
