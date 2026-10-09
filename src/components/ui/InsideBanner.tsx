import { motion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'
import { SITES } from '../../data/sites'
import { t } from '../../i18n'
import { useLang, useStore } from '../../store/useStore'

/** Says where you are while inside a building, and takes you back out. */
export function InsideBanner() {
  useLang()
  const inside = useStore((s) => s.inside)
  const exit = useStore((s) => s.exitSite)
  if (!inside) return null
  const site = SITES[inside]
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute bottom-[157px] left-[31px] z-10 flex h-[38px] items-center gap-[9px] !rounded-[12px] pr-[13px] pl-[5px] @max-[1339px]:hidden"
    >
      <button className="flex h-[28px] items-center gap-[6px] rounded-[8px] bg-brand px-[10px] text-[11.5px] font-semibold text-white transition-colors hover:bg-brand-600" onClick={exit}>
        <ArrowLeft size={13} strokeWidth={2.5} />
        {t('Back to the yard')}
      </button>
      <span className="grid h-[20px] place-items-center rounded-[6px] px-[6px] text-[9.5px] font-bold text-white" style={{ background: site.accent }}>
        {site.id}
      </span>
      <span className="text-[12px] font-semibold text-ink">{t('Inside · {site}', { site: site.name })}</span>
    </motion.div>
  )
}
