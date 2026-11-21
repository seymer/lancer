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

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate()
}

/** Next occurrence of a note at or after today, including recurrence. */
export function nextOccurrence(note: CalendarNote, now: Date = new Date()): string | null {
  const today = startOfToday(now)
  const [oy, om, od] = note.date.split('-').map(Number)
  const original = new Date(oy, om - 1, od)

  if (!note.recurring) {
    return original >= today ? toDateStr(original) : null
  }

  let candidate: Date | null = null
  if (note.recurring === 'weekly') {
    const delta = (original.getDay() - today.getDay() + 7) % 7
    candidate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + delta)
  } else if (note.recurring === 'monthly') {
    for (let i = 0; i < 24 && !candidate; i++) {
      const year = today.getFullYear()
      const month = today.getMonth() + i
      const d = new Date(year, month, Math.min(od, daysInMonth(year, month)))
      if (d >= today) candidate = d
    }
  } else if (note.recurring === 'yearly') {
    for (let i = 0; i < 3 && !candidate; i++) {
      const year = today.getFullYear() + i
      const d = new Date(year, om - 1, Math.min(od, daysInMonth(year, om - 1)))
      if (d >= today) candidate = d
    }
  }
  return candidate ? toDateStr(candidate) : null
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
