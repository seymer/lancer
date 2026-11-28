import type { CountdownItem } from '../types'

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
    if (countdownDays(item.date, now) < 0) expired.push(item)
    else active.push(item)
  }
  return { active, expired }
}
