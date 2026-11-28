import type { NoteItem } from '../types'
import { loadNotes, saveNotes, genId, subscribeNotesStorage } from '../store/storage'
import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'
import { createReorderHandle } from './reorderA11y'
import Sortable from 'sortablejs'

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private sortable: Sortable | null = null
  private unsubscribeStorage: () => void = () => {}
  /** Ignore our own storage writes, and edits in progress, while reloading. */
  private writing = 0
  private dirty = false

  constructor(notes: NoteItem[]) {
    this.notes = notes
    this.el = this.build()
    this.renderItems()
    this.unsubscribeStorage = subscribeNotesStorage(() => { void this.reload() })
  }

  private async reload(): Promise<void> {
    if (this.writing > 0 || this.dirty) return
    const notes = await loadNotes()
    if (JSON.stringify(notes) === JSON.stringify(this.notes)) return
    this.notes = notes
    this.renderItems()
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
    el.querySelector('#clearDoneBtn')!.addEventListener('click', () => void this.clearDone())
    el.querySelector('#noteSubmitBtn')!.addEventListener('click', () => void this.add())
    el.querySelector<HTMLInputElement>('#noteInputField')!
      .addEventListener('keydown', e => { if (e.key === 'Enter') void this.add() })
    el.querySelector<HTMLInputElement>('#noteInputField')!
      .addEventListener('input', e => { this.dirty = !!(e.target as HTMLInputElement).value.trim() })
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
      const deleteLabel = escHtml(`${t('delete')}: ${displayText}`)
      item.innerHTML = isQuote
        ? `<blockquote class="note-blockquote${note.done ? ' done' : ''}">${escHtml(displayText)}</blockquote>
           <button type="button" class="note-del" data-idx="${i}" aria-label="${deleteLabel}"><i class="ri-close-line" aria-hidden="true"></i></button>`
        : `<button type="button" class="note-checkbox${note.done ? ' done' : ''}" data-idx="${i}" aria-pressed="${note.done}" aria-label="${escHtml(`${t(note.done ? 'markUndone' : 'markDone')}: ${displayText}`)}"></button>
           <span class="note-text${note.done ? ' done' : ''}">${escHtml(displayText)}</span>
           <button type="button" class="note-del" data-idx="${i}" aria-label="${deleteLabel}"><i class="ri-close-line" aria-hidden="true"></i></button>`
      item.querySelector<HTMLButtonElement>('.note-checkbox')?.addEventListener('click', () => void this.toggle(i))
      item.querySelector<HTMLButtonElement>('.note-del')!.addEventListener('click', () => void this.delete(i))
      item.prepend(createReorderHandle('note-drag-handle', t('dragToReorder'), {
        getIndex: () => i,
        getCount: () => this.notes.length,
        onMove: (from, to) => {
          const [moved] = this.notes.splice(from, 1)
          this.notes.splice(to, 0, moved)
          void this.persist().then(() => {
            this.renderItems()
            this.el.querySelectorAll<HTMLElement>('.note-drag-handle')[to]?.focus()
          })
        },
      }))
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
        void this.persist().then(() => this.renderItems())
      },
    })
  }

  private async add(): Promise<void> {
    const input = this.el.querySelector<HTMLInputElement>('#noteInputField')!
    const text = input.value.trim()
    if (!text) return
    this.notes.unshift({ id: genId(), text, done: false, createdAt: Date.now() })
    input.value = ''
    this.dirty = false
    await this.persist()
    this.renderItems()
  }

  private async toggle(i: number): Promise<void> {
    this.notes[i].done = !this.notes[i].done
    this.renderItems()
    await this.persist()
  }

  private async delete(i: number): Promise<void> {
    this.notes.splice(i, 1)
    this.renderItems()
    await this.persist()
  }

  private async clearDone(): Promise<void> {
    this.notes = this.notes.filter(n => !n.done)
    this.renderItems()
    await this.persist()
  }

  private async persist(): Promise<void> {
    this.writing++
    try {
      await saveNotes(this.notes)
    } finally {
      this.writing--
    }
  }

  destroy(): void {
    this.unsubscribeStorage()
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}
