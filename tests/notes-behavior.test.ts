import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarNote, NoteItem } from '../src/types'
import { NoteWidget } from '../src/components/NoteWidget'
import { CalendarPopover } from '../src/components/CalendarPopover'
import { initLocale } from '../src/i18n'
import {
  clearSyncedCloudData,
  getCalendarNotes,
  loadNotes,
  saveCalendarNotes,
  saveNotes,
} from '../src/store/storage'
import {
  nextOccurrence,
  noteOccursOn,
  remindersForNote,
  upcomingNotes,
  upcomingReminderNotes,
} from '../src/utils/reminders'

type ChangeHandler = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  areaName: string,
) => void

const NOTES_KEY = 'lancer_notes'
const CAL_KEY = 'lancer_calendar_notes'

let store: Map<string, string>
let listeners: ChangeHandler[]

function emit(changes: Record<string, { newValue?: unknown }>, areaName = 'local'): void {
  for (const listener of [...listeners]) listener(changes, areaName)
}

function readJson<T>(key: string): T {
  return JSON.parse(store.get(key) ?? '[]') as T
}

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('note widget behavior', () => {
  let widget: NoteWidget | null = null

  beforeEach(async () => {
    store = new Map()
    listeners = []
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      writable: true,
      value: {
        runtime: {
          sendMessage: () => Promise.resolve(),
          onMessage: { addListener() {}, removeListener() {} },
          connect: () => ({ onDisconnect: { addListener() {} } }),
        },
        storage: {
          local: {
            get(key: string, cb: (result: Record<string, string>) => void) {
              const result: Record<string, string> = {}
              if (key && store.has(key)) result[key] = store.get(key)!
              cb(result)
            },
            set(obj: Record<string, string>, cb?: () => void) {
              for (const [key, value] of Object.entries(obj)) store.set(key, value)
              cb?.()
            },
            remove(key: string, cb?: () => void) {
              store.delete(key)
              cb?.()
            },
          },
          onChanged: {
            addListener(fn: ChangeHandler) { listeners.push(fn) },
            removeListener(fn: ChangeHandler) { listeners = listeners.filter(l => l !== fn) },
          },
        },
      },
    })
    await initLocale('en')
  })

  afterEach(() => {
    widget?.destroy()
    widget = null
    document.body.innerHTML = ''
    delete (globalThis as { chrome?: unknown }).chrome
  })

  it('applies remote notes after a draft loses focus', async () => {
    const local: NoteItem = { id: 'local', text: 'Local', done: false, createdAt: 1 }
    const remote: NoteItem = { id: 'remote', text: 'Remote', done: false, createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([local]))
    widget = new NoteWidget([local])
    widget.mount(document.body)

    const input = document.querySelector<HTMLInputElement>('#noteInputField')!
    input.value = 'draft'
    input.dispatchEvent(new Event('input'))
    store.set(NOTES_KEY, JSON.stringify([remote]))
    emit({ [NOTES_KEY]: { newValue: store.get(NOTES_KEY) } })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(document.querySelector('.note-text')?.textContent).toBe('Local')

    input.dispatchEvent(new Event('blur'))
    await vi.waitFor(() => expect(document.querySelector('.note-text')?.textContent).toBe('Remote'))
    expect(input.value).toBe('draft')
  })

  it('keeps focus on the checkbox after toggling a note', async () => {
    const note: NoteItem = { id: 'n1', text: 'Pay rent', done: false, createdAt: 1 }
    store.set(NOTES_KEY, JSON.stringify([note]))
    widget = new NoteWidget([note])
    widget.mount(document.body)

    document.querySelector<HTMLButtonElement>('.note-checkbox')!.click()
    await vi.waitFor(() => expect(readJson<NoteItem[]>(NOTES_KEY)[0].done).toBe(true))
    const focused = document.activeElement as HTMLElement
    expect(focused.classList.contains('note-checkbox')).toBe(true)
    expect(focused.getAttribute('aria-pressed')).toBe('true')
  })

  it('undoes a delete by id without clobbering notes added elsewhere', async () => {
    const note: NoteItem = { id: 'n1', text: 'Original', done: false, createdAt: 1 }
    const remote: NoteItem = { id: 'remote', text: 'Remote', done: false, createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([note]))
    widget = new NoteWidget([note])
    widget.mount(document.body)

    let undo: (() => void | Promise<void>) | null = null
    const captureUndo = (event: Event) => { undo = (event as CustomEvent).detail.undo }
    document.addEventListener('lancer:undo-toast', captureUndo)
    document.querySelector<HTMLButtonElement>('.note-del')!.click()
    await vi.waitFor(() => expect(readJson<NoteItem[]>(NOTES_KEY)).toHaveLength(0))

    store.set(NOTES_KEY, JSON.stringify([remote]))
    emit({ [NOTES_KEY]: { newValue: store.get(NOTES_KEY) } })
    await vi.waitFor(() => expect(document.querySelector('.note-text')?.textContent).toBe('Remote'))

    expect(undo).not.toBeNull()
    await undo!()
    await vi.waitFor(() => {
      expect(readJson<NoteItem[]>(NOTES_KEY).map(n => n.id)).toEqual(['n1', 'remote'])
    })
    document.removeEventListener('lancer:undo-toast', captureUndo)
  })

  it('undoes clear-done in place', async () => {
    const done: NoteItem = { id: 'done', text: 'Done', done: true, createdAt: 1 }
    const open: NoteItem = { id: 'open', text: 'Open', done: false, createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([done, open]))
    widget = new NoteWidget([done, open])
    widget.mount(document.body)

    let undo: (() => void | Promise<void>) | null = null
    const captureUndo = (event: Event) => { undo = (event as CustomEvent).detail.undo }
    document.addEventListener('lancer:undo-toast', captureUndo)
    document.querySelector<HTMLButtonElement>('#clearDoneBtn')!.click()
    await vi.waitFor(() => expect(readJson<NoteItem[]>(NOTES_KEY).map(n => n.id)).toEqual(['open']))

    await undo!()
    await vi.waitFor(() => {
      expect(readJson<NoteItem[]>(NOTES_KEY).map(n => n.id)).toEqual(['done', 'open'])
    })
    document.removeEventListener('lancer:undo-toast', captureUndo)
  })

  it('labels the icon-only add button', () => {
    widget = new NoteWidget([])
    widget.mount(document.body)
    const button = document.querySelector<HTMLButtonElement>('#noteSubmitBtn')!
    expect(button.getAttribute('aria-label')).toBe('Add')
    expect(button.getAttribute('title')).toBe('Add')
  })

  it('uses natural English copy for clearing completed notes', () => {
    widget = new NoteWidget([])
    widget.mount(document.body)
    expect(document.querySelector('#clearDoneBtn')?.textContent).toBe('Clear completed')
  })

  it('merges concurrent note writes by id instead of replacing them', async () => {
    const base: NoteItem[] = [{ id: 'base', text: 'Base', done: false, createdAt: 1 }]
    store.set(NOTES_KEY, JSON.stringify(base))
    const notes = await loadNotes()
    notes.push({ id: 'local', text: 'Local', done: false, createdAt: 2 })
    store.set(NOTES_KEY, JSON.stringify([
      ...base,
      { id: 'remote', text: 'Remote', done: false, createdAt: 3 },
    ]))

    await saveNotes(notes)

    expect(readJson<NoteItem[]>(NOTES_KEY).map(n => n.id)).toEqual(['base', 'local', 'remote'])
    expect(notes.map(n => n.id)).toEqual(['base', 'local', 'remote'])
  })

  it('renders legacy > text as a normal checkable note and caps added text at the storage limit', async () => {
    const legacy: NoteItem = { id: 'quote', text: '> Famous quote', done: true, createdAt: 1 }
    store.set(NOTES_KEY, JSON.stringify([legacy]))
    widget = new NoteWidget([legacy])
    widget.mount(document.body)

    const checkbox = document.querySelector<HTMLButtonElement>('.note-checkbox')
    expect(checkbox?.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('.note-text')?.textContent).toBe('> Famous quote')
    expect(document.querySelector('.note-blockquote')).toBeNull()
    checkbox!.click()
    await vi.waitFor(() => expect(readJson<NoteItem[]>(NOTES_KEY)[0].done).toBe(false))

    const input = document.querySelector<HTMLInputElement>('#noteInputField')!
    expect(input.maxLength).toBe(2000)
    input.value = 'x'.repeat(2500)
    document.querySelector<HTMLButtonElement>('#noteSubmitBtn')!.click()
    await vi.waitFor(() => expect(readJson<NoteItem[]>(NOTES_KEY)).toHaveLength(2))
    expect(readJson<NoteItem[]>(NOTES_KEY)[0].text).toHaveLength(2000)
  })
})

