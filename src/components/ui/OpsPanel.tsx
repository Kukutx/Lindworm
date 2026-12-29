import { motion } from 'framer-motion'
import { useRef } from 'react'
import { domain } from '../../domain'
import { markRunsOn } from '../../hooks/markRunsOn'
import { useOps } from '../../hooks/useOps'
import { useRoomAbove } from '../../hooks/useRoomAbove'
import { fmtInt } from '../../i18n/format'
import { useStore } from '../../store/useStore'
import { cx } from './cx'
import { DockGlyph } from './icons'
import { tabKeys } from './roving'

/** Bottom-right: the domain's lists for the active site, or for every site in the network overview. */
export function OpsPanel() {
  const ops = useOps()
  const { tab, sites } = ops
  const { List, ListKey } = domain()
  const setTab = useStore((s) => s.setTab)
  const panel = useRef<HTMLDivElement>(null)
  useRoomAbove(panel, '--ops-room')

  return (
    <motion.div
      ref={panel}
      data-panel="ops"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="card pointer-events-auto absolute right-[26px] bottom-[26px] z-10 w-[430px] px-[12px] pt-[10px] pb-[8px] @max-[1360px]:bottom-[157px]"
    >
      <div className="flex items-center gap-[9px] pb-[7px]">
        <DockGlyph />
        {/* Scrolls sideways where a domain has more lists than fit. */}
        <div className="no-scrollbar flex min-w-0 overflow-x-auto rounded-[9px] bg-seg p-[2px]" role="tablist" onKeyDown={tabKeys}>
          {ops.tabs.map((item) => {
            const { count } = item
            return (
              <button
                key={item.key}
                id={`ops-tab-${item.key}`}
                role="tab"
                aria-selected={tab === item.key}
                aria-controls="ops-panel"
                tabIndex={tab === item.key ? 0 : -1}
                onClick={() => setTab(item.key)}
                // On a touch screen 40 px, and tapped in 44 over the strip's edge.
                className={cx('flex h-[24px] shrink-0 items-center gap-[5px] rounded-[7px] px-[8px] text-[11.5px] font-semibold whitespace-nowrap transition-all touch:h-[40px] touch:px-[11px] touch:hit-area', tab === item.key ? 'bg-raised text-ink shadow-seg' : 'text-ink-2 hover:text-ink')}
              >
                {item.label}
                {count !== null && <span className={cx('tnum text-[10.5px] font-semibold', tab === item.key ? 'text-brand-ink' : 'text-mute')}>{fmtInt(count)}</span>}
              </button>
            )
          })}
        </div>
        <span className="ml-auto min-w-[64px] shrink-[99] truncate pr-[6px] text-right text-[11px] text-ink-2">{ops.place}</span>
      </div>

      {/* A site with more bays than show has a shadow at the list's foot, so the list reads as one that scrolls. */}
      <div id="ops-panel" role="tabpanel" aria-labelledby={`ops-tab-${tab}`} className="thin-scroll fade-more inset-focus relative flex max-h-[128px] flex-col overflow-y-auto touch:max-h-[176px]">
        <div ref={markRunsOn} className="flex flex-col">
          <List tab={tab} sites={sites} legend={false} />
        </div>
        <div className="card-end" aria-hidden />
      </div>
      {/* Under the rows, not after them: the list scrolls, the key stays in view. */}
      {ListKey && <ListKey tab={tab} />}
    </motion.div>
  )
}
