import type { CalendarNote, NoteItem } from '../types'
import { getCalendarNotes, getNoteOrder, saveNotes, saveNoteOrder, genId, subscribeCalendarNotes } from '../store/storage'
import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'
import Sortable from 'sortablejs'

interface NoteEntry {
  kind: 'note' | 'calendar'
  id: string
  note: NoteItem | CalendarNote
}

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private sortable: Sortable | null = null
  private calendarNotes: CalendarNote[] = []
  private noteOrder: string[] = []
  private unsubscribeCalendar: () => void = () => { }

  constructor(notes: NoteItem[]) {
    this.notes = notes
    this.el = this.build()
    this.unsubscribeCalendar = subscribeCalendarNotes(() => { void this.loadCalendarNotes() })
    void this.loadCalendarNotes()
    void this.loadOrder()
    this.renderItems()
  }

  private async loadCalendarNotes(): Promise<void> {
    this.calendarNotes = await getCalendarNotes()
    this.renderItems()
  }

  private async loadOrder(): Promise<void> {
    this.noteOrder = await getNoteOrder()
    this.renderItems()
  }

  private orderedEntries(): NoteEntry[] {
    const byId = new Map<string, NoteEntry>()
    for (const note of this.notes) byId.set(note.id, { kind: 'note', id: note.id, note })
    for (const note of this.calendarNotes) byId.set(note.id, { kind: 'calendar', id: note.id, note })

    const entries: NoteEntry[] = []
    const seen = new Set<string>()

    // Unordered calendar notes go on top: new notes are visible immediately.
    const sortedCalendar = [...this.calendarNotes].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    for (const note of sortedCalendar) {
      if (!this.noteOrder.includes(note.id) && !seen.has(note.id)) {
        entries.push(byId.get(note.id)!)
        seen.add(note.id)
      }
    }
    for (const id of this.noteOrder) {
      const entry = byId.get(id)
      if (entry && !seen.has(id)) {
        entries.push(entry)
        seen.add(id)
      }
    }
    // Remaining plain notes keep their original order.
    for (const note of this.notes) {
      if (!seen.has(note.id)) entries.push(byId.get(note.id)!)
    }
    return entries
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-note'
    el.innerHTML = `
      <div class="widget-header">
        <span class="widget-title">// ${t('noteTitle')}</span>
        <button class="widget-action" id="clearDoneBtn">${t('clearDone')}</button>
      </div>
      <div class="note-items" id="noteItemsContainer"></div>
      <div class="note-input-wrap">
        <input
          class="note-input"
          id="noteInputField"
          placeholder="${t('notePlaceholder')}"
          aria-label="${t('noteTitle')}"
        >
        <button class="note-submit" id="noteSubmitBtn" type="button"><i class="ri-add-line" aria-hidden="true"></i></button>
      </div>
    `
    el.querySelector('#clearDoneBtn')!.addEventListener('click', () => this.clearDone())
    el.querySelector('#noteSubmitBtn')!.addEventListener('click', () => this.add())
    el.querySelector<HTMLInputElement>('#noteInputField')!
      .addEventListener('keydown', e => { if (e.key === 'Enter') this.add() })
    return el
  }

  private renderItems(): void {
    const container = this.el.querySelector<HTMLElement>('#noteItemsContainer')!
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
    container.innerHTML = ''
    for (const entry of this.orderedEntries()) {
      container.appendChild(entry.kind === 'calendar'
        ? this.buildCalendarRow(entry.note as CalendarNote)
        : this.buildNoteRow(entry.note as NoteItem))
    }
    this.sortable = Sortable.create(container, {
      draggable: '.note-item',
      group: { name: 'note-items', pull: false, put: false },
      forceFallback: true,
      fallbackTolerance: 6,
      filter: '.note-checkbox, .note-del',
      preventOnFilter: false,
      animation: 150,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      onMove(evt) { return evt.to === container },
      onStart: () => { document.documentElement.classList.add('is-dragging') },
      onEnd: (evt: Sortable.SortableEvent) => {
        document.documentElement.classList.remove('is-dragging')
        if (evt.to !== container) {
          this.renderItems()
          return
        }
        const items = container.querySelectorAll<HTMLElement>('.note-item')
        this.noteOrder = Array.from(items).map(el => el.dataset.id!).filter(Boolean)
        void saveNoteOrder(this.noteOrder)
        this.renderItems()
      },
    })
  }

  private buildNoteRow(note: NoteItem): HTMLElement {
    const item = document.createElement('div')
    item.className = 'note-item'
    item.dataset.id = note.id
    item.dataset.kind = 'note'
    const isQuote = note.text.startsWith('> ')
    const displayText = isQuote ? note.text.slice(2) : note.text
    item.innerHTML = isQuote
      ? `<blockquote class="note-blockquote${note.done ? ' done' : ''}">${escHtml(displayText)}</blockquote>
         <span class="note-del" role="button" tabindex="0"><i class="ri-close-line" aria-hidden="true"></i></span>`
      : `<div class="note-checkbox${note.done ? ' done' : ''}"></div>
         <span class="note-text${note.done ? ' done' : ''}">${escHtml(displayText)}</span>
         <span class="note-del" role="button" tabindex="0"><i class="ri-close-line" aria-hidden="true"></i></span>`
    item.querySelector('.note-checkbox')?.addEventListener('click', () => this.toggle(note.id))
    item.querySelector('.note-del')!.addEventListener('click', () => this.delete(note.id))
    return item
  }

  private buildCalendarRow(note: CalendarNote): HTMLElement {
    const item = document.createElement('div')
    item.className = 'note-item note-item-calendar'
    item.dataset.id = note.id
    item.dataset.kind = 'calendar'
    item.title = t('noteCalendarHint')
    const date = document.createElement('span')
    date.className = 'note-calendar-date'
    date.textContent = note.date.slice(5)
    const text = document.createElement('span')
    text.className = 'note-calendar-text'
    text.textContent = note.text
    item.append(date, text)
    return item
  }

  private add(): void {
    const input = this.el.querySelector<HTMLInputElement>('#noteInputField')!
    const text = input.value.trim()
    if (!text) return
    const note: NoteItem = { id: genId(), text, done: false, createdAt: Date.now() }
    this.notes.unshift(note)
    this.noteOrder.unshift(note.id)
    this.persist()
    void saveNoteOrder(this.noteOrder)
    this.renderItems()
    input.value = ''
  }

  private toggle(id: string): void {
    const note = this.notes.find(n => n.id === id)
    if (note) note.done = !note.done
    this.persist()
    this.renderItems()
  }

  private delete(id: string): void {
    this.notes = this.notes.filter(n => n.id !== id)
    this.noteOrder = this.noteOrder.filter(x => x !== id)
    this.persist()
    void saveNoteOrder(this.noteOrder)
    this.renderItems()
  }

  private clearDone(): void {
    const removed = new Set(this.notes.filter(n => n.done).map(n => n.id))
    this.notes = this.notes.filter(n => !n.done)
    this.noteOrder = this.noteOrder.filter(id => !removed.has(id))
    this.persist()
    void saveNoteOrder(this.noteOrder)
    this.renderItems()
  }

  private persist(): void {
    saveNotes(this.notes)
  }

  destroy(): void {
    this.unsubscribeCalendar()
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}
