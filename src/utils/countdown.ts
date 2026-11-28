import type { CountdownItem } from '../types'

/** Date of the next occurrence. Yearly items roll forward from their original date. */
export function countdownNextDate(item: CountdownItem, now: Date = new Date()): string {
  if (item.recurring !== 'yearly') return item.date
  const [, month, day] = item.date.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // new Date(year, month, 0) is the last day of `month`; clamps Feb 29 in non-leap years.
  const lastDayOf = (year: number) => new Date(year, month, 0).getDate()
  let year = now.getFullYear()
  let occurrence = new Date(year, month - 1, Math.min(day, lastDayOf(year)))
  if (occurrence < today) {
    year += 1
    occurrence = new Date(year, month - 1, Math.min(day, lastDayOf(year)))
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${year}-${pad(month)}-${pad(occurrence.getDate())}`
}

/** Whole local calendar days from today to a YYYY-MM-DD date. */
export function countdownDays(dateStr: string, now: Date = new Date()): number {
  const target = new Date(`${dateStr}T00:00:00`)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // Rounding keeps 23/25-hour DST days at an integer day count.
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

/**
 * Reinsert a deleted countdown without overwriting changes made by another page
 * while the undo toast was open. A no-op if the id is already back.
 */
export function restoreCountdownItem(
  items: CountdownItem[],
  deleted: CountdownItem,
  index: number,
): CountdownItem[] {
  if (items.some(item => item.id === deleted.id)) return items
  const next = [...items]
  next.splice(Math.min(index, next.length), 0, deleted)
  return next
}

/** Split countdowns into still-upcoming (including today) and expired items. */
export function splitExpiredCountdowns(
  items: CountdownItem[],
  now: Date = new Date(),
): { active: CountdownItem[]; expired: CountdownItem[] } {
  const active: CountdownItem[] = []
  const expired: CountdownItem[] = []
  for (const item of items) {
    if (countdownDays(countdownNextDate(item, now), now) < 0) expired.push(item)
    else active.push(item)
  }
  return { active, expired }
}
