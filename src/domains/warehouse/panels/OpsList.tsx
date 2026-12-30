import { Dot, Line, Progress } from '../../../components/ui/ListRow'
import { useSideSheet } from '../../../hooks/usePhone'
import { t } from '../../../i18n'
import { CARRIERS } from '../data/catalog'
import { bayName, dockLabel, dockStatus, dockTruck, fmtPct, forkliftActivity, forkliftStatus, palletCount, palletFraction, truckMinutesLeft, truckMinutesToBay, truckStatus } from '../sim/view'
import { DockTimeline, TimelineKey } from './DockTimeline'
import { yardOf } from './opsTabs'

/** A truck's id, and its carrier's name after it where the row has room for the whole name; where not, it drops out. */
function TruckName({ id, carrier, stack }: { id: string; carrier: string; stack: boolean }) {
  if (!stack)
    return (
      <span className="truncate text-ink">
        {id}
        <span className="@max-[360px]:hidden"> · {carrier}</span>
      </span>
    )
  // One line high and wrapping: a name too long for the room goes to the hidden second line, whole.
  return (
    <span className="flex h-[1lh] min-w-0 flex-wrap overflow-hidden text-ink">
      <span className="whitespace-nowrap">{id}</span>
      <span className="whitespace-nowrap">{` · ${carrier}`}</span>
    </span>
  )
}

const minutes = (n: number) => t('{n} min', { n })

/** Text with each id in it (TRK-2104, FL-03, WH-01) kept on one line where the text wraps. */
const keepIds = (text: string) => text.split(/([A-Z]+-\d+)/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))

/** The rows of one tab. */
export function OpsList({ tab, sites, legend = true }: { tab: string; sites: readonly string[]; legend?: boolean }) {
  const { docks, forklifts, trucks } = yardOf(sites)
  // A bay's or a forklift's site is named under it only where the list holds several sites.
  const several = new Set(docks.map((d) => d.siteId)).size > 1
  const stack = useSideSheet()
  return (
    <>
      {tab === 'docks' && (
        <>
          {docks.map((d) => {
            // The same state the bay's own card and label give: a truck on its way has booked it.
            const tr = dockTruck(d)
            return (
              <Line
                key={d.id}
                to={{ kind: 'dock', id: d.id }}
                head={bayName(d.label)}
                sub={several ? d.siteId : undefined}
                status={dockStatus(d)}
                stack={stack}
                count
                tail={!tr || tr.phase === 'docking' ? null : tr.phase === 'working' ? <Progress value={tr.done / tr.total} text={palletCount(tr.done, tr.total)} short={palletFraction(tr.done, tr.total)} stack={stack} /> : minutes(truckMinutesToBay(tr))}
              >
                {tr ? (
                  <>
                    <Dot color={CARRIERS[tr.carrier].color} keep={stack} />
                    <TruckName id={tr.id} carrier={CARRIERS[tr.carrier].name} stack={stack} />
                  </>
                ) : (
                  // The chip beside it says whether the bay is free or closed; a narrow phone has room for two words.
                  <span className="truncate text-mute">{t('No truck')}</span>
                )}
              </Line>
            )
          })}
        </>
      )}

      {tab === 'timeline' && <DockTimeline docks={docks} legend={legend} />}

      {tab === 'forklifts' &&
        forklifts.map((f) => (
          <Line key={f.id} to={{ kind: 'forklift', id: f.id }} head={f.id} sub={several ? f.siteId : undefined} status={forkliftStatus(f)} stack={stack} tail={<Progress value={f.battery / 100} text={fmtPct(f.battery)} stack={stack} />}>
            {/* Stacked, the row is high enough for two lines, so a truck's id in it reads whole. */}
            <span className={stack ? 'line-clamp-2 leading-[1.25] whitespace-normal text-ink' : 'truncate text-ink'}>{stack ? keepIds(forkliftActivity(f)) : forkliftActivity(f)}</span>
          </Line>
        ))}

      {tab === 'trucks' &&
        (trucks.length ? (
          trucks.map((tr) => (
            <Line
              key={tr.id}
              to={{ kind: 'truck', id: tr.id }}
              head={tr.id}
              sub={CARRIERS[tr.carrier].name}
              status={truckStatus(tr)}
              stack={stack}
              count
              tail={
                // The chip names the state; this column holds a measure, and docking or leaving has none.
                tr.phase === 'working' ? <Progress value={tr.done / tr.total} text={palletCount(tr.done, tr.total)} short={palletFraction(tr.done, tr.total)} stack={stack} /> : tr.phase === 'docking' || tr.phase === 'departing' ? null : minutes(truckMinutesLeft(tr))
              }
            >
              <Dot color={CARRIERS[tr.carrier].color} keep={stack} />
              <span className="truncate text-ink">
                {tr.phase === 'working' || tr.phase === 'docking'
                  ? several
                    ? `${tr.siteId} · ${dockLabel(tr)}`
                    : dockLabel(tr)
                  : tr.phase === 'departing'
                    ? t('From {site}', { site: tr.siteId })
                    : t('To {site}', { site: tr.siteId })}
              </span>
            </Line>
          ))
        ) : (
          <div className="grid h-[64px] place-items-center text-[11.5px] text-mute phone:text-[12.5px]">{t('No trucks right now')}</div>
        ))}
    </>
  )
}

/** The timeline's key, which stays in view under its rows. */
export const OpsKey = ({ tab }: { tab: string }) => (tab === 'timeline' ? <TimelineKey className="mt-[5px] pl-[2px] text-[10.5px]" /> : null)
