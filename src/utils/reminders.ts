import type { CalendarNote } from '../types'

export interface NoteOccurrence {
  note: CalendarNote
  date: string
  daysUntil: number
}

export interface ScheduledReminder {
  alarmId: string
  noteId: string
  occurrence: string
  offset: number
  text: string
  time: number
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function dayDiff(from: Date, dateStr: string): number {
  const d = parseDate(dateStr)
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const b = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((b - a) / 86_400_000)
}

function startOfToday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

/** Next occurrence of a note at or after today (handles yearly recurrence). */
export function nextOccurrence(note: CalendarNote, now: Date = new Date()): string | null {
  const today = startOfToday(now)
  if (note.recurring !== 'yearly') {
    return note.date >= toDateStr(today) ? note.date : null
  }
  const [, mm, dd] = note.date.split('-').map(Number)
  const thisYear = new Date(today.getFullYear(), mm - 1, dd)
  const next = thisYear >= today ? thisYear : new Date(today.getFullYear() + 1, mm - 1, dd)
  return toDateStr(next)
}

/** Occurrences within the next `windowDays` days, for the in-page panel/badge. */
export function upcomingNotes(notes: CalendarNote[], windowDays = 7, now: Date = new Date()): NoteOccurrence[] {
  const result: NoteOccurrence[] = []
  for (const note of notes) {
    const occurrence = nextOccurrence(note, now)
    if (!occurrence) continue
    const daysUntil = dayDiff(now, occurrence)
    if (daysUntil >= 0 && daysUntil <= windowDays) result.push({ note, date: occurrence, daysUntil })
  }
  return result.sort((a, b) => a.daysUntil - b.daysUntil || a.note.createdAt - b.note.createdAt)
}

function reminderTime(dateStr: string, hour = 9): number {
  const d = parseDate(dateStr)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0, 0).getTime()
}

/** All future desktop-notification alarms for a note. */
export function remindersForNote(note: CalendarNote, now: Date = new Date()): ScheduledReminder[] {
  const offsets = note.remindDays && note.remindDays.length > 0 ? note.remindDays : []
  if (offsets.length === 0) return []
  const occurrence = nextOccurrence(note, now)
  if (!occurrence) return []

  const result: ScheduledReminder[] = []
  for (const offset of offsets) {
    const d = parseDate(occurrence)
    d.setDate(d.getDate() - offset)
    const date = toDateStr(d)
    if (date < toDateStr(startOfToday(now))) continue
    let time = reminderTime(date)
    if (time <= now.getTime()) time = now.getTime() + 60_000
    result.push({
      alarmId: `calnote_${note.id}_${offset}_${occurrence}`,
      noteId: note.id,
      occurrence,
      offset,
      text: note.text,
      time,
    })
  }
  return result
}
