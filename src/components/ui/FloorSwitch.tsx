import { Layers } from 'lucide-react'
import { PHONE_PEEK, phoneSheetCss } from '../../app/layout'
import { domain } from '../../domain'
import { usePhone, useSideSheet } from '../../hooks/usePhone'
import { t } from '../../i18n'
import { useFloorShown, useLang, useStore } from '../../store/useStore'
import { cx } from './cx'

/**
 * The storeys of the building in view, the highest at the top as in a lift, and a button for the whole of it. On a
 * desktop it stands at the left under the KPI cards; on a phone over the sheet, across from the camera controls.
 */
export function FloorSwitch() {
  useLang()
  const site = useStore((s) => s.activeSite)
  const overview = useStore((s) => s.overview)
  const sheet = useStore((s) => s.sheet)
  const show = useStore((s) => s.showFloor)
  const shown = useFloorShown(site)
  const phone = usePhone()
  const side = useSideSheet()
  const floors = overview ? [] : (domain().storeys?.of(site) ?? [])
  if (!floors.length) return null
  const button = 'grid h-[30px] w-[34px] shrink-0 place-items-center rounded-[9px] text-[11.5px] font-bold transition-colors touch:h-[44px] touch:w-[44px] phone:h-[44px] phone:w-[44px] phone:text-[13px]'
  const look = (on: boolean) => (on ? 'bg-brand text-white' : 'text-ink hover:bg-hover')
  return (
    <div
      role="group"
      aria-label={t('Floors')}
      className="card thin-scroll pointer-events-auto absolute top-[160px] left-[31px] z-10 flex max-h-[calc(100%-370px)] flex-col gap-[2px] overflow-y-auto !rounded-[12px] p-[4px] @max-[1120px]:top-[314px] @max-[1120px]:max-h-[calc(100%-524px)] phone:top-auto phone:max-h-[calc(44%-190px)] phone:!rounded-[14px] phone:p-[2px] phone:transition-[bottom] phone:duration-300"
      style={side ? { left: 8, bottom: 8, maxHeight: 'calc(100% - 200px)' } : phone ? { left: 8, bottom: sheet ? phoneSheetCss(10) : PHONE_PEEK + 10, ...(sheet ? {} : { maxHeight: 'calc(100% - 300px)' }) } : undefined}
    >
      <button className={cx(button, look(shown === null))} aria-pressed={shown === null} title={t('Whole building')} aria-label={t('Whole building')} onClick={() => show(site, null)}>
        <Layers size={16} strokeWidth={2.2} />
      </button>
      {floors.toReversed().map((f) => (
        <button key={f.id} className={cx(button, look(shown === f.id))} aria-pressed={shown === f.id} title={f.name} aria-label={`${f.id} · ${f.name}`} onClick={() => show(site, f.id)}>
          <span className="max-w-full truncate px-[3px]">{f.id}</span>
        </button>
      ))}
    </div>
  )
}
