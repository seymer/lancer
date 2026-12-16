import type { NoteItem } from '../types'
import { loadNotes, saveNotes, genId, subscribeNotesStorage } from '../store/storage'
import { t } from '../i18n'
import { escHtml, escAttr } from '../utils/escHtml'
import { showUndoToast } from '../utils/toast'
import { restoreNoteItem } from '../utils/notes'
import { IMPORT_LIMITS } from '../validation'
import Sortable from 'sortablejs'

type NoteFocusRole = 'note-text' | 'note-del' | 'note-edit' | 'note-save' | 'note-cancel'
interface FocusHint { id?: string; index?: number; role?: NoteFocusRole }
interface EditingNote { id: string; draft: string }

/** Notes share the backup text limit so an edit can never create unexportable data. */
const NOTE_TEXT_LIMIT = IMPORT_LIMITS.text
/** Only surface the character count when the remaining room is worth seeing. */
const NOTE_COUNTER_GAP = 200

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private sortable: Sortable | null = null
  private unsubscribeStorage: () => void = () => {}
  /** Ignore own writes and edits in progress while applying remote changes. */
  private writing = 0
  private dirty = false
  private reloadPending = false
  private editing: EditingNote | null = null

  constructor(notes: NoteItem[]) {
    this.notes = notes
    this.el = this.build()
    this.renderItems()
    this.unsubscribeStorage = subscribeNotesStorage(() => { void this.reload() })
  }

  private async reload(): Promise<void> {
    if (this.writing > 0 || this.dirty || this.editing) {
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
        <h2 class="widget-title">${escHtml(t('noteTitle'))}</h2>
      </div>
      <div class="note-items" id="noteItemsContainer"></div>
      <div class="note-compose">
        <div class="note-input-wrap">
          <textarea
            class="note-input"
            id="noteInputField"
            rows="1"
            maxlength="${NOTE_TEXT_LIMIT}"
            placeholder="${escAttr(t('notePlaceholder'))}"
            aria-label="${escAttr(t('noteInputLabel'))}"
          ></textarea>
          <button class="note-submit" id="noteSubmitBtn" type="button" aria-label="${escAttr(t('add'))}" title="${escAttr(t('add'))}"><i class="ri-add-line" aria-hidden="true"></i></button>
        </div>
        <div class="note-counter" id="noteCounter" hidden>0/${NOTE_TEXT_LIMIT}</div>
      </div>
    `
    const input = el.querySelector<HTMLTextAreaElement>('#noteInputField')!
    const counter = el.querySelector<HTMLElement>('#noteCounter')!
    const syncCounter = () => {
      const used = input.value.length
      counter.textContent = `${used}/${NOTE_TEXT_LIMIT}`
      counter.hidden = used < NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP
      counter.classList.toggle('is-near-limit', used >= NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP)
      this.dirty = input.value.trim().length > 0
    }
    el.querySelector('#noteSubmitBtn')!.addEventListener('click', () => void this.add())
    input.addEventListener('input', () => {
      syncCounter()
      this.resize(input, 32, 120)
    })
    input.addEventListener('keydown', e => {
      // Shift+Enter inserts a line break; Enter saves, matching the old shortcut.
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      void this.add()
    })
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

  private renderItems(hint?: FocusHint | null): void {
    const container = this.el.querySelector<HTMLElement>('#noteItemsContainer')!
    const active = document.activeElement as HTMLElement | null
    const activeItem = active?.closest<HTMLElement>('.note-item')
    const focus: FocusHint | null = hint !== undefined
      ? hint
      : activeItem && container.contains(activeItem)
        ? {
            id: activeItem.dataset.id,
            index: Number(activeItem.dataset.idx),
            role: active?.classList.contains('note-del') ? 'note-del'
              : active?.classList.contains('note-text') ? 'note-text'
                : active?.classList.contains('note-edit-input') ? 'note-edit'
                  : active?.classList.contains('note-edit-save') ? 'note-save'
                    : active?.classList.contains('note-edit-cancel') ? 'note-cancel'
                      : undefined,
          }
        : null

    if (this.editing && !this.notes.some(note => note.id === this.editing!.id)) {
      this.editing = null
    }

    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
    container.innerHTML = ''
    if (this.notes.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'note-empty'
      empty.innerHTML = `<i class="ri-sticky-note-line" aria-hidden="true"></i><span>${escHtml(t('noteEmpty'))}</span>`
      container.appendChild(empty)
    }
    this.notes.forEach((note, i) => {
      if (this.editing?.id === note.id) {
        const item = this.buildEditor(note)
        container.appendChild(item)
        const editor = item.querySelector<HTMLTextAreaElement>('.note-edit-input')
        if (editor) this.resize(editor, 64, 180)
      } else {
        container.appendChild(this.buildRow(note, i))
      }
    })
    this.sortable = Sortable.create(container, {
      draggable: '.note-item:not(.is-editing)',
      group: { name: 'note-items', pull: false, put: false },
      forceFallback: true,
      fallbackTolerance: 6,
      filter: '.note-del',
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
        void this.persist().then(() => this.renderItems({ id: (evt.item as HTMLElement).dataset.id, role: 'note-text' }))
      },
    })

    if (!focus?.id) return
    const items = Array.from(container.querySelectorAll<HTMLElement>('.note-item'))
    let targetItem = items.find(el => el.dataset.id === focus.id)
    if (!targetItem) {
      // The focused note disappeared; keep keyboard focus near its old position.
      const oldIndex = focus.index ?? this.notes.findIndex(n => n.id === focus.id)
      targetItem = items[Math.min(Math.max(oldIndex, 0), items.length - 1)]
    }
    const target = focus.role
      ? targetItem?.querySelector<HTMLElement>(this.roleSelector(focus.role))
      : targetItem?.querySelector<HTMLElement>('.note-text, .note-del')
    if (!target) {
      this.el.querySelector<HTMLTextAreaElement>('#noteInputField')?.focus()
      return
    }
    target.focus()
    if (target instanceof HTMLTextAreaElement && focus.role === 'note-edit') {
      target.setSelectionRange(target.value.length, target.value.length)
    }
  }

  private roleSelector(role: NoteFocusRole): string {
    switch (role) {
      case 'note-text': return '.note-text'
      case 'note-del': return '.note-del'
      case 'note-save': return '.note-edit-save'
      case 'note-cancel': return '.note-edit-cancel'
      default: return '.note-edit-input'
    }
  }

  private buildRow(note: NoteItem, index: number): HTMLElement {
    const item = document.createElement('div')
    item.className = 'note-item'
    item.dataset.id = note.id
    item.dataset.idx = String(index)
    const label = compactNoteText(note.text)
    item.innerHTML = `
      <button type="button" class="note-text" data-idx="${index}" title="${escAttr(t('editNote'))}" aria-label="${escAttr(`${t('editNote')}: ${label}`)}">${escHtml(note.text)}</button>
      <button type="button" class="note-del" data-idx="${index}" aria-label="${escAttr(`${t('delete')}: ${label}`)}"><i class="ri-close-line" aria-hidden="true"></i></button>
    `
    item.querySelector<HTMLButtonElement>('.note-text')!.addEventListener('click', () => this.openEditor(note.id))
    item.querySelector<HTMLButtonElement>('.note-del')!.addEventListener('click', () => void this.delete(index))
    return item
  }

  private buildEditor(note: NoteItem): HTMLElement {
    const item = document.createElement('div')
    item.className = 'note-item is-editing'
    item.dataset.id = note.id
    item.dataset.idx = String(this.notes.findIndex(entry => entry.id === note.id))
    item.innerHTML = `
      <div class="note-editor">
        <textarea class="note-edit-input" rows="3" maxlength="${NOTE_TEXT_LIMIT}" aria-label="${escAttr(t('editNote'))}">${escHtml(this.editing?.draft ?? note.text)}</textarea>
        <div class="note-edit-actions">
          <button type="button" class="note-edit-btn note-edit-cancel">${escHtml(t('cancel'))}</button>
          <button type="button" class="note-edit-btn note-edit-save">${escHtml(t('save'))}</button>
        </div>
      </div>
    `
    const editor = item.querySelector<HTMLElement>('.note-editor')!
    const input = item.querySelector<HTMLTextAreaElement>('.note-edit-input')!
    input.addEventListener('input', () => {
      if (this.editing?.id !== note.id) return
      this.editing.draft = input.value
      this.resize(input, 64, 180)
    })
    input.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        this.cancelEdit()
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        void this.saveEdit()
      }
    })
    // Clicking elsewhere or tabbing out saves, so a draft is never silently
    // stranded. Deferring one tick lets a click on Save/Cancel (or another
    // note) run first instead of racing a rerender.
    editor.addEventListener('focusout', () => {
      window.setTimeout(() => {
        if (this.editing?.id !== note.id) return
        if (editor.contains(document.activeElement)) return
        void this.saveEdit(false)
      }, 0)
    })
    item.querySelector('.note-edit-save')!.addEventListener('click', () => void this.saveEdit())
    item.querySelector('.note-edit-cancel')!.addEventListener('click', () => this.cancelEdit())
    return item
  }

  private resize(input: HTMLTextAreaElement, min: number, max: number): void {
    input.style.height = 'auto'
    input.style.height = `${Math.min(Math.max(input.scrollHeight, min), max)}px`
  }

  private openEditor(id: string): void {
    const note = this.notes.find(n => n.id === id)
    if (!note) return
    // A click on another note arrives after its editor's focusout. Programmatic
    // switches still commit the open draft instead of dropping it.
    if (this.editing && this.editing.id !== id && this.commitDraft(this.editing)) {
      void this.persist()
    }
    this.editing = { id, draft: note.text }
    this.renderItems({ id, role: 'note-edit' })
  }

  private commitDraft(editing: EditingNote): boolean {
    const note = this.notes.find(item => item.id === editing.id)
    if (!note) return false
    const text = editing.draft.trim().slice(0, NOTE_TEXT_LIMIT)
    if (!text || text === note.text) return false
    note.text = text
    return true
  }

  private async saveEdit(restoreFocus = true): Promise<void> {
    const editing = this.editing
    if (!editing) return
    const note = this.notes.find(n => n.id === editing.id)
    const changed = this.commitDraft(editing)
    this.editing = null
    if (!note) {
      this.renderItems()
      return
    }
    this.renderItems(restoreFocus ? { id: note.id, role: 'note-text' } : null)
    if (changed) await this.persist()
    else if (this.reloadPending && !this.dirty) void this.reload()
  }

  private cancelEdit(): void {
    if (!this.editing) return
    const id = this.editing.id
    this.editing = null
    this.renderItems({ id, role: 'note-text' })
    if (this.reloadPending && !this.dirty) void this.reload()
  }

  private async add(): Promise<void> {
    const input = this.el.querySelector<HTMLTextAreaElement>('#noteInputField')!
    const text = input.value.trim().slice(0, NOTE_TEXT_LIMIT)
    if (!text) return
    this.notes.unshift({ id: genId(), text, createdAt: Date.now() })
    input.value = ''
    this.dirty = false
    this.resize(input, 32, 120)
    const counter = this.el.querySelector<HTMLElement>('#noteCounter')!
    counter.textContent = `0/${NOTE_TEXT_LIMIT}`
    counter.hidden = true
    counter.classList.remove('is-near-limit')
    await this.persist()
    this.renderItems()
  }

  private async delete(i: number): Promise<void> {
    const deleted = this.notes[i]
    if (!deleted) return
    if (this.editing?.id === deleted.id) this.editing = null
    const nextId = this.notes[i + 1]?.id ?? this.notes[i - 1]?.id
    this.notes.splice(i, 1)
    this.renderItems(nextId ? { id: nextId, role: 'note-text' } : null)
    if (!nextId) this.el.querySelector<HTMLTextAreaElement>('#noteInputField')?.focus()
    await this.persist()
    const message = `${t('delete')} ✓`
    showUndoToast(message, async () => {
      const restored = restoreNoteItem(this.notes, deleted, i)
      if (restored === this.notes) return
      this.replaceNotes(restored)
      this.renderItems({ id: deleted.id, role: 'note-text' })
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
    this.editing = null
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

/** Keep delete labels readable when the note itself is long. */
function compactNoteText(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(compact)
  return chars.length > 80 ? `${chars.slice(0, 80).join('')}…` : compact
}
