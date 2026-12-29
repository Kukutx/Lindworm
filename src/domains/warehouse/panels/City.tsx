import { BLOCK_HX, BLOCK_HZ, COLS, LAYOUTS, ROWS, SITES, SITE_BLOCKS, SITE_ORDER, blockCentre } from '../data/sites'

/** The city's blocks, with each site's building on its own. */
export function City({ active }: { active: string | null }) {
  return (
    <>
      {COLS.flatMap((col) =>
        ROWS.map((row) => {
          const [cx, cz] = blockCentre(col, row)
          const site = SITE_BLOCKS.has(`${cx},${cz}`)
          return <rect key={`${col},${row}`} x={cx - BLOCK_HX} y={cz - BLOCK_HZ} width={BLOCK_HX * 2} height={BLOCK_HZ * 2} rx={5} fill={site ? 'var(--color-card)' : 'var(--color-seg)'} />
        }),
      )}
      {SITE_ORDER.map((id) => {
        const s = SITES[id]
        const L = LAYOUTS[id]
        return (
          <g key={id}>
            {id === active && <rect x={s.origin[0] - BLOCK_HX} y={s.origin[1] - BLOCK_HZ} width={BLOCK_HX * 2} height={BLOCK_HZ * 2} rx={5} fill="none" stroke={s.accent} strokeWidth={3} />}
            <rect x={s.origin[0] + L.x0} y={s.origin[1] + L.zf - L.depth} width={L.x1 - L.x0} height={L.depth} rx={2} fill={s.accent} />
          </g>
        )
      })}
    </>
  )
}
