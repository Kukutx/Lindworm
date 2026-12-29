/** Brand mark and the few filled glyphs the outline icon set does not cover. */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path d="M16 2.5 28.5 9.4 16 16.3 3.5 9.4Z" fill="#6b93ff" />
      <path d="M3.5 9.4 16 16.3V29.5L3.5 22.6Z" fill="#2f5cea" />
      <path d="M28.5 9.4 16 16.3V29.5l12.5-6.9Z" fill="#1e3fb8" />
      <path d="M8.6 12.2 16 16.3v5L8.6 17.2Z" fill="#fff" fillOpacity=".32" />
    </svg>
  )
}

/** "Centre on this": four ticks closing on a point, as in the reference UI. */
export function FocusGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
      <path d="M8 1.6v3.6M8 10.8v3.6M1.6 8h3.6M10.8 8h3.6" />
      <circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function CubeGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
      <path d="M10 2 17 5.8 10 9.6 3 5.8Z" fill="#6b93ff" />
      <path d="M3 5.8 10 9.6V18L3 14.2Z" fill="#2f5cea" />
      <path d="M17 5.8 10 9.6V18l7-3.8Z" fill="#2147c9" />
    </svg>
  )
}

export function TruckGlyph({ color = '#2f5cea' }: { color?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
      <path d="M1.5 5.6c0-.6.5-1.1 1.1-1.1h8.3c.6 0 1.1.5 1.1 1.1v7.9H1.5Z" fill={color} />
      <path d="M12.8 7.4h2.9c.4 0 .8.2 1 .6l1.6 2.7c.1.2.2.4.2.6v2.2h-5.7Z" fill={color} fillOpacity=".72" />
      <circle cx="5.4" cy="14.1" r="1.9" fill={color} stroke="#fff" strokeWidth="1.1" />
      <circle cx="14.9" cy="14.1" r="1.9" fill={color} stroke="#fff" strokeWidth="1.1" />
    </svg>
  )
}

export function ClockGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
      <circle cx="10" cy="10" r="8" fill="#2f5cea" />
      <path d="M10 5.6V10l3 1.8" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function DockGlyph() {
  return (
    <svg className="shrink-0" width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <rect x="1.5" y="2.5" width="15" height="13" rx="2.6" fill="#2f5cea" />
      <rect x="4" y="6" width="10" height="1.5" rx=".75" fill="#fff" />
      <rect x="4" y="9" width="10" height="1.5" rx=".75" fill="#fff" fillOpacity=".8" />
      <rect x="4" y="12" width="10" height="1.5" rx=".75" fill="#fff" fillOpacity=".6" />
    </svg>
  )
}

/** Illustrated portrait for the signed-in operations manager. */
export function Avatar({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs>
        <clipPath id="avatar-clip">
          <circle cx="20" cy="20" r="20" />
        </clipPath>
      </defs>
      <g clipPath="url(#avatar-clip)">
        <rect width="40" height="40" fill="#1c2a55" />
        <path d="M5 44c0-9.4 6.7-14.6 15-14.6S35 34.600 35 44Z" fill="#2f5cea" />
        <path d="M15.200 30.200 20 35l4.800-4.800-1.600-3.800h-6.400Z" fill="#f4f6fb" />
        <rect x="16.800" y="23" width="6.400" height="6.600" rx="2.600" fill="#b67850" />
        <ellipse cx="20" cy="17.600" rx="7" ry="8" fill="#c98a5f" />
        <path d="M13 17.200c-.5-6.400 2.900-9.700 7-9.700s7.500 3.300 7 9.700c-1-3.400-2.200-4.900-7-4.900s-6 1.500-7 4.900Z" fill="#171b29" />
        <path d="M13.400 19.600c.3 4.900 3.100 7.800 6.600 7.800s6.300-2.900 6.600-7.800c-1.100 2.200-3 3.200-6.600 3.200s-5.500-1-6.600-3.200Z" fill="#171b29" />
        <ellipse cx="20" cy="22.900" rx="2.300" ry=".9" fill="#c98a5f" />
      </g>
    </svg>
  )
}
