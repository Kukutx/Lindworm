import { PHONE_PEEK } from '../../app/layout'
import { domain } from '../../domain'
import { usePhone } from '../../hooks/usePhone'
import { useStore, useTick } from '../../store/useStore'

/** Whose maps and figures these are: their terms ask for it wherever they are shown. */
export function Credit() {
  useTick()
  const phone = usePhone()
  const inside = useStore((s) => s.inside)
  const credits = domain().credits?.() ?? []
  if (!credits.length || inside) return null
  return (
    <div className="absolute left-[8px] z-[5] flex max-w-[62%] flex-wrap gap-x-[8px] rounded-[6px] bg-card/75 px-[6px] py-[2px] text-[10px] leading-[1.35] text-ink-2 phone:max-w-[78%]" style={{ bottom: phone ? PHONE_PEEK + 6 : 6 }}>
      {credits.map(({ text, link }) =>
        link ? (
          <a key={text} href={link} target="_blank" rel="noreferrer" className="pointer-events-auto phone:flex phone:min-h-[24px] phone:items-center hover:text-ink hover:underline">
            {text}
          </a>
        ) : (
          <span key={text}>{text}</span>
        ),
      )}
    </div>
  )
}
