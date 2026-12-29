import { domain, type Ref } from '../../domain'
import { t } from '../../i18n'
import { fmtTime } from '../../i18n/format'
import { Link } from './card'
import { SEVERITY } from './severity'

/** Most of what one alert has a hold on that a card lists. */
const MOST = 5

/** The open alerts about what a card shows, and what else each has a hold on: from a cause to its consequences in one step. */
export function Concerns({ of }: { of: Ref }) {
  const alerts = domain()
    .alerts()
    .filter((a) => a.ref?.kind === of.kind && a.ref.id === of.id)
  if (!alerts.length) return null
  return (
    <div className="mb-[4px] flex flex-col gap-[6px]">
      {alerts.map((a) => {
        const affects = a.affects ?? []
        return (
          <div key={a.id} data-concern={a.code} className="flex items-start gap-[9px] rounded-[10px] bg-tile px-[9px] py-[7px]">
            <span aria-hidden className="mt-[4px] h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: SEVERITY[a.severity].color }} />
            <div className="min-w-0 flex-1 text-[11px] leading-[15px] text-ink-2 phone:text-[12px] phone:leading-[17px]">
              <div className="text-ink">{a.text}</div>
              <div className="tnum text-[10.5px] text-ink-2 phone:text-[11px]">
                <span style={{ color: SEVERITY[a.severity].ink }} className="font-semibold">
                  {SEVERITY[a.severity].label()}
                </span>
                {' · '}
                {t('since {time}', { time: fmtTime(a.since) })}
              </div>
              {affects.length > 0 && (
                <>
                  <div className="mt-[5px] font-semibold text-ink">{t('Affects')}</div>
                  <ul className="tnum">
                    {affects.slice(0, MOST).map(({ ref, text }) => (
                      <li key={text} className="flex min-h-[24px] items-center touch:min-h-[44px]">{ref ? <Link to={ref}>{text}</Link> : text}</li>
                    ))}
                    {affects.length > MOST && <li>{t('and {n} more', { n: affects.length - MOST })}</li>}
                  </ul>
                </>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