describe('calendar note occurrences and reminders', () => {
  const now = new Date(2026, 10, 28, 8, 0)
  const note = (overrides: Partial<CalendarNote> = {}): CalendarNote => ({
    id: 'n1', date: '2026-01-01', text: 'Note', createdAt: 1, ...overrides,
  })

  it('never rolls a future original date backwards', () => {
    expect(nextOccurrence(note({ date: '2026-12-25', recurring: 'weekly' }), now)).toBe('2026-12-25')
    expect(nextOccurrence(note({ date: '2027-01-01', recurring: 'yearly' }), now)).toBe('2027-01-01')
    expect(nextOccurrence(note({ date: '2026-01-01' }), now)).toBeNull()
  })

  it('matches recurring notes on generated dates with month-end clamping', () => {
    expect(noteOccursOn(note({ recurring: 'weekly' }), '2026-11-06')).toBe(false)
    expect(noteOccursOn(note({ recurring: 'weekly' }), '2026-11-12')).toBe(true)
    expect(noteOccursOn(note({ date: '2026-01-31', recurring: 'monthly' }), '2026-02-28')).toBe(true)
    expect(noteOccursOn(note({ date: '2024-02-29', recurring: 'yearly' }), '2026-02-28')).toBe(true)
    expect(noteOccursOn(note({ recurring: 'yearly' }), '2025-01-01')).toBe(false)
  })

  it('counts notes with a reminder firing in the badge window only', () => {
    const withReminder = note({ date: '2026-12-03', remindDays: [1, 0] })
    const tooFar = note({ id: 'far', date: '2026-12-20', remindDays: [7, 0] })
    const withoutReminder = note({ id: 'plain', date: '2026-11-29' })

    expect(upcomingNotes([withReminder, tooFar, withoutReminder], 7, now).map(o => o.note.id))
      .toEqual(['plain', 'n1'])
    expect(upcomingReminderNotes([withReminder, tooFar, withoutReminder], 7, now).map(o => o.note.id))
      .toEqual(['n1'])
    expect(remindersForNote(withReminder, now).map(r => r.offset)).toEqual([1, 0])
  })
})

