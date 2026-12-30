import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { everyMs, readRows, sectionFailed, sectionsOf, type CardRow, type CardSection } from '../../app/sections'
import type { Ref } from '../../domain'
import { hostApi } from '../../embed/bridge'
import { t } from '../../i18n'
import { useStore } from '../../store/useStore'
import { Link } from './card'

/** A card with the deployment's own sections (`app/sections.ts`) after what it says itself, over its row of actions. */
export function WithSections({ of, children }: { of: Ref; children: ReactNode }) {
  const sections = sectionsOf(of.kind)
  if (!sections.length) return children
  return (
    // What the keyboard reaches is scrolled clear of the row of actions, which stays in view over the card's foot.
    <div className="flex flex-col [&>*]:shrink-0 [&>.card-foot]:order-1 [&_[data-section]_:is(a,button,input,select)]:scroll-mb-[64px]">
      {children}
      {sections.map((section) => (
        <Section key={section.id} section={section} of={of} />
      ))}
    </div>
  )
}

function Section({ section, of }: { section: CardSection; of: Ref }) {
  // Whatever it wrote or drew was for one language and theme.
  const lang = useStore((s) => s.lang)
  const theme = useStore((s) => s.theme)
  const key = `${of.kind}:${of.id}:${lang}:${theme}`
  return section.rows ? <Lines key={key} section={section} of={of} /> : <Drawing key={key} section={section} of={of} />
}

const Heading = ({ title }: { title?: string }) => title && <div className="pt-[11px] pb-[3px] text-[11.5px] font-bold text-ink">{t(title)}</div>

function Lines({ section, of: { kind, id } }: { section: CardSection; of: Ref }) {
  const [rows, setRows] = useState<readonly CardRow[]>([])
  useLayoutEffect(() => {
    let [open, waiting] = [true, false]
    const show = (answer: unknown) => open && setRows(readRows(answer))
    const fail = (error: unknown) => {
      sectionFailed(section, error)
      show(null)
    }
    const ask = () => {
      if (waiting) return
      try {
        const answer = section.rows!({ kind, id }, hostApi())
        if (typeof (answer as PromiseLike<unknown> | null)?.then !== 'function') return show(answer)
        waiting = true
        void Promise.resolve(answer)
          .then(show, fail)
          .finally(() => (waiting = false))
      } catch (error) {
        fail(error)
      }
    }
    ask()
    const timer = setInterval(() => !document.hidden && ask(), everyMs(section))
    return () => {
      open = false
      clearInterval(timer)
    }
  }, [section, kind, id])
  if (!rows.length) return null
  return (
    <div data-section={section.id}>
      <Heading title={section.title} />
      {rows.map(({ label, value, to }, i) => (
        // As the card's own lines, but its words are not the view's to keep short: they take the lines they need.
        <div key={i} className="flex min-h-[28.5px] items-center justify-between gap-[12px] border-b border-line py-[4px] text-[11.5px] leading-[1.35] last:border-b-0 phone:min-h-[40px] phone:text-[12.5px]">
          <span className="min-w-0 text-mute [overflow-wrap:anywhere]">{t(label)}</span>
          <span className="tnum min-w-0 text-right font-semibold text-ink [overflow-wrap:anywhere]">{to ? <Link to={to}>{value}</Link> : value}</span>
        </div>
      ))}
    </div>
  )
}

function Drawing({ section, of: { kind, id } }: { section: CardSection; of: Ref }) {
  const whole = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // An element of its own each time, so what a late answer draws after the card has gone is drawn nowhere.
    const element = document.createElement('div')
    box.current?.replaceChildren(element)
    const fail = (error: unknown) => {
      sectionFailed(section, error)
      if (whole.current && element.isConnected) whole.current.hidden = true
    }
    let gone: unknown
    try {
      gone = section.draw!(element, { kind, id }, hostApi())
      if (gone instanceof Promise) gone.catch(fail)
    } catch (error) {
      fail(error)
    }
    return () => {
      try {
        if (typeof gone === 'function') gone()
      } catch (error) {
        sectionFailed(section, error)
      }
    }
  }, [section, kind, id])
  return (
    <div ref={whole} data-section={section.id} className="text-[11.5px] text-ink-2 phone:text-[12.5px]">
      <Heading title={section.title} />
      {/* A link put straight into it looks like the card's own, and has room for a finger. */}
      <div ref={box} className="py-[3px] [&>*>a]:inline-block [&>*>a]:py-[6px] [&>*>a]:font-semibold [&>*>a]:text-brand-ink [&>*>a:hover]:underline phone:[&>*>a]:py-[13px]" />
    </div>
  )
}
