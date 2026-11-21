import type { CalendarNote, NoteItem } from '../types'
import { getCalendarNotes, saveNotes, genId, subscribeCalendarNotes } from '../store/storage'
import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'
import Sortable from 'sortablejs'

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private sortable: Sortable | null = null
  private calendarNotes: CalendarNote[] = []
  private unsubscribeCalendar: () => void = () => { }

  constructor(notes: NoteItem[]) {
    this.notes = notes
    this.el = this.build()
    this.renderItems()
    this.unsubscribeCalendar = subscribeCalendarNotes(() => { void this.loadCalendarNotes() })
    void this.loadCalendarNotes()
  }

  private async loadCalendarNotes(): Promise<void> {
    this.calendarNotes = await getCalendarNotes()
    this.renderCalendarNotes()
  }

  private renderCalendarNotes(): void {
    const container = this.el.querySelector<HTMLElement>('#noteCalendarContainer')!
    container.innerHTML = ''
    if (this.calendarNotes.length === 0) {
      container.classList.remove('visible')
      return
    }
    container.classList.add('visible')
    const head = document.createElement('div')
    head.className = 'note-calendar-head'
    head.textContent = t('noteCalendarTitle')
    container.appendChild(head)
    const list = document.createElement('div')
    list.className = 'note-calendar-list'
    for (const note of this.calendarNotes) {
      const row = document.createElement('div')
      row.className = 'note-calendar-item'
      row.title = t('noteCalendarHint')
      const date = document.createElement('span')
      date.className = 'note-calendar-date'
      date.textContent = note.date.slice(5)
      const text = document.createElement('span')
      text.className = 'note-calendar-text'
      text.textContent = note.text
      row.append(date, text)
      list.appendChild(row)
    }
    container.appendChild(list)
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
      <div class="note-calendar" id="noteCalendarContainer"></div>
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
    this.notes.forEach((note, i) => {
      const item = document.createElement('div')
      item.className = 'note-item'
      item.dataset.idx = String(i)
      const isQuote = note.text.startsWith('> ')
      const displayText = isQuote ? note.text.slice(2) : note.text
      item.innerHTML = isQuote
        ? `<blockquote class="note-blockquote${note.done ? ' done' : ''}">${escHtml(displayText)}</blockquote>
           <span class="note-del" data-idx="${i}" role="button" tabindex="0"><i class="ri-close-line" aria-hidden="true"></i></span>`
        : `<div class="note-checkbox${note.done ? ' done' : ''}" data-idx="${i}"></div>
           <span class="note-text${note.done ? ' done' : ''}">${escHtml(displayText)}</span>
           <span class="note-del" data-idx="${i}" role="button" tabindex="0"><i class="ri-close-line" aria-hidden="true"></i></span>`
      item.querySelector('.note-checkbox')?.addEventListener('click', () => this.toggle(i))
      item.querySelector('.note-del')!.addEventListener('click', () => this.delete(i))
      container.appendChild(item)
    })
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
      onMove(evt) {
        return evt.to === container
      },
      onStart: () => { document.documentElement.classList.add('is-dragging') },
      onEnd: (evt: Sortable.SortableEvent) => {
        document.documentElement.classList.remove('is-dragging')
        if (evt.to !== container) {
          this.renderItems()
          return
        }
        const items = container.querySelectorAll<HTMLElement>('.note-item')
        this.notes = Array.from(items).map((el) => this.notes[Number(el.dataset.idx)]).filter(Boolean)
        this.persist()
        this.renderItems()
      },
    })
  }

  private add(): void {
    const input = this.el.querySelector<HTMLInputElement>('#noteInputField')!
    const text = input.value.trim()
    if (!text) return
    this.notes.unshift({ id: genId(), text, done: false, createdAt: Date.now() })
    this.persist()
    this.renderItems()
    input.value = ''
  }

  private toggle(i: number): void {
    this.notes[i].done = !this.notes[i].done
    this.persist()
    this.renderItems()
  }

  private delete(i: number): void {
    this.notes.splice(i, 1)
    this.persist()
    this.renderItems()
  }

  private clearDone(): void {
    this.notes = this.notes.filter(n => !n.done)
    this.persist()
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

