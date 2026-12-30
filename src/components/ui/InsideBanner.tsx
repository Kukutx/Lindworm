import { ArrowLeft } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { has } from '../../app/config'
import { PHONE_PEEK, besideSideCss, phoneSheetCss, sideStripRight } from '../../app/layout'
import { domain } from '../../domain'
import { usePhone, useSideSheet } from '../../hooks/usePhone'
import { t } from '../../i18n'
import { bannerMeasured, useLang, useStore } from '../../store/useStore'
import { textOn } from './contrast'
import { cx } from './cx'
import { motion } from './motion'

/**
 * Says where you are while inside a building, and takes you back out. On a
 * phone it sits above the bottom sheet, beside the camera controls; beside a
 * side sheet at the foot, left of the camera controls' lane, as on a desktop;
 * on a narrow desktop it gives way to the operations panel beside it, or to the
 * right-hand column without one (layout.test.ts): "· Inside" first, the site's
 * name last.
 */
export function InsideBanner() {
  useLang()
  const inside = useStore((s) => s.inside)
  const exit = useStore((s) => s.exitSite)
  const sheet = useStore((s) => s.sheet)
  const phone = usePhone()
  const side = useSideSheet()
  const box = useRef<HTMLDivElement>(null)
  // The hall is framed clear of the banner as drawn (its width, in px of the layout, as the panels are laid out):
  // measured as it is first drawn, with the hall, and again as it changes (another language, the fonts coming in,
  // the other layout).
  useLayoutEffect(() => {
    const el = box.current
    if (!inside || !el) return
    const measure = (fresh = false) => bannerMeasured(inside, el.offsetWidth, el.offsetHeight, fresh)
    measure(true)
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => measure())
    watch.observe(el)
    return () => watch.disconnect()
  }, [inside, phone, side])
  if (!inside) return null
  const site = domain().place(inside)
  return (
    <motion.div
      ref={box}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cx(
        'card pointer-events-auto absolute bottom-[157px] left-[31px] z-10 flex h-[38px] touch:h-[52px] items-center gap-[9px] !rounded-[12px] pr-[13px] pl-[5px] phone:h-[52px] phone:max-w-[calc(100%-72px)] phone:!rounded-[14px] phone:pl-[4px] phone:transition-[bottom] phone:duration-300',
        has('operations') ? 'max-w-[calc(100%-495px)]' : 'max-w-[calc(100%-449px)]',
      )}
      style={side ? { left: 8, bottom: 8, maxWidth: `calc(100% - ${besideSideCss(sideStripRight() + 8)})` } : phone ? { left: 8, bottom: sheet ? phoneSheetCss(10) : PHONE_PEEK + 10 } : undefined}
    >
      <button className="flex h-[28px] touch:h-[44px] touch:rounded-[11px] shrink-0 items-center gap-[6px] rounded-[8px] bg-brand px-[10px] text-[11.5px] font-semibold text-white transition-colors hover:bg-brand-600 phone:h-[44px] phone:rounded-[11px] phone:px-[12px] phone:text-[12.5px]" onClick={exit}>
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
          {/* In a narrow window over two lines, as on a phone, the badge's room going to the name. */}
          <span className="grid h-[20px] shrink-0 place-items-center rounded-[6px] px-[6px] text-[9.5px] font-bold max-[880px]:hidden" style={{ background: site.accent, color: textOn(site.accent) }}>
            {site.id}
          </span>
          <span className="truncate text-[12px] font-semibold text-ink max-[880px]:hidden">{t('{site} · Inside', { site: site.name })}</span>
          <span className="flex min-w-0 flex-col gap-[3px] leading-none min-[881px]:hidden">
            <span className="text-[9.5px] font-semibold text-mute">{t('{site} · Inside', { site: site.id })}</span>
            <span className="truncate text-[12px] leading-[1.15] font-semibold text-ink">{site.name}</span>
          </span>
        </>
      )}
    </motion.div>
  )
}