describe('calendar popover notes', () => {
  let popover: CalendarPopover | null = null

  beforeEach(async () => {
    store = new Map()
    listeners = []
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      writable: true,
      value: {
        runtime: {
          sendMessage: () => Promise.resolve(),
          onMessage: { addListener() {}, removeListener() {} },
          connect: () => ({ onDisconnect: { addListener() {} } }),
        },
        storage: {
          local: {
            get(key: string, cb: (result: Record<string, string>) => void) {
              const result: Record<string, string> = {}
              if (key && store.has(key)) result[key] = store.get(key)!
              cb(result)
            },
            set(obj: Record<string, string>, cb?: () => void) {
              for (const [key, value] of Object.entries(obj)) store.set(key, value)
              cb?.()
            },
            remove(key: string, cb?: () => void) { store.delete(key); cb?.() },
          },
          onChanged: {
            addListener(fn: ChangeHandler) { listeners.push(fn) },
            removeListener(fn: ChangeHandler) { listeners = listeners.filter(l => l !== fn) },
          },
        },
      },
    })
    await clearSyncedCloudData()
    await initLocale('en')
  })

  afterEach(() => {
    popover?.destroy()
    popover = null
    document.body.innerHTML = ''
    delete (globalThis as { chrome?: unknown }).chrome
  })

  async function open(date: string): Promise<void> {
    popover = new CalendarPopover({})
    await popover['loadNotes']()
    popover.openAt(date)
  }

  it('shows recurring notes on generated dates and in the day list', async () => {
    const notes: CalendarNote[] = [
      { id: 'weekly', date: '2026-01-01', text: 'Standup', createdAt: 1, recurring: 'weekly' },
      { id: 'monthly', date: '2026-01-31', text: 'Rent', createdAt: 2, recurring: 'monthly' },
      { id: 'yearly', date: '2024-02-29', text: 'Leap day', createdAt: 3, recurring: 'yearly' },
    ]
    store.set(CAL_KEY, JSON.stringify(notes))
    await open('2026-02-28')

    expect(document.querySelector('.cal-day[data-date="2026-02-05"]')?.classList.contains('cal-has-note')).toBe(true)
    expect(document.querySelector('.cal-day[data-date="2026-02-28"]')?.classList.contains('cal-has-note')).toBe(true)
    const texts = Array.from(document.querySelectorAll('.cal-note-text')).map(el => el.textContent)
    expect(texts).toEqual(['Leap day', 'Rent'])
  })

  it('merges concurrent calendar writes and refreshes the live array', async () => {
    const base: CalendarNote[] = [
      { id: 'base', date: '2027-01-01', text: 'Base', createdAt: 1 },
    ]
    store.set(CAL_KEY, JSON.stringify(base))
    const notes = await getCalendarNotes()
    notes.push({ id: 'local', date: '2027-01-02', text: 'Local', createdAt: 2 })
    store.set(CAL_KEY, JSON.stringify([
      ...base,
      { id: 'remote', date: '2027-01-03', text: 'Remote', createdAt: 3 },
    ]))

    await saveCalendarNotes(notes)

    expect(readJson<CalendarNote[]>(CAL_KEY).map(n => n.id)).toEqual(['base', 'local', 'remote'])
    expect(notes.map(n => n.id)).toEqual(['base', 'local', 'remote'])
  })

  it('uses native labeled buttons and preserves custom reminder offsets on edit', async () => {
    const note: CalendarNote = {
      id: 'n1', date: fmt(new Date(Date.now() + 2 * 86_400_000)),
      text: 'Dentist', createdAt: 1, remindDays: [2, 5],
    }
    store.set(CAL_KEY, JSON.stringify([note]))
    await open(note.date)

    const remindBtn = document.querySelector<HTMLButtonElement>('.cal-note-remind-btn')!
    const delBtn = document.querySelector<HTMLButtonElement>('.cal-note-del')!
    expect(remindBtn.tagName).toBe('BUTTON')
    expect(remindBtn.getAttribute('aria-label')).toContain('Dentist')
    expect(delBtn.getAttribute('aria-label')).toContain('Dentist')

    remindBtn.click()
    const select = document.querySelector<HTMLSelectElement>('.cal-note-edit [data-role="remind"]')!
    expect(select.value).toBe('custom')
    document.querySelector<HTMLButtonElement>('.cal-note-edit [data-role="save"]')!.click()
    await vi.waitFor(() => {
      expect(readJson<CalendarNote[]>(CAL_KEY)[0].remindDays).toEqual([2, 5])
    })
  })

  it('caps added note text at the shared calendar limit', async () => {
    const date = fmt(new Date(Date.now() + 86_400_000))
    store.set(CAL_KEY, JSON.stringify([]))
    await open(date)
    const input = document.querySelector<HTMLTextAreaElement>('#calNoteInput')!
    expect(input.maxLength).toBe(1000)
    input.value = 'y'.repeat(1200)
    document.querySelector<HTMLButtonElement>('#calNoteAdd')!.click()
    await vi.waitFor(() => expect(readJson<CalendarNote[]>(CAL_KEY)).toHaveLength(1))
    expect(readJson<CalendarNote[]>(CAL_KEY)[0].text).toHaveLength(1000)
  })
})
