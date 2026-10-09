import { motion } from 'framer-motion'
import { ArrowUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { SITE_ORDER } from '../../data/sites'
import { t } from '../../i18n'
import { fmtInt, siteStats } from '../../sim/view'
import { useStore, useTick } from '../../store/useStore'
import { ClockGlyph, CubeGlyph, TruckGlyph } from './icons'

function Kpi({ icon, label, value, delta, sub, index }: { icon: ReactNode; label: string; value: string; delta: string; sub: string; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.15 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto flex h-[69px] w-[212px] items-center gap-[11px] px-[12px]"
    >
      <span className="grid h-[40px] w-[40px] shrink-0 place-items-center rounded-[11px] bg-brand-50">{icon}</span>
      <span className="min-w-0 leading-none">
        <span className="block text-[11.5px] font-medium text-ink-2">{label}</span>
        <span className="mt-[5px] flex items-center gap-[8px]">
          <span className="tnum text-[21px] font-bold tracking-[-0.02em] text-ink">{value}</span>
          <span className="flex items-center gap-[4px]">
            <span className="grid h-[15px] w-[15px] place-items-center rounded-full bg-[#dcf5e5] text-[#15803d]">
              <ArrowUp size={10} strokeWidth={3} />
            </span>
            <span className="tnum text-[11px] font-semibold text-[#15803d]">{delta}</span>
          </span>
        </span>
        <span className="tnum mt-[5px] block truncate text-[10.5px] text-mute">{sub}</span>
      </span>
    </motion.div>
  )
}

/** Headline numbers for the active site (or the whole network in overview). */
export function KpiCards() {
  useTick()
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const list = (overview ? SITE_ORDER : [active]).map(siteStats)
  const scope = overview ? t('{n} sites', { n: SITE_ORDER.length }) : active
  const sum = (f: (s: (typeof list)[number]) => number) => list.reduce((a, s) => a + f(s), 0)
  const onTime = sum((s) => s.site.onTime) / list.length

  return (
    <div className="absolute top-[77px] left-[31px] z-10 flex gap-[10px] @max-[1339px]:flex-col @max-[1339px]:gap-[8px]">
      <Kpi index={0} icon={<CubeGlyph />} label={t('Stock on hand')} value={fmtInt(sum((s) => s.site.stock))} delta={`+${sum((s) => s.site.stockDelta)}`} sub={t('pallets · {scope}', { scope })} />
      <Kpi index={1} icon={<TruckGlyph />} label={t('Trucks on site')} value={String(sum((s) => s.onSite))} delta={`+${sum((s) => s.arriving)}`} sub={t('{n} inbound · {scope}', { n: sum((s) => s.arriving), scope })} />
      <Kpi index={2} icon={<ClockGlyph />} label={t('On-time delivery')} value={`${onTime.toFixed(1)}%`} delta={`+${list[0].site.onTimeDelta}%`} sub={t('last 30 days · {scope}', { scope })} />
    </div>
  )
}
