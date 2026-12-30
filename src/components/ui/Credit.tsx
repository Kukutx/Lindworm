import { domain } from '../../domain'
import { PHONE_PEEK } from '../../app/layout'
import { usePhone } from '../../hooks/usePhone'
import { useStore, useTick } from '../../store/useStore'

/** Who drew the town around, where a map names its makers: their licence asks for it wherever it is shown. */
export function Credit() {
  useTick()
  const phone = usePhone()
  const inside = useStore((s) => s.inside)
  const credit = domain().credit?.()
  if (!credit || inside) return null
  const style = 'max-w-full truncate rounded-[6px] bg-card/75 px-[6px] py-[2px] text-[10px] leading-[1.3] text-ink-2'
  return (
    <div className="absolute left-[8px] z-[5] flex max-w-[60%]" style={{ bottom: phone ? PHONE_PEEK + 6 : 6 }}>
      {credit.link ? (
        <a href={credit.link} target="_blank" rel="noreferrer" className={`${style} pointer-events-auto hover:text-ink hover:underline`}>
          {credit.text}
        </a>
      ) : (
        <span className={style}>{credit.text}</span>
      )}
    </div>
  )
}
