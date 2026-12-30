import { Footprints, X } from 'lucide-react'
import { useMemo } from 'react'
import { domain } from '../../domain'
import { t } from '../../i18n'
import { fmtInt, fmtTime } from '../../i18n/format'
import type { Measure } from '../../scene/busy'
import { BUSY } from '../../scene/busyColors'
import { cam, flyTo, holdAt } from '../../scene/camera'
import { useBusy, useBusyView, type BusySpot } from '../../store/busy'
import { useLang, useStore } from '../../store/useStore'
import { cx } from './cx'
import { IconButton, Segmented } from './primitives'

const figure = (what: Measure, n: number) => (what === 'passes' ? t('{n} times', { n: fmtInt(n) }, Math.round(n)) : t('{n} min', { n: fmtInt(n) }))

/** How near the camera comes to a spot picked from the list, where it is not nearer already. */
const CLOSE = 13
function look({ x, z }: { x: number; z: number }) {
  const zoom = Math.max(CLOSE, cam.gzoom)
  const [beside, above] = holdAt(cam.hold, zoom)
  flyTo(x + beside, z + above, zoom)
}

/** Where a spot is, in the names the view has: its place, where all of them are looked at, and what stands there. */
const whereIs = ({ place, near }: BusySpot, all: boolean) => [all && place !== null && domain().place(place).name, near && domain().labelOf(near)?.[0]].filter(Boolean).join(' · ')

/**
 * Where it has been busy: how often something came by each spot of the ground, or for how long something was there, of all
 * that moves or of one kind. In the detail card's place; the picture on the ground is `BusyLayer`.
 */
export function BusyCard() {
  useLang()
  const { ground, from, to, what, kind } = useBusy()
  const theme = useStore((s) => s.theme)
  const file = useStore((s) => s.replay?.file ?? null)
  const kinds = useMemo(() => ground?.kindsOf(what) ?? [], [ground, what])
  const { most = 0, tops = [], all = false } = useBusyView() ?? {}
  const chip = (on: boolean) => cx('h-[26px] rounded-[8px] px-[9px] text-[11px] font-semibold whitespace-nowrap phone:h-[40px] phone:px-[12px] phone:text-[12.5px] touch:min-h-[40px]', on ? 'bg-brand-50 text-brand-ink' : 'bg-seg text-ink-2 hover:text-ink')
  return (
    <>
      <div data-card-head className="flex items-start gap-[10px]">
        <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[11px] bg-brand-50 text-brand-ink">
          <Footprints size={20} strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1 pt-[2px] leading-none">
          <div className="text-[15px] leading-[1.2] font-bold tracking-[-0.01em] text-ink">{t('Where it has been busy')}</div>
          <div className="tnum mt-[4px] text-[11px] text-mute phone:text-[12px]">{ground ? `${fmtTime(from)} – ${fmtTime(to)}` : <span role="status">{t('Working it out')}</span>}</div>
        </div>
        <IconButton title={t('Close')} onClick={() => useStore.getState().setBusy(false)}>
          <X size={14} strokeWidth={2.3} />
        </IconButton>
      </div>

      <div className="mt-[11px]">
        <Segmented
          label={t('What is counted')}
          value={what}
          options={[
            { value: 'passes', label: t('Times passed') },
            { value: 'minutes', label: t('Time spent') },
          ]}
          onChange={(value: Measure) => useBusy.setState({ what: value, ...(kind !== null && !ground?.kindsOf(value).includes(kind) && { kind: null }) })}
        />
      </div>
      {kinds.length > 1 && (
        <div role="group" aria-label={t('What moves')} className="mt-[8px] flex flex-wrap gap-[6px]">
          {[null, ...kinds].map((k) => (
            <button key={k ?? ''} aria-pressed={k === kind} className={chip(k === kind)} onClick={() => useBusy.setState({ kind: k })}>
              {k === null ? t('Everything') : (domain().kinds[k]?.label() ?? k)}
            </button>
          ))}
        </div>
      )}

      {ground && !most && <p className="mt-[11px] text-[11.5px] leading-[1.45] text-mute phone:text-[12.5px]">{t('Nothing has moved here yet.')}</p>}
      {most > 0 && (
        <>
          <div className="mt-[12px]">
            <span className="block h-[8px] rounded-[4px]" style={{ background: `linear-gradient(90deg, ${BUSY[theme].join(', ')})` }} aria-hidden />
            <div className="tnum mt-[4px] flex justify-between text-[10.5px] text-mute phone:text-[11.5px]">
              <span>{t('seldom')}</span>
              <span>{t('{figure} and more', { figure: figure(what, Math.max(1, most)) })}</span>
            </div>
          </div>
          <section className="mt-[9px] border-t border-line pt-[9px]">
            <h3 className="text-[11.5px] font-semibold text-ink phone:text-[12.5px]">{t('Busiest spots')}</h3>
            <ol className="mt-[4px]">
              {tops.map((p, i) => (
                <li key={i}>
                  <button className="tnum -mx-[6px] flex h-[30px] w-[calc(100%+12px)] items-center gap-[9px] rounded-[8px] px-[6px] text-left text-[11.5px] text-ink-2 hover:bg-hover hover:text-ink phone:h-[44px] phone:text-[13px] touch:min-h-[40px]" title={t('Show on the ground')} onClick={() => look(p)}>
                    <span className="grid h-[19px] w-[19px] place-items-center rounded-full bg-brand text-[10.5px] font-bold text-white">{i + 1}</span>
                    <span className="font-semibold whitespace-nowrap">{figure(what, Math.max(1, p.value))}</span>
                    <span className="min-w-0 flex-1 truncate text-right">{whereIs(p, all)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
      <p className="mt-[8px] border-t border-line pt-[8px] pb-[2px] text-[10.5px] leading-[1.4] text-mute phone:text-[11.5px]">{file !== null ? t('Counted from the recording on screen.') : t('Counted from what this view has watched. Open a recording to count a longer time.')}</p>
    </>
  )
}
