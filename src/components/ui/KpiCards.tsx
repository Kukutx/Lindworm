import { motion } from 'framer-motion'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { domain } from '../../domain'
import { t } from '../../i18n'
import { fmtTime } from '../../i18n/format'
import { besideSideCss, sideStripRight } from '../../app/layout'
import { useMakeWay, useSideSheet } from '../../hooks/usePhone'
import { useStore, useTick } from '../../store/useStore'
import { cx } from './cx'

/**
 * A change the view has seen itself, with when it was measured from. Nothing
 * at all when there is no change. `better` says which way is good and
 * colours it so; stock and trucks go up and down in a normal day, so theirs is left neutral.
 */
export function Change({ by, text, since, better }: { by: number; text: string; since: number; better?: 'more' | 'less' }) {
  if (!by) return null
  const up = by > 0
  const Arrow = up ? ArrowUp : ArrowDown
  const label = t('Change since {time}', { time: fmtTime(since) })
  const tone = !better ? 'neutral' : up === (better === 'more') ? 'good' : 'bad'
  return (
    <span className="flex items-center gap-[4px]" title={label}>
      <span
        aria-hidden
        className={cx(
          'grid h-[15px] w-[15px] place-items-center rounded-full',
          tone === 'neutral' && 'bg-seg text-ink-2',
          tone === 'good' && 'bg-ok-bg text-ok-ink',
          tone === 'bad' && 'bg-bad-bg text-bad-ink',
        )}
      >
        <Arrow size={10} strokeWidth={3} />
      </span>
      <span className={cx('tnum text-[11px] font-semibold', tone === 'neutral' && 'text-ink-2', tone === 'good' && 'text-ok-ink', tone === 'bad' && 'text-bad-ink')}>
        {text}
        <span className="sr-only"> {label}</span>
      </span>
    </span>
  )
}

/**
 * `short` is the label for a phone's narrow card, where the full one would take two lines; beside a side sheet
 * (`compact`), where the strip is short of room, the label keeps to one line.
 */
function Kpi({ icon, label, short, value, change, sub, index, compact = false }: { icon: ReactNode; label: string; short?: string; value: string; change?: ReactNode; sub: string; index: number; compact?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.15 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
      // On a phone: one of three in a strip, the label over the value, no icon, change or second line.
      className="card pointer-events-auto @container flex h-[69px] w-[212px] items-center gap-[11px] px-[12px] phone:h-auto phone:w-auto phone:min-w-0 phone:flex-1 phone:items-stretch phone:!rounded-[14px] phone:px-[9px] phone:py-[8px]"
    >
      <span className="grid h-[40px] w-[40px] shrink-0 place-items-center rounded-[11px] bg-brand-50 phone:hidden">{icon}</span>
      <span className="min-w-0 leading-none phone:flex phone:w-full phone:flex-col phone:justify-between phone:gap-[5px]">
        <span className={cx('block text-[11.5px] font-medium text-ink-2 phone:text-[11px] phone:leading-[1.2]', compact && 'truncate')}>
          {short ? (
            <>
              <span className="@max-[90px]:hidden">{label}</span>
              <span className="hidden @max-[90px]:inline">{short}</span>
            </>
          ) : (
            label
          )}
        </span>
        <span className="mt-[5px] flex items-center gap-[8px] phone:mt-0">
          <span className="tnum text-[21px] font-bold tracking-[-0.02em] text-ink phone:text-[18px] phone:leading-[1.1]">{value}</span>
          <span className="contents phone:hidden">{change}</span>
        </span>
        <span className="tnum mt-[5px] block truncate text-[10.5px] text-mute phone:hidden">{sub}</span>
      </span>
    </motion.div>
  )
}

/**
 * Headline numbers for the active site (or the whole network in overview).
 * The small change beside each is what this view has watched happen over the
 * last hour of the clock, not a figure from anywhere else.
 */
export function KpiCards() {
  useTick()
  const active = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const { places, kpis } = domain()
  const makeWay = useMakeWay('strip')
  // Beside a side sheet: over the map left of it, and of the camera controls standing beside it; no wider than over
  // a wide bottom sheet.
  const side = useSideSheet()

  return (
    <div
      data-kpi
      aria-hidden={makeWay || undefined}
      className={cx(
        // A column below KPI_COLUMN_BELOW (layout.ts), which the short-window rule there counts on. On a phone a
        // strip, on a wide screen as wide as the sheet less 8 px either side, centred over it (PhoneSheet).
        'absolute top-[77px] left-[31px] z-10 flex gap-[10px] transition-[opacity,visibility] duration-200 @max-[1120px]:flex-col @max-[1120px]:gap-[8px] phone:inset-x-[8px] phone:top-[64px] phone:flex-row phone:gap-[6px] phone:@min-[736px]:mx-auto phone:@min-[736px]:max-w-[624px]',
        makeWay && 'invisible opacity-0',
      )}
      style={side ? { right: besideSideCss(sideStripRight()), marginInline: 0, maxWidth: 624 } : undefined}
    >
      {kpis(overview ? places : [active]).map(({ key, change, short, shortBeside, ...figure }, index) => (
        <Kpi key={key} index={index} compact={side} short={shortBeside && !side ? undefined : short} change={change && <Change {...change} />} {...figure} />
      ))}
    </div>
  )
}
