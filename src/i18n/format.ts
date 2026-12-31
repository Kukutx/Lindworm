import { formatDay, formatNumber, formatPercent, formatTime, formatWeekday } from './index'

/**
 * "HH:MM" on the 24-hour clock, the same in every language: for what other programs read (the host API's
 * clock and alert times). What the interface shows is `fmtTime`.
 */
export const fmtClock = (minutes: number) => {
  const m = Math.floor(minutes)
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// Every figure the interface prints is written in the reader's language: "7,200 kg" in English is "7.200 kg"
// in German, where "7,200" would read as seven point two.
/** A time of day for the interface, from clock minutes: "09:05", in the reader's language. */
export const fmtTime = (minutes: number) => formatTime(minutes)
/** A day for the interface, from "2026-12-21": "21 Dec", in the reader's language. */
export const fmtDay = (date: string) => formatDay(date)
/** A day of the week for the interface, from Monday (0) on: "Thursday", in the reader's language. */
export const fmtWeekday = (day: number) => formatWeekday(day)
/** A whole number for the interface, grouped as the reader's language groups it: "7,200", "7.200". */
export const fmtInt = (n: number) => formatNumber(Math.round(n))
/** A number with a fixed count of decimals for the interface: "32.7", "32,7". */
export const fmtNum = (n: number, digits: number) => formatNumber(n, digits)
/** A percentage, out of 100, for the interface: "78%", "78 %" in German. */
export const fmtPct = (n: number, digits = 0) => formatPercent(n, digits)
/** "+12", "−3", "+0.4%": the sign always shown, with a true minus sign; a `percent` change as a percentage. */
export const fmtChange = (n: number, digits = 0, percent = false) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${percent ? formatPercent(Math.abs(n), digits) : formatNumber(Math.abs(n), digits)}`
/** Sentences one after the other; after a full-width stop comes no space. */
export const sentences = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' ').replace(/([。！？]) /g, '$1')
