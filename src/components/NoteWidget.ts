import type { NoteItem } from '../types'
import { loadNotes, saveNotes, genId, subscribeNotesStorage } from '../store/storage'
import { IMPORT_LIMITS } from '../validation'
import { t } from '../i18n'
import { escHtml, escAttr } from '../utils/escHtml'
import { showUndoToast } from '../utils/toast'
import { restoreNoteItem, restoreRemovedNotes, type RemovedNote } from '../utils/notes'
import Sortable from 'sortablejs'

type NoteFocusRole = 'note-checkbox' | 'note-del'
interface FocusHint { id?: string; role?: NoteFocusRole }

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private sortable: Sortable | null = null
  private unsubscribeStorage: () => void = () => {}
  /** Ignore own writes and edits in progress while applying remote changes. */
  private writing = 0
  private dirty = false
  private reloadPending = false

  constructor(notes: NoteItem[]) {
    this.notes = notes
    this.el = this.build()
    this.renderItems()
    this.unsubscribeStorage = subscribeNotesStorage(() => { void this.reload() })
  }

  private async reload(): Promise<void> {
    if (this.writing > 0 || this.dirty) {
      // Remote changes arriving during a save or while drafting must be retried.
      this.reloadPending = true
      return
    }
    this.reloadPending = false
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
        <span class="widget-title">// ${escHtml(t('noteTitle'))}</span>
        <button class="widget-action" id="clearDoneBtn">${escHtml(t('clearDone'))}</button>
      </div>
      <div class="note-items" id="noteItemsContainer"></div>
      <div class="note-input-wrap">
        <input
          class="note-input"
          id="noteInputField"
          maxlength="${IMPORT_LIMITS.text}"
          placeholder="${escAttr(t('notePlaceholder'))}"
          aria-label="${escAttr(t('noteTitle'))}"
        >
        <button class="note-submit" id="noteSubmitBtn" type="button"><i class="ri-add-line" aria-hidden="true"></i></button>
      </div>
    `
    el.querySelector('#clearDoneBtn')!.addEventListener('click', () => void this.clearDone())
    el.querySelector('#noteSubmitBtn')!.addEventListener('click', () => void this.add())
    const input = el.querySelector<HTMLInputElement>('#noteInputField')!
    input.addEventListener('keydown', e => { if (e.key === 'Enter') void this.add() })
    input.addEventListener('input', () => { this.dirty = input.value.trim().length > 0 })
    input.addEventListener('blur', () => {
      this.dirty = false
      if (this.reloadPending) void this.reload()
    })
    return el
  }

  /** Mutate in place so storage.ts keeps the merge origin attached to the array. */
  private replaceNotes(next: NoteItem[]): void {
    this.notes.splice(0, this.notes.length, ...next)
  }

  private renderItems(hint?: FocusHint): void {
    const container = this.el.querySelector<HTMLElement>('#noteItemsContainer')!
    const active = document.activeElement as HTMLElement | null
    const activeItem = active?.closest<HTMLElement>('.note-item')
    const focus: FocusHint | null = hint ?? (activeItem && container.contains(activeItem)
      ? {
          id: activeItem.dataset.id,
          role: active?.classList.contains('note-del') ? 'note-del'
            : active?.classList.contains('note-checkbox') ? 'note-checkbox' : undefined,
        }
      : null)

    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
    container.innerHTML = ''
    this.notes.forEach((note, i) => {
      const item = document.createElement('div')
      item.className = 'note-item'
      item.dataset.id = note.id
      item.dataset.idx = String(i)
      const isQuote = note.text.startsWith('> ')
      const displayText = isQuote ? note.text.slice(2) : note.text
      const deleteLabel = escAttr(`${t('delete')}: ${displayText}`)
      const checkbox = `<button type="button" class="note-checkbox${note.done ? ' done' : ''}" data-idx="${i}" aria-pressed="${note.done}" aria-label="${escAttr(`${t(note.done ? 'markUndone' : 'markDone')}: ${displayText}`)}"></button>`
      const text = isQuote
        ? `<blockquote class="note-blockquote${note.done ? ' done' : ''}">${escHtml(displayText)}</blockquote>`
        : `<span class="note-text${note.done ? ' done' : ''}">${escHtml(displayText)}</span>`
      item.innerHTML = `${checkbox}${text}
        <button type="button" class="note-del" data-idx="${i}" aria-label="${deleteLabel}"><i class="ri-close-line" aria-hidden="true"></i></button>`
      item.querySelector<HTMLButtonElement>('.note-checkbox')?.addEventListener('click', () => void this.toggle(i))
      item.querySelector<HTMLButtonElement>('.note-del')!.addEventListener('click', () => void this.delete(i))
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
        this.replaceNotes(Array.from(items).map(el => this.notes[Number(el.dataset.idx)]).filter(Boolean))
        void this.persist().then(() => this.renderItems({ id: (evt.item as HTMLElement).dataset.id }))
      },
    })

    if (!focus?.id) return
    const items = Array.from(container.querySelectorAll<HTMLElement>('.note-item'))
    let targetItem = items.find(el => el.dataset.id === focus.id)
    if (!targetItem) {
      // The focused note was deleted; keep keyboard focus near its old position.
      const oldIndex = this.notes.findIndex(n => n.id === focus.id)
      targetItem = items[Math.min(Math.max(oldIndex, 0), items.length - 1)]
    }
    const target = focus.role
      ? targetItem?.querySelector<HTMLElement>(`.${focus.role}`)
      : targetItem?.querySelector<HTMLElement>('.note-checkbox, .note-del')
    target?.focus()
  }

  private async add(): Promise<void> {
    const input = this.el.querySelector<HTMLInputElement>('#noteInputField')!
    const text = input.value.trim().slice(0, IMPORT_LIMITS.text)
    if (!text) return
    this.notes.unshift({ id: genId(), text, done: false, createdAt: Date.now() })
    input.value = ''
    this.dirty = false
    await this.persist()
    this.renderItems()
  }

  private async toggle(i: number): Promise<void> {
    const note = this.notes[i]
    if (!note) return
    note.done = !note.done
    this.renderItems({ id: note.id, role: 'note-checkbox' })
    await this.persist()
  }

  private async delete(i: number): Promise<void> {
    const deleted = this.notes[i]
    if (!deleted) return
    const nextId = this.notes[i + 1]?.id ?? this.notes[i - 1]?.id
    this.notes.splice(i, 1)
    this.renderItems({ id: nextId, role: 'note-checkbox' })
    await this.persist()
    const message = `${t('delete')} ✓`
    showUndoToast(message, async () => {
      const restored = restoreNoteItem(this.notes, deleted, i)
      if (restored === this.notes) return
      this.replaceNotes(restored)
      this.renderItems({ id: deleted.id, role: 'note-checkbox' })
      await this.persist()
    })
  }

  private async clearDone(): Promise<void> {
    const removed: RemovedNote[] = this.notes
      .map((note, index) => ({ note, index }))
      .filter(entry => entry.note.done)
    if (removed.length === 0) return
    this.replaceNotes(this.notes.filter(note => !note.done))
    this.renderItems()
    await this.persist()
    const message = `${t('clearDone')} ✓`
    showUndoToast(message, async () => {
      const restored = restoreRemovedNotes(this.notes, removed)
      if (restored === this.notes) return
      this.replaceNotes(restored)
      this.renderItems()
      await this.persist()
    })
  }

  private async persist(): Promise<void> {
    this.writing++
    try {
      await saveNotes(this.notes)
    } finally {
      this.writing--
      if (this.reloadPending && !this.dirty) void this.reload()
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
