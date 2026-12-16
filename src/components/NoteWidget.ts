import type { NoteItem } from '../types'
import { loadNotes, saveNotes, genId, subscribeNotesStorage } from '../store/storage'
import { t, getLocale } from '../i18n'
import { escHtml, escAttr } from '../utils/escHtml'
import { showUndoToast } from '../utils/toast'
import { restoreNoteItem } from '../utils/notes'
import { formatRelativeTime } from '../utils/time'
import { IMPORT_LIMITS } from '../validation'
import { WidgetFocusShell } from './WidgetFocusShell'
import Sortable from 'sortablejs'

type NoteFocusRole = 'note-text' | 'note-del' | 'note-edit' | 'note-save' | 'note-cancel'
interface FocusHint { id?: string; index?: number; role?: NoteFocusRole }
interface EditingNote { id: string; draft: string }

/** Notes share the backup text limit so an edit can never create unexportable data. */
const NOTE_TEXT_LIMIT = IMPORT_LIMITS.text
/** Only surface the character count when the remaining room is worth seeing. */
const NOTE_COUNTER_GAP = 200
const SIDEBAR_COMPOSER_MIN = 32
const SIDEBAR_COMPOSER_MAX = 120
const WORKBENCH_COMPOSER_MIN = 140
const WORKBENCH_COMPOSER_MAX = 300

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private sortable: Sortable | null = null
  private wbSortable: Sortable | null = null
  private shell = new WidgetFocusShell()
  private wbQuery = ''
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
        <div class="widget-title-row">
          <h2 class="widget-title">${escHtml(t('noteTitle'))}</h2>
          <button type="button" class="widget-expand-btn" id="noteExpandBtn" aria-label="${escAttr(t('widgetExpand'))}" title="${escAttr(t('widgetExpand'))}" aria-haspopup="dialog"><i class="ri-expand-diagonal-line" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="note-items" id="noteItemsContainer"></div>
      <div class="note-compose">
        <div class="note-input-wrap">
          <textarea
            class="note-input"
            id="noteInputField"
            rows="1"
            maxlength="${NOTE_TEXT_LIMIT}"
            data-min="${SIDEBAR_COMPOSER_MIN}"
            data-max="${SIDEBAR_COMPOSER_MAX}"
            placeholder="${escAttr(t('notePlaceholder'))}"
            aria-label="${escAttr(t('noteInputLabel'))}"
          ></textarea>
          <button class="note-submit" id="noteSubmitBtn" type="button" aria-label="${escAttr(t('add'))}" title="${escAttr(t('add'))}"><i class="ri-add-line" aria-hidden="true"></i></button>
        </div>
        <div class="note-counter" id="noteCounter" hidden>0/${NOTE_TEXT_LIMIT}</div>
      </div>
    `
    this.bindComposer(el)
    el.querySelector('#noteExpandBtn')!.addEventListener('click', () => this.openWorkbench())
    return el
  }

  /** Wire a composer (sidebar or workbench): counter, Enter-to-add and auto height. */
  private bindComposer(root: HTMLElement): void {
    const input = root.querySelector<HTMLTextAreaElement>('.note-input')!
    const counter = root.querySelector<HTMLElement>('.note-counter')!
    const submit = root.querySelector<HTMLButtonElement>('.note-submit, .note-wb-add')!
    const syncCounter = () => {
      const used = input.value.length
      counter.textContent = `${used}/${NOTE_TEXT_LIMIT}`
      counter.hidden = used < NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP
      counter.classList.toggle('is-near-limit', used >= NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP)
      this.dirty = input.value.trim().length > 0
    }
    submit.addEventListener('click', () => void this.add())
    input.addEventListener('input', () => {
      syncCounter()
      const [min, max] = this.composerBounds(input)
      this.resize(input, min, max)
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
  }

  private composerBounds(input: HTMLTextAreaElement): [number, number] {
    const min = Number(input.dataset.min) || SIDEBAR_COMPOSER_MIN
    const max = Number(input.dataset.max) || SIDEBAR_COMPOSER_MAX
    return [min, max]
  }

  private resetComposer(input: HTMLTextAreaElement): void {
    input.value = ''
    const [min, max] = this.composerBounds(input)
    this.resize(input, min, max)
    const counter = input.closest('.note-compose, .note-wb-compose')?.querySelector<HTMLElement>('.note-counter')
    if (counter) {
      counter.textContent = `0/${NOTE_TEXT_LIMIT}`
      counter.hidden = true
      counter.classList.remove('is-near-limit')
    }
  }

  /** The root that currently owns interaction: the workbench when open, else the sidebar. */
  private activeRoot(): HTMLElement {
    return this.shell.isOpen && this.shell.body ? this.shell.body : this.el
  }

  /** Mutate in place so storage.ts keeps the merge origin attached to the array. */
  private replaceNotes(next: NoteItem[]): void {
    this.notes.splice(0, this.notes.length, ...next)
  }

  private renderItems(hint?: FocusHint | null): void {
    const root = this.activeRoot()
    const active = document.activeElement as HTMLElement | null
    const activeItem = active?.closest<HTMLElement>('.note-item')
    const focus: FocusHint | null = hint !== undefined
      ? hint
      : activeItem && root.contains(activeItem)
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

    this.renderSidebarList()
    if (this.shell.isOpen) this.renderWorkbenchList()

    if (!focus?.id) return
    this.applyFocus(root, focus)
  }

  private applyFocus(root: HTMLElement, focus: FocusHint): void {
    const container = root === this.el
      ? this.el.querySelector<HTMLElement>('#noteItemsContainer')!
      : root.querySelector<HTMLElement>('.note-wb-list')!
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
      this.composerInput(root)?.focus()
      return
    }
    target.focus()
    if (target instanceof HTMLTextAreaElement && focus.role === 'note-edit') {
      target.setSelectionRange(target.value.length, target.value.length)
    }
  }

  private composerInput(root: HTMLElement): HTMLTextAreaElement | null {
    return root.querySelector<HTMLTextAreaElement>('.note-input')
  }

  private renderSidebarList(): void {
    const container = this.el.querySelector<HTMLElement>('#noteItemsContainer')!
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
        const item = this.buildEditor(note, false)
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
  }

  private renderWorkbenchList(): void {
    const body = this.shell.body
    if (!body) return
    const totalChars = this.notes.reduce((sum, note) => sum + Array.from(note.text).length, 0)
    this.shell.setSummary(t('noteWorkbenchSummary', {
      count: String(this.notes.length),
      chars: String(totalChars),
    }))

    const listEl = body.querySelector<HTMLElement>('.note-wb-list')!
    const countEl = body.querySelector<HTMLElement>('.note-wb-count')!
    const query = this.wbQuery.trim().toLowerCase()
    const visible = this.notes
      .map((note, index) => ({ note, index }))
      .filter(({ note }) => !query || note.text.toLowerCase().includes(query))
    countEl.hidden = !query
    countEl.textContent = query ? `${visible.length}/${this.notes.length}` : ''

    if (this.wbSortable) {
      this.wbSortable.destroy()
      this.wbSortable = null
    }
    listEl.innerHTML = ''
    listEl.classList.toggle('is-filtered', Boolean(query))

    if (this.notes.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'note-wb-empty'
      empty.innerHTML = `<i class="ri-sticky-note-line" aria-hidden="true"></i><span>${escHtml(t('noteWorkbenchEmpty'))}</span>`
      listEl.appendChild(empty)
      return
    }
    if (visible.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'note-wb-empty'
      empty.innerHTML = `<i class="ri-search-line" aria-hidden="true"></i><span>${escHtml(t('noteSearchEmpty'))}</span>`
      listEl.appendChild(empty)
      return
    }
    for (const { note, index } of visible) {
      if (this.editing?.id === note.id) {
        const item = this.buildEditor(note, true)
        listEl.appendChild(item)
        const editor = item.querySelector<HTMLTextAreaElement>('.note-edit-input')
        if (editor) this.resize(editor, 120, 320)
      } else {
        listEl.appendChild(this.buildWorkbenchRow(note, index))
      }
    }
    this.wbSortable = Sortable.create(listEl, {
      draggable: '.note-item:not(.is-editing)',
      group: { name: 'note-items-wb', pull: false, put: false },
      disabled: Boolean(query),
      forceFallback: true,
      fallbackTolerance: 6,
      filter: '.note-del',
      preventOnFilter: false,
      animation: 150,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      onMove(evt) {
        return evt.to === listEl
      },
      onStart: () => { document.documentElement.classList.add('is-dragging') },
      onEnd: (evt: Sortable.SortableEvent) => {
        document.documentElement.classList.remove('is-dragging')
        if (evt.to !== listEl) {
          this.renderItems()
          return
        }
        const items = listEl.querySelectorAll<HTMLElement>('.note-item')
        this.replaceNotes(Array.from(items).map(el => this.notes[Number(el.dataset.idx)]).filter(Boolean))
        void this.persist().then(() => this.renderItems({ id: (evt.item as HTMLElement).dataset.id, role: 'note-text' }))
      },
    })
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

  private buildWorkbenchRow(note: NoteItem, index: number): HTMLElement {
    const item = document.createElement('div')
    item.className = 'note-item note-item--wb'
    item.dataset.id = note.id
    item.dataset.idx = String(index)
    const label = compactNoteText(note.text)
    const chars = Array.from(note.text).length
    const relative = formatRelativeTime(note.createdAt, getLocale())
    const absolute = new Date(note.createdAt).toLocaleString()
    item.innerHTML = `
      <div class="note-wb-main-col">
        <button type="button" class="note-text" data-idx="${index}" title="${escAttr(t('editNote'))}" aria-label="${escAttr(`${t('editNote')}: ${label}`)}">${escHtml(note.text)}</button>
        <div class="note-wb-meta">
          <span class="note-wb-time" title="${escAttr(absolute)}">${escHtml(relative)}</span>
          <span class="note-wb-meta-dot">${escHtml(t('noteChars', { count: String(chars) }))}</span>
        </div>
      </div>
      <button type="button" class="note-del" data-idx="${index}" aria-label="${escAttr(`${t('delete')}: ${label}`)}"><i class="ri-close-line" aria-hidden="true"></i></button>
    `
    item.querySelector<HTMLButtonElement>('.note-text')!.addEventListener('click', () => this.openEditor(note.id))
    item.querySelector<HTMLButtonElement>('.note-del')!.addEventListener('click', () => void this.delete(index))
    return item
  }

  private buildEditor(note: NoteItem, workbench: boolean): HTMLElement {
    const item = document.createElement('div')
    item.className = `note-item${workbench ? ' note-item--wb' : ''} is-editing`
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
      this.resize(input, workbench ? 120 : 64, workbench ? 320 : 180)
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
    const root = this.activeRoot()
    const input = this.composerInput(root)
    if (!input) return
    const text = input.value.trim().slice(0, NOTE_TEXT_LIMIT)
    if (!text) return
    this.notes.unshift({ id: genId(), text, createdAt: Date.now() })
    this.dirty = false
    this.resetComposer(input)
    if (this.shell.isOpen) {
      // Keep the sidebar composer mirroring the workbench draft in step.
      const sideInput = this.composerInput(this.el)
      if (sideInput) this.resetComposer(sideInput)
    }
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
    if (!nextId) this.composerInput(this.activeRoot())?.focus()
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

  private openWorkbench(): void {
    if (this.shell.isOpen) return
    const body = this.shell.open({
      id: 'noteFocus',
      title: t('noteTitle'),
      icon: 'ri-sticky-note-line',
      dialogClass: 'widget-focus-dialog--note',
      initialFocus: (root) => root.querySelector<HTMLElement>('.note-wb-compose .note-input'),
      // Escape cancels an open editor first; only an idle workbench closes.
      beforeEscape: () => {
        if (!this.editing) return false
        this.cancelEdit()
        return true
      },
      onClose: () => {
        if (this.wbSortable) {
          this.wbSortable.destroy()
          this.wbSortable = null
        }
        this.wbQuery = ''
      },
    })
    body.innerHTML = `
      <div class="note-wb">
        <div class="note-wb-main">
          <div class="note-wb-toolbar">
            <div class="note-wb-search">
              <i class="ri-search-line" aria-hidden="true"></i>
              <input type="search" class="note-wb-search-input" placeholder="${escAttr(t('noteSearchPlaceholder'))}" aria-label="${escAttr(t('noteSearchPlaceholder'))}" autocomplete="off" spellcheck="false">
            </div>
            <span class="note-wb-count" hidden></span>
          </div>
          <div class="note-items note-wb-list"></div>
        </div>
        <aside class="note-wb-compose">
          <h3 class="note-wb-compose-title">${escHtml(t('noteComposeTitle'))}</h3>
          <textarea
            class="note-input"
            rows="5"
            maxlength="${NOTE_TEXT_LIMIT}"
            data-min="${WORKBENCH_COMPOSER_MIN}"
            data-max="${WORKBENCH_COMPOSER_MAX}"
            placeholder="${escAttr(t('notePlaceholder'))}"
            aria-label="${escAttr(t('noteInputLabel'))}"
          ></textarea>
          <p class="note-wb-compose-hint">${escHtml(t('noteComposeHint'))}</p>
          <button type="button" class="btn-primary note-wb-add">${escHtml(t('noteAddButton'))}</button>
          <div class="note-counter" hidden>0/${NOTE_TEXT_LIMIT}</div>
        </aside>
      </div>
    `
    const compose = body.querySelector<HTMLElement>('.note-wb-compose')!
    this.bindComposer(compose)
    const wbInput = compose.querySelector<HTMLTextAreaElement>('.note-input')!
    const sideInput = this.el.querySelector<HTMLTextAreaElement>('#noteInputField')!
    // Mirror the draft between both composers so expanding or closing never
    // strands half-written text.
    wbInput.addEventListener('input', () => {
      sideInput.value = wbInput.value
      sideInput.dispatchEvent(new Event('input'))
    })
    if (sideInput.value) {
      wbInput.value = sideInput.value
      wbInput.dispatchEvent(new Event('input'))
    }
    const search = body.querySelector<HTMLInputElement>('.note-wb-search-input')!
    search.addEventListener('input', () => {
      this.wbQuery = search.value
      this.renderWorkbenchList()
    })
    this.renderWorkbenchList()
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
    this.shell.close()
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
    if (this.wbSortable) {
      this.wbSortable.destroy()
      this.wbSortable = null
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
