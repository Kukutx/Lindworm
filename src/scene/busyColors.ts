import type { Theme } from '../app/config'

/** From seldom to often, away from the ground's own colour in either theme; none of the colours a status has. */
export const BUSY: Record<Theme, readonly string[]> = {
  light: ['#d9c8fa', '#b48cf0', '#8a4fdc', '#4c1d95'],
  dark: ['#4a2f86', '#7d4fd6', '#b793f5', '#f0e6ff'],
}

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** The colour of a part of the strongest, 0 to 1, as bytes. */
export function busyColor(k: number, theme: Theme): [number, number, number] {
  const list = BUSY[theme]
  const f = Math.min(0.9999, Math.max(0, k)) * (list.length - 1)
  const [a, b] = [parts(list[Math.floor(f)]), parts(list[Math.floor(f) + 1])]
  return a.map((v, i) => v + (b[i] - v) * (f % 1)) as [number, number, number]
}
