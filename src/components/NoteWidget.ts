import type { NoteFolder, NoteItem } from '../types'
import {
  genId,
  loadNoteFolders,
  loadNotes,
  saveNoteFolders,
  saveNotes,
  subscribeNoteFoldersStorage,
  subscribeNotesStorage,
} from '../store/storage'
import { t, getLocale } from '../i18n'
import { escHtml, escAttr } from '../utils/escHtml'
import { showUndoToast } from '../utils/toast'
import { pruneExpiredTrash, restoreNoteItem, trashDaysLeft } from '../utils/notes'
import { formatNoteDate, formatNoteTimestamp } from '../utils/time'
import {
  applyMarkdownFormat,
  joinNoteText,
  renderMarkdown,
  splitNoteText,
  stripMarkdown,
  type MarkdownFormat,
} from '../utils/markdown'
import { IMPORT_LIMITS, cleanString } from '../validation'
import type { ConfirmOptions } from './ConfirmModal'
import { getTopmostDialog } from './dialogA11y'
import { WidgetFocusShell } from './WidgetFocusShell'

export interface NoteWidgetOptions {
  confirm?: (opts: ConfirmOptions) => Promise<boolean>
  onToast?: (msg: string) => void
}

interface FolderEntry {
  id: string
  name: string
  icon: string
  count: number
  smart: boolean
}

type EditorMode = 'edit' | 'preview'
type NoteSort = 'updated' | 'created' | 'title'

const NOTE_SORT_KEY = 'lancer:note-sort'

function readNoteSort(): NoteSort {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(NOTE_SORT_KEY) : null
    return raw === 'created' || raw === 'title' ? raw : 'updated'
  } catch {
    return 'updated'
  }
}

function writeNoteSort(sort: NoteSort): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(NOTE_SORT_KEY, sort)
  } catch { /* private mode */ }
}

/** Notes share the backup text limit so an edit can never create unexportable data. */
const NOTE_TEXT_LIMIT = IMPORT_LIMITS.text
/** Only surface the character count when the remaining room is worth seeing. */
const NOTE_COUNTER_GAP = 200
const COMPOSER_MIN = 32
const COMPOSER_MAX = 120
const NOTE_SAVE_DELAY = 500
/** Below this width the folder sidebar collapses and list/editor become panes. */
const NARROW_WIDTH = 640
/** At or below this width the folder sidebar is hidden behind a picker. */
const NARROW_FOLDER_WIDTH = 900

const FOLDER_ALL = 'all'
const FOLDER_DEFAULT = 'default'
const FOLDER_TRASH = 'trash'
const SMART_FOLDERS = new Set([FOLDER_ALL, FOLDER_DEFAULT, FOLDER_TRASH])

const MD_BUTTONS: { format: MarkdownFormat; icon: string; key: string }[] = [
  { format: 'heading', icon: 'ri-heading', key: 'noteMdHeading' },
  { format: 'bold', icon: 'ri-bold', key: 'noteMdBold' },
  { format: 'italic', icon: 'ri-italic', key: 'noteMdItalic' },
  { format: 'strikethrough', icon: 'ri-strikethrough', key: 'noteMdStrike' },
  { format: 'bulletList', icon: 'ri-list-unordered', key: 'noteMdBullet' },
  { format: 'numberedList', icon: 'ri-list-ordered', key: 'noteMdNumbered' },
  { format: 'checklist', icon: 'ri-list-check', key: 'noteMdChecklist' },
  { format: 'quote', icon: 'ri-double-quotes-l', key: 'noteMdQuote' },
  { format: 'code', icon: 'ri-code-s-slash-line', key: 'noteMdCode' },
  { format: 'link', icon: 'ri-link', key: 'noteMdLink' },
]

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]
  private folders: NoteFolder[] = []
  private options: NoteWidgetOptions
  private shell = new WidgetFocusShell()
  private unsubscribeStorage: () => void = () => {}
  private unsubscribeFolders: () => void = () => {}
  /** Ignore own writes while applying remote changes. */
  private writing = 0
  private writingFolders = 0
  /** Bumped on every local write so a stale in-flight read cannot win. */
  private localRev = 0
  private foldersRev = 0
  /** Unsaved editor changes waiting for the auto-save timer. */
  private dirty = false
  private reloadPending = false
  private reloadFoldersPending = false
  private composerDraft = false
  private draftTimer: number | null = null
  private activeFolderId: string = FOLDER_ALL
  private selectedNoteId: string | null = null
  private wbQuery = ''
  private wbMode: EditorMode = 'edit'
  private noteSort: NoteSort = readNoteSort()
  private creatingFolder = false
  private renamingFolderId: string | null = null
  private newNoteId: string | null = null
  private dragNoteId: string | null = null
  private dragFolderId: string | null = null
  private workbenchKeyHandler: ((e: KeyboardEvent) => void) | null = null
  /** Last rendered sidebar markup, so unchanged re-renders keep DOM + focus. */
  private lastWidgetMarkup = ''
  private readonly onDateTick = () => this.refreshDates()

  constructor(notes: NoteItem[], options: NoteWidgetOptions = {}) {
    this.notes = notes
    this.options = options
    this.el = this.build()
    this.renderWidget()
    this.unsubscribeStorage = subscribeNotesStorage(() => { void this.reload() })
    this.unsubscribeFolders = subscribeNoteFoldersStorage(() => { void this.reloadFolders() })
    document.addEventListener('lancer:date-tick', this.onDateTick)
    document.addEventListener('visibilitychange', this.onDateTick)
    void this.reloadFolders()
  }

  /** Refresh relative day labels and retire old trash without losing a draft. */
  private refreshDates(): void {
    if (!this.dirty && !this.composerDraft && this.writing === 0) {
      const kept = pruneExpiredTrash(this.notes)
      if (kept.length !== this.notes.length) {
        this.replaceNotes(kept)
        if (this.selectedNoteId && !kept.some(note => note.id === this.selectedNoteId)) this.selectedNoteId = null
        if (this.newNoteId && !kept.some(note => note.id === this.newNoteId)) this.newNoteId = null
        void this.persist()
      }
    }
    this.renderWidget()
    if (this.shell.isOpen) this.renderList()
  }

  // ── Sync with storage ────────────────────────────────────────────

  private async reload(): Promise<void> {
    if (this.writing > 0 || this.dirty || this.composerDraft) {
      // Remote changes arriving during a save or while drafting must be retried.
      this.reloadPending = true
      return
    }
    this.reloadPending = false
    const rev = this.localRev
    const notes = await loadNotes()
    if (rev !== this.localRev || this.writing > 0 || this.dirty || this.composerDraft) {
      // A local edit landed while this read was in flight; never let the
      // older snapshot overwrite it. Retry once the writer is idle.
      if (this.writing === 0 && !this.dirty && !this.composerDraft) void this.reload()
      else this.reloadPending = true
      return
    }
    if (JSON.stringify(notes) === JSON.stringify(this.notes)) return
    this.notes = notes
    if (this.selectedNoteId && !this.notes.some(note => note.id === this.selectedNoteId)) {
      this.selectedNoteId = null
    }
    if (this.newNoteId && !this.notes.some(note => note.id === this.newNoteId)) this.newNoteId = null
    this.renderWidget()
    if (this.shell.isOpen) this.renderWorkbench()
  }

  private async reloadFolders(): Promise<void> {
    if (this.writingFolders > 0) {
      this.reloadFoldersPending = true
      return
    }
    this.reloadFoldersPending = false
    const rev = this.foldersRev
    const folders = await loadNoteFolders()
    if (rev !== this.foldersRev || this.writingFolders > 0) {
      if (this.writingFolders === 0) void this.reloadFolders()
      else this.reloadFoldersPending = true
      return
    }
    if (JSON.stringify(folders) === JSON.stringify(this.folders)) return
    this.folders = folders
    if (!this.isFolderVisible(this.activeFolderId)) this.activeFolderId = FOLDER_ALL
    if (this.shell.isOpen) this.renderWorkbench()
  }

  private async persist(): Promise<boolean> {
    this.localRev++
    this.writing++
    const before = JSON.stringify(this.notes)
    let ok = true
    try {
      await saveNotes(this.notes)
    } catch {
      ok = false
      // Stay dirty so the next save attempt retries and a remote reload
      // cannot overwrite the unsaved edit with the older stored snapshot.
      this.dirty = true
    } finally {
      this.writing--
      if (this.reloadPending && !this.dirty && !this.composerDraft) void this.reload()
    }
    if (!ok) {
      this.setSaveStatus('error')
      this.options.onToast?.(t('noteSaveFailed'))
      return false
    }
    // writeJson merges in place with notes written elsewhere; surface those
    // additions right away instead of waiting for the next interaction.
    if (JSON.stringify(this.notes) !== before) {
      this.renderWidget()
      if (this.shell.isOpen) this.renderWorkbench()
    }
    return true
  }

  private async persistFolders(): Promise<boolean> {
    this.foldersRev++
    this.writingFolders++
    let ok = true
    try {
      await saveNoteFolders(this.folders)
    } catch {
      ok = false
    } finally {
      this.writingFolders--
      if (this.reloadFoldersPending) {
        this.reloadFoldersPending = false
        void this.reloadFolders()
      }
    }
    if (!ok) this.options.onToast?.(t('noteSaveFailed'))
    return ok
  }

  private markDirty(): void {
    this.dirty = true
    this.setSaveStatus('saving')
    if (this.draftTimer !== null) window.clearTimeout(this.draftTimer)
    this.draftTimer = window.setTimeout(() => {
      this.draftTimer = null
      this.flushSave()
    }, NOTE_SAVE_DELAY)
  }

  private flushSave(): void {
    if (this.draftTimer !== null) {
      window.clearTimeout(this.draftTimer)
      this.draftTimer = null
    }
    if (!this.dirty) return
    this.dirty = false
    this.setSaveStatus('saving')
    void this.persist().then(ok => {
      if (ok && !this.dirty) this.setSaveStatus('saved')
    })
  }

  private replaceNotes(next: NoteItem[]): void {
    this.notes.splice(0, this.notes.length, ...next)
  }

  // ── Sidebar widget ───────────────────────────────────────────────

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-note'
    el.innerHTML = `
      <div class="widget-header">
        <h2 class="widget-title">${escHtml(t('noteTitle'))}</h2>
      </div>
      <div class="note-items" id="noteItemsContainer"></div>
      <button type="button" class="widget-footer-btn" id="noteSeeAll" title="${escAttr(t('noteSeeAllHint'))}" aria-haspopup="dialog">
        <span class="widget-footer-label">${escHtml(t('noteSeeAll'))}</span>
        <span class="note-see-all-count" id="noteSeeAllCount"></span>
        <i class="ri-arrow-right-s-line" aria-hidden="true"></i>
      </button>
      <div class="note-compose">
        <div class="note-input-wrap">
          <textarea
            class="note-input"
            id="noteInputField"
            rows="1"
            maxlength="${NOTE_TEXT_LIMIT}"
            data-min="${COMPOSER_MIN}"
            data-max="${COMPOSER_MAX}"
            placeholder="${escAttr(t('notePlaceholder'))}"
            aria-label="${escAttr(t('noteInputLabel'))}"
          ></textarea>
          <button class="note-submit" id="noteSubmitBtn" type="button" aria-label="${escAttr(t('add'))}" title="${escAttr(t('add'))}"><i class="ri-add-line" aria-hidden="true"></i></button>
        </div>
        <div class="note-counter" id="noteCounter" hidden>0/${NOTE_TEXT_LIMIT}</div>
      </div>
    `

    const container = el.querySelector<HTMLElement>('#noteItemsContainer')!
    container.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      const del = target.closest<HTMLElement>('.note-del')
      if (del) {
        e.stopPropagation()
        const id = del.closest<HTMLElement>('.note-item')?.dataset.id
        if (id) void this.deleteNote(id)
        return
      }
      const row = target.closest<HTMLElement>('.note-item')
      if (row?.dataset.id) this.openWorkbench(row.dataset.id)
    })
    el.querySelector('#noteSeeAll')!.addEventListener('click', () => this.openWorkbench(null))
    this.bindComposer(el)
    return el
  }

  private bindComposer(root: HTMLElement): void {
    const input = root.querySelector<HTMLTextAreaElement>('.note-input')!
    const counter = root.querySelector<HTMLElement>('.note-counter')!
    const submit = root.querySelector<HTMLButtonElement>('.note-submit')!
    const syncCounter = () => {
      const used = input.value.length
      counter.textContent = `${used}/${NOTE_TEXT_LIMIT}`
      counter.hidden = used < NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP
      counter.classList.toggle('is-near-limit', used >= NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP)
      this.composerDraft = input.value.trim().length > 0
    }
    submit.addEventListener('click', () => void this.add())
    input.addEventListener('input', () => {
      syncCounter()
      this.resize(input, COMPOSER_MIN, COMPOSER_MAX)
    })
    input.addEventListener('keydown', e => {
      // Shift+Enter inserts a line break; Enter saves, matching the old shortcut.
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      void this.add()
    })
    input.addEventListener('blur', () => {
      this.composerDraft = false
      if (this.reloadPending) void this.reload()
    })
  }

  private resize(input: HTMLTextAreaElement, min: number, max: number): void {
    input.style.height = 'auto'
    input.style.height = `${Math.min(Math.max(input.scrollHeight, min), max)}px`
  }

  private resetComposer(): void {
    const input = this.el.querySelector<HTMLTextAreaElement>('#noteInputField')
    if (!input) return
    input.value = ''
    this.resize(input, COMPOSER_MIN, COMPOSER_MAX)
    const counter = this.el.querySelector<HTMLElement>('#noteCounter')
    if (counter) {
      counter.textContent = `0/${NOTE_TEXT_LIMIT}`
      counter.hidden = true
      counter.classList.remove('is-near-limit')
    }
  }

  private activeNotesSorted(): NoteItem[] {
    return this.notes.filter(note => !note.deletedAt).sort(compareNotes)
  }

  private renderWidget(): void {
    const container = this.el.querySelector<HTMLElement>('#noteItemsContainer')
    if (!container) return
    const active = this.activeNotesSorted()
    const html = active.length === 0
      ? `<div class="note-empty"><i class="ri-sticky-note-line" aria-hidden="true"></i><span>${escHtml(t('noteEmpty'))}</span></div>`
      : active.map(note => this.widgetRowMarkup(note)).join('')
    if (html !== this.lastWidgetMarkup) {
      // Rebuilding rows would drop keyboard focus; remember which row control
      // was focused and restore it after the swap.
      const activeEl = document.activeElement as HTMLElement | null
      const focusId = activeEl && container.contains(activeEl)
        ? activeEl.closest<HTMLElement>('.note-item')?.dataset.id ?? null
        : null
      const focusDel = Boolean(focusId && activeEl?.classList.contains('note-del'))
      container.innerHTML = html
      this.lastWidgetMarkup = html
      if (focusId) {
        const row = container.querySelector<HTMLElement>(`.note-item[data-id="${CSS.escape(focusId)}"]`)
        row?.querySelector<HTMLElement>(focusDel ? '.note-del' : '.note-text')?.focus()
      }
    }
    const count = this.el.querySelector<HTMLElement>('#noteSeeAllCount')
    if (count) count.textContent = `(${active.length})`
  }

  private widgetRowMarkup(note: NoteItem): string {
    const title = noteTitle(note) || t('noteUntitled')
    const snippet = noteSnippet(note)
    const time = formatNoteDate(noteUpdatedAt(note), getLocale())
    const label = compactNoteText(title)
    return `
      <div class="note-item" data-id="${escAttr(note.id)}">
        <button type="button" class="note-text" title="${escAttr(t('noteOpen'))}" aria-label="${escAttr(`${t('noteOpen')}: ${label}`)}">
          <span class="note-row-title">${note.pinned ? '<i class="ri-pushpin-fill note-row-pin" aria-hidden="true"></i>' : ''}${escHtml(title)}</span>
          ${snippet ? `<span class="note-row-snippet">${escHtml(snippet)}</span>` : ''}
        </button>
        <span class="note-row-side">
          <span class="note-row-time">${escHtml(time)}</span>
          <button type="button" class="note-del" aria-label="${escAttr(`${t('delete')}: ${label}`)}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </span>
      </div>
    `
  }

  private async add(): Promise<void> {
    const input = this.el.querySelector<HTMLTextAreaElement>('#noteInputField')
    if (!input) return
    const text = input.value.trim().slice(0, NOTE_TEXT_LIMIT)
    if (!text) return
    const now = Date.now()
    this.notes.unshift({ id: genId(), text, createdAt: now, updatedAt: now })
    this.composerDraft = false
    this.resetComposer()
    await this.persist()
    this.renderWidget()
    if (this.shell.isOpen) this.renderWorkbench()
  }

  // ── Folders ──────────────────────────────────────────────────────

  private isFolderVisible(id: string): boolean {
    return SMART_FOLDERS.has(id) || this.folders.some(folder => folder.id === id)
  }

  /** The folder a note belongs to; unknown / deleted folder ids fall back to default. */
  private folderOf(note: NoteItem): string {
    if (note.folderId && this.folders.some(folder => folder.id === note.folderId)) return note.folderId
    return FOLDER_DEFAULT
  }

  private folderNameOf(note: NoteItem): string {
    const id = this.folderOf(note)
    if (id === FOLDER_DEFAULT) return ''
    return this.folders.find(folder => folder.id === id)?.name ?? ''
  }

  private folderEntries(): FolderEntry[] {
    const active = this.notes.filter(note => !note.deletedAt)
    const countIn = (id: string) => active.filter(note => this.folderOf(note) === id).length
    return [
      { id: FOLDER_ALL, name: t('noteFolderAll'), icon: 'ri-file-list-3-line', count: active.length, smart: true },
      { id: FOLDER_DEFAULT, name: t('noteFolderDefault'), icon: 'ri-sticky-note-line', count: countIn(FOLDER_DEFAULT), smart: true },
      ...this.folders.map(folder => ({
        id: folder.id,
        name: folder.name,
        icon: 'ri-folder-line',
        count: countIn(folder.id),
        smart: false,
      })),
      { id: FOLDER_TRASH, name: t('noteFolderTrash'), icon: 'ri-delete-bin-6-line', count: this.notes.filter(note => !!note.deletedAt).length, smart: true },
    ]
  }

  private startCreateFolder(): void {
    this.creatingFolder = true
    this.renamingFolderId = null
    this.renderFolderSidebar()
    this.renderFolderNarrow()
  }

  private startRenameFolder(id: string): void {
    if (!this.folders.some(folder => folder.id === id)) return
    this.renamingFolderId = id
    this.creatingFolder = false
    this.renderFolderSidebar()
    this.renderFolderNarrow()
  }

  private cancelFolderEdit(): void {
    if (!this.creatingFolder && !this.renamingFolderId) return
    this.creatingFolder = false
    this.renamingFolderId = null
    this.renderFolderSidebar()
    this.renderFolderNarrow()
    this.focusNarrowFolderControl()
  }

  private focusNarrowFolderControl(): void {
    if (window.innerWidth > NARROW_FOLDER_WIDTH) return
    this.shell.body?.querySelector<HTMLElement>('.note-folder-select')?.focus()
  }

  /** Inline folder name field for the picker row used on narrow widths. */
  private renderFolderNarrow(): void {
    const host = this.shell.body?.querySelector<HTMLElement>('#noteFolderNarrowEdit')
    if (!host) return
    const renaming = this.folders.find(folder => folder.id === this.renamingFolderId) ?? null
    if (window.innerWidth > NARROW_FOLDER_WIDTH || (!this.creatingFolder && !renaming)) {
      host.hidden = true
      host.innerHTML = ''
      return
    }
    host.hidden = false
    host.innerHTML = `<i class="ri-folder-line" aria-hidden="true"></i><input type="text" class="note-folder-input" value="${escAttr(renaming ? renaming.name : '')}" maxlength="${IMPORT_LIMITS.label}" placeholder="${escAttr(t('noteFolderNamePlaceholder'))}" aria-label="${escAttr(renaming ? t('noteRenameFolder') : t('noteNewFolder'))}" autocomplete="off" spellcheck="false">`
    const input = host.querySelector<HTMLInputElement>('.note-folder-input')!
    input.focus()
    if (renaming && typeof input.select === 'function') input.select()
    const creating = this.creatingFolder
    const renamingId = this.renamingFolderId
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      if (creating) this.commitCreateFolder(input.value)
      else if (renamingId) this.commitRenameFolder(renamingId, input.value)
    })
    input.addEventListener('blur', () => {
      if (creating && this.creatingFolder) this.commitCreateFolder(input.value)
      else if (renamingId && this.renamingFolderId === renamingId) this.commitRenameFolder(renamingId, input.value)
    })
  }

  private onFolderWrapClick(e: Event): void {
    const target = e.target as HTMLElement
    if (target.closest('.note-folder-mini-add')) {
      this.startCreateFolder()
      return
    }
    const active = this.folders.find(folder => folder.id === this.activeFolderId)
    if (!active) return
    if (target.closest('.note-folder-mini-rename')) this.startRenameFolder(active.id)
    else if (target.closest('.note-folder-mini-delete')) void this.deleteFolder(active.id)
  }

  private commitCreateFolder(raw: string): void {
    if (!this.creatingFolder) return
    this.creatingFolder = false
    const name = cleanString(raw, IMPORT_LIMITS.label)
    if (!name || this.folders.some(folder => folder.name.toLowerCase() === name.toLowerCase())) {
      this.renderFolderSidebar()
      this.renderFolderNarrow()
      this.focusNarrowFolderControl()
      return
    }
    const folder: NoteFolder = { id: genId(), name, createdAt: Date.now() }
    this.folders.push(folder)
    this.activeFolderId = folder.id
    this.selectedNoteId = null
    void this.persistFolders()
    this.renderWorkbench()
    this.focusNarrowFolderControl()
  }

  private commitRenameFolder(id: string, raw: string): void {
    if (this.renamingFolderId !== id) return
    this.renamingFolderId = null
    const folder = this.folders.find(item => item.id === id)
    const name = cleanString(raw, IMPORT_LIMITS.label)
    if (!folder || !name || name === folder.name
      || this.folders.some(item => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) {
      this.renderFolderSidebar()
      this.renderFolderNarrow()
      this.focusNarrowFolderControl()
      return
    }
    folder.name = name
    void this.persistFolders()
    this.renderWorkbench()
    this.focusNarrowFolderControl()
  }

  private async deleteFolder(id: string): Promise<void> {
    const folder = this.folders.find(item => item.id === id)
    if (!folder) return
    const ok = this.options.confirm
      ? await this.options.confirm({
        title: t('noteDeleteFolder'),
        message: t('noteDeleteFolderConfirm', { name: folder.name, folder: t('noteFolderDefault') }),
        confirmText: t('delete'),
        cancelText: t('cancel'),
        danger: true,
        essential: true,
      })
      : true
    if (!ok) return
    const liveIndex = this.folders.findIndex(item => item.id === id)
    if (liveIndex === -1) return
    this.flushSave()
    this.folders.splice(liveIndex, 1)
    let moved = false
    for (const note of this.notes) {
      if (note.folderId === id) {
        delete note.folderId
        moved = true
      }
    }
    if (this.activeFolderId === id) {
      this.activeFolderId = FOLDER_DEFAULT
      this.syncSelectionToFolder()
    }
    void this.persistFolders()
    if (moved) void this.persist()
    this.renderWidget()
    if (this.shell.isOpen) {
      this.renderWorkbench()
      this.focusNarrowFolderControl()
    }
  }

  // ── Workbench shell ──────────────────────────────────────────────

  private openWorkbench(noteId: string | null): void {
    if (this.shell.isOpen) return
    const target = noteId ? this.notes.find(note => note.id === noteId && !note.deletedAt) ?? null : null
    if (noteId && !target) return
    if (this.activeFolderId === FOLDER_TRASH) this.activeFolderId = FOLDER_ALL

    const body = this.shell.open({
      id: 'noteFocus',
      title: t('noteTitle'),
      icon: 'ri-sticky-note-line',
      dialogClass: 'widget-focus-dialog--note',
      initialFocus: (root) => root.querySelector<HTMLElement>('.note-ed-body')
        ?? root.querySelector<HTMLElement>('.note-ed-preview')
        ?? root.querySelector<HTMLElement>('.note-wb-search-input'),
      beforeEscape: () => this.handleBeforeEscape(),
      onClose: () => this.handleWorkbenchClose(),
    })
    body.innerHTML = this.workbenchMarkup()
    this.bindWorkbench(body)
    // Listen on the document so shortcuts keep working when focus is on the
    // dialog header or the page behind it, not only inside the body.
    this.workbenchKeyHandler = (e) => this.onWorkbenchKeydown(e)
    document.addEventListener('keydown', this.workbenchKeyHandler)
    this.wbQuery = ''
    this.wbMode = 'edit'
    this.newNoteId = null
    this.creatingFolder = false
    this.renamingFolderId = null
    if (target) {
      this.selectedNoteId = target.id
    } else if (this.activeFolderId !== FOLDER_TRASH && window.innerWidth > NARROW_WIDTH) {
      this.selectedNoteId = this.listNotes()[0]?.id ?? null
    } else {
      this.selectedNoteId = null
    }
    this.renderWorkbench()
  }

  private handleBeforeEscape(): boolean {
    if (this.creatingFolder || this.renamingFolderId) {
      this.cancelFolderEdit()
      return true
    }
    const search = this.shell.body?.querySelector<HTMLInputElement>('.note-wb-search-input')
    if (search && document.activeElement === search && this.wbQuery) {
      search.value = ''
      this.wbQuery = ''
      this.renderList()
      return true
    }
    return false
  }

  private handleWorkbenchClose(): void {
    if (this.workbenchKeyHandler) {
      document.removeEventListener('keydown', this.workbenchKeyHandler)
      this.workbenchKeyHandler = null
    }
    this.discardEmptyNewNote()
    this.flushSave()
    this.selectedNoteId = null
    this.wbQuery = ''
    this.wbMode = 'edit'
    this.creatingFolder = false
    this.renamingFolderId = null
    this.clearDrag()
    this.renderWidget()
  }

  private workbenchMarkup(): string {
    return `
      <div class="note-app">
        <aside class="note-folders" aria-label="${escAttr(t('noteFolders'))}">
          <div class="note-folders-head">
            <span class="note-folders-title">${escHtml(t('noteFolders'))}</span>
            <button type="button" class="note-folder-add" aria-label="${escAttr(t('noteNewFolder'))}" title="${escAttr(t('noteNewFolder'))}"><i class="ri-add-line" aria-hidden="true"></i></button>
          </div>
          <div class="note-folder-list" id="noteFolderList"></div>
        </aside>
        <section class="note-list-col" aria-label="${escAttr(t('noteTitle'))}">
          <div class="note-folder-select-wrap">
            <i class="ri-folder-line" aria-hidden="true"></i>
            <select class="note-folder-select" aria-label="${escAttr(t('noteSelectFolder'))}"></select>
            <button type="button" class="note-folder-mini note-folder-mini-add" aria-label="${escAttr(t('noteNewFolder'))}" title="${escAttr(t('noteNewFolder'))}"><i class="ri-folder-add-line" aria-hidden="true"></i></button>
            <button type="button" class="note-folder-mini note-folder-mini-rename" aria-label="${escAttr(t('noteRenameFolder'))}" title="${escAttr(t('noteRenameFolder'))}" hidden><i class="ri-edit-line" aria-hidden="true"></i></button>
            <button type="button" class="note-folder-mini note-folder-mini-delete" aria-label="${escAttr(t('noteDeleteFolder'))}" title="${escAttr(t('noteDeleteFolder'))}" hidden><i class="ri-delete-bin-line" aria-hidden="true"></i></button>
          </div>
          <div class="note-folder-narrow-edit" id="noteFolderNarrowEdit" hidden></div>
          <div class="note-list-toolbar">
            <div class="note-wb-search">
              <i class="ri-search-line" aria-hidden="true"></i>
              <input type="search" class="note-wb-search-input" placeholder="${escAttr(t('noteSearchPlaceholder'))}" aria-label="${escAttr(t('noteSearchPlaceholder'))}" title="${escAttr(t('noteSearchPlaceholder'))} (Ctrl/⌘+F)" aria-keyshortcuts="Control+F Meta+F" autocomplete="off" spellcheck="false">
            </div>
            <select class="note-sort-select" aria-label="${escAttr(t('noteSortLabel'))}" title="${escAttr(t('noteSortLabel'))}">
              ${this.noteSortOptionsMarkup()}
            </select>
            <div class="note-list-actions" id="noteListActions"></div>
          </div>
          <div class="note-list" id="noteList"></div>
        </section>
        <section class="note-editor-col" id="noteEditorCol"></section>
      </div>
    `
  }

  private bindWorkbench(body: HTMLElement): void {
    const app = body.querySelector<HTMLElement>('.note-app')!
    const folderList = app.querySelector<HTMLElement>('#noteFolderList')!
    folderList.addEventListener('click', (e) => this.onFolderListClick(e))
    folderList.addEventListener('dragstart', (e) => this.onFolderDragStart(e))
    folderList.addEventListener('dragend', () => this.clearDrag())
    folderList.addEventListener('dragover', (e) => this.onFolderDragOver(e))
    folderList.addEventListener('dragleave', (e) => this.onFolderDragLeave(e))
    folderList.addEventListener('drop', (e) => this.onFolderDrop(e))
    app.querySelector('.note-folder-add')!.addEventListener('click', () => this.startCreateFolder())

    const folderSelect = app.querySelector<HTMLSelectElement>('.note-folder-select')!
    folderSelect.addEventListener('change', () => this.setActiveFolder(folderSelect.value))
    app.querySelector<HTMLElement>('.note-folder-select-wrap')!
      .addEventListener('click', (e) => this.onFolderWrapClick(e))

    const search = app.querySelector<HTMLInputElement>('.note-wb-search-input')!
    search.addEventListener('input', () => {
      this.wbQuery = search.value
      this.renderList()
    })

    const sortSelect = app.querySelector<HTMLSelectElement>('.note-sort-select')!
    sortSelect.addEventListener('change', () => {
      const next = sortSelect.value === 'created' || sortSelect.value === 'title' ? sortSelect.value : 'updated'
      this.noteSort = next
      writeNoteSort(next)
      this.renderList()
    })

    app.querySelector('#noteListActions')!.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      if (target.closest('.note-new-btn')) this.createNote()
      else if (target.closest('.note-trash-empty')) void this.emptyTrash()
    })

    const list = app.querySelector<HTMLElement>('#noteList')!
    list.addEventListener('click', (e) => this.onListClick(e))
    list.addEventListener('keydown', (e) => this.onListKeydown(e))
    list.addEventListener('dragstart', (e) => this.onRowDragStart(e))
    list.addEventListener('dragend', () => this.clearDrag())

  }

  /**
   * Workbench shortcuts. Alt+N is used for a new note because Chrome reserves
   * Cmd/Ctrl+N for opening a new window. e.code keeps Option+N working on
   * macOS, where Option+N is normally a dead key.
   */
  private onWorkbenchKeydown(e: KeyboardEvent): void {
    const body = this.shell.body
    const dialog = body?.closest<HTMLElement>('.widget-focus-dialog')
    if (!body || !dialog || getTopmostDialog() !== dialog) return
    if (e.defaultPrevented || e.isComposing || e.repeat) return

    if (e.altKey && !e.shiftKey && e.code === 'KeyN') {
      e.preventDefault()
      this.createNote()
      return
    }

    // ArrowDown from the search box moves into the note list.
    const active = document.activeElement as HTMLElement | null
    if (e.key === 'ArrowDown' && active?.classList.contains('note-wb-search-input')) {
      const firstRow = body.querySelector<HTMLElement>('.note-list-row .note-list-btn')
      if (firstRow) {
        e.preventDefault()
        firstRow.focus()
      }
      return
    }

    if (!(e.metaKey || e.ctrlKey) || e.altKey) return
    const key = e.key.toLowerCase()
    if (key === 'f') {
      const search = body.querySelector<HTMLInputElement>('.note-wb-search-input')
      if (search) {
        e.preventDefault()
        search.focus()
        search.select()
      }
    } else if (key === 'enter') {
      e.preventDefault()
      this.setEditorMode(this.wbMode === 'edit' ? 'preview' : 'edit')
    }
  }

  private onListKeydown(e: KeyboardEvent): void {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    const activeRow = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.note-list-row')
    if (!activeRow) return
    const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.note-list-row')]
    const index = rows.indexOf(activeRow)
    const next = rows[index + (e.key === 'ArrowDown' ? 1 : -1)]
    if (!next?.dataset.id) return
    e.preventDefault()
    this.selectNote(next.dataset.id, false)
  }

  private renderWorkbench(): void {
    if (!this.shell.isOpen) return
    const body = this.shell.body
    if (!body) return
    const active = this.notes.filter(note => !note.deletedAt)
    const chars = active.reduce((sum, note) => sum + Array.from(note.text).length, 0)
    this.shell.setSummary(t('noteWorkbenchSummary', { count: String(active.length), chars: String(chars) }))
    this.renderFolderSidebar()
    this.renderFolderSelect()
    this.renderFolderNarrow()
    this.renderList()
    this.renderEditor()
    this.updateAppSelectionClass()
  }

  private updateAppSelectionClass(): void {
    const app = this.shell.body?.querySelector<HTMLElement>('.note-app')
    app?.classList.toggle('has-selection', Boolean(this.selectedNoteId))
  }

  // ── Folder sidebar ───────────────────────────────────────────────

  private renderFolderSelect(): void {
    const select = this.shell.body?.querySelector<HTMLSelectElement>('.note-folder-select')
    if (!select) return
    const entries = this.folderEntries()
    select.innerHTML = entries
      .map(entry => `<option value="${escAttr(entry.id)}">${escHtml(entry.name)} (${entry.count})</option>`)
      .join('')
    select.value = entries.some(entry => entry.id === this.activeFolderId) ? this.activeFolderId : FOLDER_ALL
    // Rename / delete only apply to custom folders; the smart views stay fixed.
    const activeFolder = this.folders.find(folder => folder.id === this.activeFolderId) ?? null
    const renameBtn = this.shell.body?.querySelector<HTMLButtonElement>('.note-folder-mini-rename')
    const deleteBtn = this.shell.body?.querySelector<HTMLButtonElement>('.note-folder-mini-delete')
    if (renameBtn) {
      renameBtn.hidden = !activeFolder
      if (activeFolder) {
        const label = `${t('noteRenameFolder')}: ${activeFolder.name}`
        renameBtn.setAttribute('aria-label', label)
        renameBtn.title = label
      }
    }
    if (deleteBtn) {
      deleteBtn.hidden = !activeFolder
      if (activeFolder) {
        const label = `${t('noteDeleteFolder')}: ${activeFolder.name}`
        deleteBtn.setAttribute('aria-label', label)
        deleteBtn.title = label
      }
    }
  }

  private renderFolderSidebar(): void {
    const list = this.shell.body?.querySelector<HTMLElement>('#noteFolderList')
    if (!list) return
    const narrow = window.innerWidth <= NARROW_FOLDER_WIDTH
    const entries = this.folderEntries()
    const active = this.activeFolderId
    const row = (entry: FolderEntry, custom: boolean): string => {
      const isActive = entry.id === active
      const activeAttr = isActive ? ' is-active' : ''
      const current = isActive ? ' aria-current="true"' : ''
      if (custom && this.renamingFolderId === entry.id && !narrow) {
        return `<div class="note-folder-item note-folder-item--input"><input type="text" class="note-folder-input" value="${escAttr(entry.name)}" maxlength="${IMPORT_LIMITS.label}" placeholder="${escAttr(t('noteFolderNamePlaceholder'))}" aria-label="${escAttr(t('noteRenameFolder'))}" autocomplete="off" spellcheck="false"></div>`
      }
      const inner = `<i class="${entry.icon}" aria-hidden="true"></i><span class="note-folder-name">${escHtml(entry.name)}</span><span class="note-folder-count">${entry.count}</span>`
      if (!custom) {
        const dropAttr = entry.id === FOLDER_DEFAULT || entry.id === FOLDER_TRASH
          ? ` data-drop-folder="${escAttr(entry.id)}"`
          : ''
        return `<button type="button" class="note-folder-row${activeAttr}" data-folder-id="${escAttr(entry.id)}"${dropAttr}${current}>${inner}</button>`
      }
      return `<div class="note-folder-item" data-drop-folder="${escAttr(entry.id)}" data-folder-item="${escAttr(entry.id)}" draggable="true">
        <button type="button" class="note-folder-row${activeAttr}" data-folder-id="${escAttr(entry.id)}"${current}>${inner}</button>
        <span class="note-folder-actions">
          <button type="button" class="note-folder-act" data-folder-rename="${escAttr(entry.id)}" aria-label="${escAttr(`${t('noteRenameFolder')}: ${entry.name}`)}" title="${escAttr(t('noteRenameFolder'))}"><i class="ri-edit-line" aria-hidden="true"></i></button>
          <button type="button" class="note-folder-act note-folder-act--danger" data-folder-delete="${escAttr(entry.id)}" aria-label="${escAttr(`${t('noteDeleteFolder')}: ${entry.name}`)}" title="${escAttr(t('noteDeleteFolder'))}"><i class="ri-delete-bin-line" aria-hidden="true"></i></button>
        </span>
      </div>`
    }

    const smartTop = entries.filter(entry => entry.id === FOLDER_ALL || entry.id === FOLDER_DEFAULT)
    const custom = entries.filter(entry => !entry.smart)
    const trash = entries.find(entry => entry.id === FOLDER_TRASH)!
    let html = smartTop.map(entry => row(entry, false)).join('')
    html += custom.map(entry => row(entry, true)).join('')
    if (this.creatingFolder && !narrow) {
      html += `<div class="note-folder-item note-folder-item--input"><input type="text" class="note-folder-input" maxlength="${IMPORT_LIMITS.label}" placeholder="${escAttr(t('noteFolderNamePlaceholder'))}" aria-label="${escAttr(t('noteNewFolder'))}" autocomplete="off" spellcheck="false"></div>`
    }
    html += row(trash, false)
    list.innerHTML = html

    const input = list.querySelector<HTMLInputElement>('.note-folder-input')
    if (!input) return
    input.focus()
    if (this.renamingFolderId && typeof input.select === 'function') input.select()
    const creating = this.creatingFolder
    const renamingId = this.renamingFolderId
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      if (creating) this.commitCreateFolder(input.value)
      else if (renamingId) this.commitRenameFolder(renamingId, input.value)
    })
    input.addEventListener('blur', () => {
      if (creating && this.creatingFolder) this.commitCreateFolder(input.value)
      else if (renamingId && this.renamingFolderId === renamingId) this.commitRenameFolder(renamingId, input.value)
    })
  }

  private onFolderListClick(e: Event): void {
    const target = e.target as HTMLElement
    const rename = target.closest<HTMLElement>('[data-folder-rename]')
    if (rename) {
      e.stopPropagation()
      this.startRenameFolder(rename.dataset.folderRename!)
      return
    }
    const del = target.closest<HTMLElement>('[data-folder-delete]')
    if (del) {
      e.stopPropagation()
      void this.deleteFolder(del.dataset.folderDelete!)
      return
    }
    const row = target.closest<HTMLElement>('.note-folder-row')
    if (row?.dataset.folderId) this.setActiveFolder(row.dataset.folderId)
  }

  private setActiveFolder(id: string): void {
    if (!this.isFolderVisible(id) || this.activeFolderId === id) return
    this.discardEmptyNewNote()
    this.flushSave()
    this.activeFolderId = id
    this.syncSelectionToFolder()
    this.renderWorkbench()
  }

  /** Keep the selection valid after a folder switch / move / delete. */
  private syncSelectionToFolder(): void {
    const visible = this.listNotes()
    if (this.selectedNoteId && visible.some(note => note.id === this.selectedNoteId)) return
    this.selectedNoteId = window.innerWidth > NARROW_WIDTH ? (visible[0]?.id ?? null) : null
  }

  // ── Note list ────────────────────────────────────────────────────

  private noteSortOptionsMarkup(): string {
    const options: [NoteSort, string][] = [
      ['updated', t('noteSortUpdated')],
      ['created', t('noteSortCreated')],
      ['title', t('noteSortTitle')],
    ]
    return options
      .map(([value, label]) => `<option value="${value}"${this.noteSort === value ? ' selected' : ''}>${escHtml(label)}</option>`)
      .join('')
  }

  private compareNoteList(a: NoteItem, b: NoteItem): number {
    const pinned = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinned !== 0) return pinned
    if (this.noteSort === 'created') {
      const created = b.createdAt - a.createdAt
      if (created !== 0) return created
    } else if (this.noteSort === 'title') {
      const title = noteTitle(a).localeCompare(noteTitle(b), getLocale(), { sensitivity: 'base' })
      if (title !== 0) return title
    }
    return compareNotes(a, b)
  }

  private listNotes(): NoteItem[] {
    const query = this.wbQuery.trim().toLowerCase()
    if (this.activeFolderId === FOLDER_TRASH) {
      let trashed = this.notes.filter(note => !!note.deletedAt)
      if (query) trashed = trashed.filter(note => note.text.toLowerCase().includes(query))
      return trashed.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
    }
    const inFolder = this.notes.filter(note => !note.deletedAt
      && (this.activeFolderId === FOLDER_ALL || this.folderOf(note) === this.activeFolderId))
    const filtered = query ? inFolder.filter(note => note.text.toLowerCase().includes(query)) : inFolder
    return filtered.sort((a, b) => this.compareNoteList(a, b))
  }

  private renderList(): void {
    const body = this.shell.body
    if (!body) return
    const listEl = body.querySelector<HTMLElement>('#noteList')
    if (!listEl) return
    const actions = body.querySelector<HTMLElement>('#noteListActions')
    const isTrash = this.activeFolderId === FOLDER_TRASH
    if (actions) {
      actions.innerHTML = isTrash
        ? `<button type="button" class="note-toolbar-btn note-trash-empty" ${this.notes.some(note => !!note.deletedAt) ? '' : 'disabled'} aria-label="${escAttr(t('noteEmptyTrash'))}" title="${escAttr(t('noteEmptyTrash'))}"><i class="ri-delete-bin-6-line" aria-hidden="true"></i></button>`
        : `<button type="button" class="note-toolbar-btn note-new-btn" aria-label="${escAttr(t('noteNewNote'))}" title="${escAttr(t('noteNewNote'))} (Alt+N)" aria-keyshortcuts="Alt+N"><i class="ri-add-line" aria-hidden="true"></i></button>`
    }

    const notes = this.listNotes()
    // Typing in the editor re-renders the list on each keystroke; keep the
    // scroll position so the selected row does not jump back to the top.
    const scrollTop = listEl.scrollTop
    listEl.innerHTML = this.listMarkup(notes, isTrash)
    listEl.scrollTop = scrollTop
  }

  private listMarkup(notes: NoteItem[], isTrash: boolean): string {
    if (notes.length === 0) {
      const query = this.wbQuery.trim()
      let icon = 'ri-sticky-note-line'
      let message = t('noteWorkbenchEmpty')
      if (query) {
        icon = 'ri-search-line'
        message = t('noteSearchEmpty')
      } else if (isTrash) {
        icon = 'ri-delete-bin-6-line'
        message = t('noteTrashEmpty')
      }
      return `<div class="note-wb-empty">
        <i class="${icon}" aria-hidden="true"></i>
        <span>${escHtml(message)}</span>
        ${!query && !isTrash ? `<button type="button" class="btn-primary note-empty-new" data-note-action="new">${escHtml(t('noteNewNote'))}</button>` : ''}
      </div>`
    }

    if (isTrash) {
      return notes.map(note => this.listRowMarkup(note, true, false)).join('')
    }

    const now = Date.now()
    const pinned = notes.filter(note => note.pinned)
    const rest = notes.filter(note => !note.pinned)
    let html = ''
    if (pinned.length > 0) {
      html += `<div class="note-group-label">${escHtml(t('notePinned'))}</div>`
      html += pinned.map(note => this.listRowMarkup(note, false, true)).join('')
    }
    const buckets = new Map<string, { label: string; notes: NoteItem[] }>()
    for (const note of rest) {
      const bucket = noteDateBucket(noteUpdatedAt(note), now)
      if (!buckets.has(bucket.key)) buckets.set(bucket.key, { label: t(bucket.labelKey), notes: [] })
      buckets.get(bucket.key)!.notes.push(note)
    }
    for (const bucket of buckets.values()) {
      html += `<div class="note-group-label">${escHtml(bucket.label)}</div>`
      html += bucket.notes.map(note => this.listRowMarkup(note, false, false)).join('')
    }
    return html
  }

  private listRowMarkup(note: NoteItem, isTrash: boolean, pinned: boolean): string {
    const title = noteTitle(note) || t('noteUntitled')
    const snippet = noteSnippet(note)
    const time = formatNoteDate(isTrash ? (note.deletedAt ?? noteUpdatedAt(note)) : noteUpdatedAt(note), getLocale())
    const folderName = !isTrash && this.activeFolderId === FOLDER_ALL ? this.folderNameOf(note) : ''
    const selected = this.selectedNoteId === note.id
    const delLabel = isTrash ? t('noteDeleteForever') : t('delete')
    const retention = isTrash
      ? `<span class="note-list-retention">${escHtml(t('noteTrashDaysLeft', { days: String(trashDaysLeft(note)) }))}</span>`
      : ''
    return `
      <div class="note-list-row${selected ? ' is-selected' : ''}" data-id="${escAttr(note.id)}" draggable="${isTrash ? 'false' : 'true'}">
        <button type="button" class="note-list-btn" aria-current="${selected ? 'true' : 'false'}">
          <span class="note-list-title-line">
            ${pinned ? '<i class="ri-pushpin-fill note-list-pin" aria-hidden="true"></i>' : ''}
            <span class="note-list-title">${escHtml(title)}</span>
            <span class="note-list-time">${escHtml(time)}</span>
          </span>
          <span class="note-list-meta">${folderName ? `<span class="note-list-folder">${escHtml(folderName)}</span>` : ''}${retention}${snippet ? `<span class="note-list-snippet">${escHtml(snippet)}</span>` : ''}</span>
        </button>
        <button type="button" class="note-list-del" aria-label="${escAttr(`${delLabel}: ${title}`)}" title="${escAttr(delLabel)}"><i class="ri-${isTrash ? 'delete-bin-6-line' : 'close-line'}" aria-hidden="true"></i></button>
      </div>
    `
  }

  private onListClick(e: Event): void {
    const target = e.target as HTMLElement
    if (target.closest('.note-empty-new')) {
      this.createNote()
      return
    }
    const del = target.closest<HTMLElement>('.note-list-del')
    if (del) {
      e.stopPropagation()
      const id = del.closest<HTMLElement>('.note-list-row')?.dataset.id
      if (id) void this.deleteNote(id, 'list')
      return
    }
    const row = target.closest<HTMLElement>('.note-list-row')
    if (row?.dataset.id) this.selectNote(row.dataset.id)
  }

  private selectNote(id: string, focusEditor = true): void {
    if (this.selectedNoteId === id) return
    this.discardEmptyNewNote()
    this.flushSave()
    this.selectedNoteId = id
    this.updateAppSelectionClass()
    this.renderList()
    this.renderEditor()
    if (!focusEditor) {
      // Arrow-key list navigation keeps focus on the newly selected row.
      const rows = [...(this.shell.body?.querySelectorAll<HTMLElement>('.note-list-row') ?? [])]
      rows.find(row => row.dataset.id === id)?.querySelector<HTMLElement>('.note-list-btn')?.focus()
      return
    }
    const note = this.selectedNote()
    if (note && !note.deletedAt && this.wbMode === 'edit') {
      this.shell.body?.querySelector<HTMLElement>('.note-ed-body')?.focus()
    }
  }

  private backToList(): void {
    this.discardEmptyNewNote()
    this.flushSave()
    this.selectedNoteId = null
    this.updateAppSelectionClass()
    this.renderList()
    this.renderEditor()
  }

  private createNote(): void {
    this.discardEmptyNewNote()
    this.flushSave()
    const now = Date.now()
    const note: NoteItem = { id: genId(), text: '', createdAt: now, updatedAt: now }
    if (this.activeFolderId !== FOLDER_ALL && this.activeFolderId !== FOLDER_TRASH && this.activeFolderId !== FOLDER_DEFAULT) {
      note.folderId = this.activeFolderId
    }
    this.notes.unshift(note)
    this.newNoteId = note.id
    this.selectedNoteId = note.id
    this.wbMode = 'edit'
    if (this.wbQuery) {
      this.wbQuery = ''
      const search = this.shell.body?.querySelector<HTMLInputElement>('.note-wb-search-input')
      if (search) search.value = ''
    }
    void this.persist()
    this.renderWorkbench()
    this.shell.body?.querySelector<HTMLInputElement>('.note-ed-title')?.focus()
  }

  private discardEmptyNewNote(): void {
    const id = this.newNoteId
    if (!id) return
    const index = this.notes.findIndex(note => note.id === id)
    if (index === -1) {
      this.newNoteId = null
      return
    }
    const note = this.notes[index]
    if (note.text.trim() !== '') {
      this.newNoteId = null
      return
    }
    this.notes.splice(index, 1)
    this.newNoteId = null
    if (this.selectedNoteId === id) this.selectedNoteId = null
    this.dirty = true
    this.flushSave()
  }

  private selectedNote(): NoteItem | null {
    if (!this.selectedNoteId) return null
    return this.notes.find(note => note.id === this.selectedNoteId) ?? null
  }

  private async deleteNote(id: string, origin: 'list' | 'editor' = 'editor'): Promise<void> {
    const note = this.notes.find(item => item.id === id)
    if (!note) return
    if (note.deletedAt) {
      await this.deleteForever(id, origin)
      return
    }
    this.flushSave()
    const visibleBefore = this.listNotes()
    const index = visibleBefore.findIndex(item => item.id === id)
    const wasSelected = this.selectedNoteId === id
    note.deletedAt = Date.now()
    if (this.newNoteId === id) this.newNoteId = null
    if (wasSelected) this.selectedNoteId = pickNextId(this.listNotes(), index)
    this.renderWidget()
    if (this.shell.isOpen) {
      this.renderWorkbench()
      this.focusAfterWorkbenchChange(origin)
    }
    await this.persist()
    showUndoToast(t('noteDeleted'), () => {
      const current = this.notes.find(item => item.id === id)
      if (!current) return
      delete current.deletedAt
      this.renderWidget()
      if (this.shell.isOpen) this.renderWorkbench()
      void this.persist()
    })
  }

  private restoreNote(id: string): void {
    const note = this.notes.find(item => item.id === id)
    if (!note?.deletedAt) return
    const visibleBefore = this.listNotes()
    const index = visibleBefore.findIndex(item => item.id === id)
    const wasSelected = this.selectedNoteId === id
    delete note.deletedAt
    if (note.folderId && !this.folders.some(folder => folder.id === note.folderId)) delete note.folderId
    if (wasSelected) this.selectedNoteId = pickNextId(this.listNotes(), index)
    this.renderWidget()
    if (this.shell.isOpen) this.renderWorkbench()
    void this.persist()
    this.options.onToast?.(t('noteRestored'))
  }

  private async deleteForever(id: string, origin: 'list' | 'editor' = 'editor'): Promise<void> {
    const note = this.notes.find(item => item.id === id)
    if (!note) return
    const title = noteTitle(note) || t('noteUntitled')
    const ok = this.options.confirm
      ? await this.options.confirm({
        title: t('noteDeleteForever'),
        message: t('noteDeleteForeverConfirm', { title }),
        confirmText: t('noteDeleteForever'),
        cancelText: t('cancel'),
        danger: true,
        essential: true,
      })
      : true
    if (!ok) return
    const live = this.notes.find(item => item.id === id)
    if (!live) return
    this.flushSave()
    const visibleBefore = this.listNotes()
    const index = visibleBefore.findIndex(item => item.id === id)
    const arrayIndex = this.notes.indexOf(live)
    const wasSelected = this.selectedNoteId === id
    this.notes.splice(arrayIndex, 1)
    if (this.newNoteId === id) this.newNoteId = null
    if (wasSelected) this.selectedNoteId = pickNextId(this.listNotes(), index)
    this.renderWidget()
    if (this.shell.isOpen) {
      this.renderWorkbench()
      this.focusAfterWorkbenchChange(origin)
    }
    await this.persist()
    showUndoToast(t('noteDeleted'), () => {
      const restored = restoreNoteItem(this.notes, live, arrayIndex)
      if (restored === this.notes) return
      this.replaceNotes(restored)
      this.renderWidget()
      if (this.shell.isOpen) this.renderWorkbench()
      void this.persist()
    })
  }

  /** Keep keyboard focus inside the workbench after the row that had it disappears. */
  private focusAfterWorkbenchChange(origin: 'list' | 'editor'): void {
    const body = this.shell.body
    if (!body) return
    const rowTarget = body.querySelector<HTMLElement>('.note-list-row.is-selected .note-list-btn')
      ?? body.querySelector<HTMLElement>('.note-list-row .note-list-btn')
    const editorTarget = body.querySelector<HTMLElement>('.note-ed-body')
      ?? body.querySelector<HTMLElement>('.note-ed-preview')
      ?? body.querySelector<HTMLElement>('.note-editor-new')
    const fallback = body.querySelector<HTMLElement>('.note-wb-search-input')
      ?? body.querySelector<HTMLElement>('.note-new-btn')
      ?? body.querySelector<HTMLElement>('.note-trash-empty')
    const target = origin === 'list'
      ? rowTarget ?? editorTarget ?? fallback
      : editorTarget ?? rowTarget ?? fallback
    target?.focus()
  }

  private async emptyTrash(): Promise<void> {
    const trashed = this.notes.filter(note => !!note.deletedAt)
    if (trashed.length === 0) return
    const ok = this.options.confirm
      ? await this.options.confirm({
        title: t('noteEmptyTrash'),
        message: t('noteEmptyTrashConfirm', { count: String(trashed.length) }),
        confirmText: t('noteEmptyTrash'),
        cancelText: t('cancel'),
        danger: true,
        essential: true,
      })
      : true
    if (!ok) return
    this.flushSave()
    for (let i = this.notes.length - 1; i >= 0; i--) {
      if (this.notes[i].deletedAt) this.notes.splice(i, 1)
    }
    if (this.selectedNoteId && !this.notes.some(note => note.id === this.selectedNoteId)) this.selectedNoteId = null
    this.renderWidget()
    if (this.shell.isOpen) this.renderWorkbench()
    await this.persist()
    showUndoToast(`${t('noteEmptyTrash')} ✓`, () => {
      for (const note of trashed) {
        if (!this.notes.some(item => item.id === note.id)) this.notes.push(note)
      }
      this.renderWidget()
      if (this.shell.isOpen) this.renderWorkbench()
      void this.persist()
    })
  }

  // ── Drag notes onto folders / reorder folders ────────────────────

  private onRowDragStart(e: Event): void {
    const target = e.target as HTMLElement
    const row = target.closest<HTMLElement>('.note-list-row')
    if (!row || row.getAttribute('draggable') !== 'true') return
    const id = row.dataset.id
    if (!id) return
    this.dragNoteId = id
    const dataTransfer = (e as DragEvent).dataTransfer
    if (dataTransfer) {
      dataTransfer.effectAllowed = 'move'
      try { dataTransfer.setData('text/plain', id) } catch { /* ignore */ }
    }
    row.classList.add('is-dragging')
  }

  private onFolderDragStart(e: Event): void {
    const target = e.target as HTMLElement
    const item = target.closest<HTMLElement>('[data-folder-item]')
    if (!item || item.getAttribute('draggable') !== 'true') return
    const id = item.dataset.folderItem
    if (!id || !this.folders.some(folder => folder.id === id)) return
    this.dragFolderId = id
    const dataTransfer = (e as DragEvent).dataTransfer
    if (dataTransfer) {
      dataTransfer.effectAllowed = 'move'
      try { dataTransfer.setData('text/plain', id) } catch { /* ignore */ }
    }
    item.classList.add('is-dragging')
  }

  private clearDrag(): void {
    this.dragNoteId = null
    this.dragFolderId = null
    const body = this.shell.body
    body?.querySelectorAll('.is-dragging, .is-drop-target, .is-drop-before, .is-drop-after').forEach(el => {
      el.classList.remove('is-dragging', 'is-drop-target', 'is-drop-before', 'is-drop-after')
    })
  }

  private onFolderDragOver(e: Event): void {
    const target = e.target as HTMLElement
    if (this.dragFolderId) {
      const item = target.closest<HTMLElement>('[data-folder-item]')
      this.shell.body?.querySelectorAll('.is-drop-before, .is-drop-after').forEach(el => {
        if (el !== item) el.classList.remove('is-drop-before', 'is-drop-after')
      })
      if (!item?.dataset.folderItem || item.dataset.folderItem === this.dragFolderId) return
      e.preventDefault()
      const rect = item.getBoundingClientRect()
      const before = (e as DragEvent).clientY < rect.top + rect.height / 2
      item.classList.toggle('is-drop-before', before)
      item.classList.toggle('is-drop-after', !before)
      const dataTransfer = (e as DragEvent).dataTransfer
      if (dataTransfer) dataTransfer.dropEffect = 'move'
      return
    }
    if (!this.dragNoteId) return
    const item = target.closest<HTMLElement>('[data-drop-folder]')
    this.shell.body?.querySelectorAll('.is-drop-target').forEach(el => {
      if (el !== item) el.classList.remove('is-drop-target')
    })
    if (!item) return
    e.preventDefault()
    const dataTransfer = (e as DragEvent).dataTransfer
    if (dataTransfer) dataTransfer.dropEffect = 'move'
    item.classList.add('is-drop-target')
  }

  private onFolderDragLeave(e: Event): void {
    const target = e.target as HTMLElement
    const related = (e as DragEvent).relatedTarget as Node | null
    if (this.dragFolderId) {
      const item = target.closest<HTMLElement>('[data-folder-item]')
      if (!item || !related || !item.contains(related)) {
        item?.classList.remove('is-drop-before', 'is-drop-after')
      }
      return
    }
    if (!this.dragNoteId) return
    const item = target.closest<HTMLElement>('[data-drop-folder]')
    if (!item || !related || !item.contains(related)) item?.classList.remove('is-drop-target')
  }

  private onFolderDrop(e: Event): void {
    const target = e.target as HTMLElement
    if (this.dragFolderId) {
      const item = target.closest<HTMLElement>('[data-folder-item]')
      const draggedId = this.dragFolderId
      const before = item?.classList.contains('is-drop-before') ?? false
      this.clearDrag()
      if (!item?.dataset.folderItem || !draggedId) return
      e.preventDefault()
      this.reorderFolder(draggedId, item.dataset.folderItem, before)
      return
    }
    if (!this.dragNoteId) return
    const item = target.closest<HTMLElement>('[data-drop-folder]')
    const noteId = this.dragNoteId
    this.clearDrag()
    if (!item?.dataset.dropFolder) return
    e.preventDefault()
    this.moveNoteToFolder(noteId, item.dataset.dropFolder)
  }

  private reorderFolder(draggedId: string, targetId: string, before: boolean): void {
    if (draggedId === targetId) return
    const dragged = this.folders.find(folder => folder.id === draggedId)
    if (!dragged) return
    const next = this.folders.filter(folder => folder.id !== draggedId)
    const targetIndex = next.findIndex(folder => folder.id === targetId)
    if (targetIndex === -1) return
    next.splice(before ? targetIndex : targetIndex + 1, 0, dragged)
    if (next.every((folder, index) => folder.id === this.folders[index].id)) return
    this.folders = next
    void this.persistFolders()
    this.renderFolderSidebar()
    this.renderFolderSelect()
    this.renderFolderNarrow()
  }

  private moveNoteToFolder(noteId: string, folderId: string): void {
    const note = this.notes.find(item => item.id === noteId)
    if (!note || note.deletedAt) return
    if (folderId === FOLDER_ALL) return
    if (folderId === FOLDER_TRASH) {
      // Dropping on Recently deleted is the same soft delete as the row button.
      void this.deleteNote(noteId, 'list')
      return
    }
    if (folderId !== FOLDER_DEFAULT && !this.folders.some(folder => folder.id === folderId)) return
    if (this.folderOf(note) === folderId) return
    if (folderId === FOLDER_DEFAULT) delete note.folderId
    else note.folderId = folderId
    void this.persist()
    if (this.selectedNoteId === noteId && !this.listNotes().some(item => item.id === noteId)) {
      this.selectedNoteId = pickNextId(this.listNotes(), 0)
    }
    this.renderWorkbench()
  }

  // ── Editor ───────────────────────────────────────────────────────

  private renderEditor(): void {
    if (!this.shell.isOpen) return
    const col = this.shell.body?.querySelector<HTMLElement>('#noteEditorCol')
    if (!col) return
    const note = this.selectedNote()
    if (!note) {
      const isTrash = this.activeFolderId === FOLDER_TRASH
      col.innerHTML = `<div class="note-editor-empty">
        <i class="ri-sticky-note-line" aria-hidden="true"></i>
        <p>${escHtml(isTrash ? t('noteTrashEmpty') : t('noteSelectHint'))}</p>
        ${isTrash ? '' : `<button type="button" class="btn-primary note-editor-new" data-note-action="new">${escHtml(t('noteNewNote'))}</button>`}
      </div>`
      col.querySelector('[data-note-action="new"]')?.addEventListener('click', () => this.createNote())
      return
    }

    if (note.deletedAt) {
      col.innerHTML = this.trashEditorMarkup(note)
      col.querySelector('[data-note-action="restore"]')?.addEventListener('click', () => this.restoreNote(note.id))
      col.querySelector('[data-note-action="delete-forever"]')?.addEventListener('click', () => { void this.deleteForever(note.id) })
      return
    }

    const { title, body } = splitNoteText(note.text)
    const mode = this.wbMode
    col.innerHTML = this.editorMarkup(note, title, body, mode)
    col.querySelector('[data-note-action="back"]')?.addEventListener('click', () => this.backToList())
    col.querySelector('[data-note-action="pin"]')?.addEventListener('click', () => this.togglePin(note.id))
    col.querySelector('[data-note-action="delete"]')?.addEventListener('click', () => { void this.deleteNote(note.id) })
    col.querySelectorAll<HTMLButtonElement>('[data-note-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode: EditorMode = btn.dataset.noteMode === 'preview' ? 'preview' : 'edit'
        this.setEditorMode(nextMode)
      })
    })
    const folderSelect = col.querySelector<HTMLSelectElement>('.note-ed-folder')
    folderSelect?.addEventListener('change', () => this.moveNoteToFolder(note.id, folderSelect.value))
    this.updateEditorMeta(note)

    if (mode !== 'edit') {
      const previewBody = col.querySelector<HTMLElement>('.note-ed-preview-body')
      previewBody?.addEventListener('click', (e) => this.onPreviewTaskEvent(e, note))
      previewBody?.addEventListener('keydown', (e) => this.onPreviewTaskEvent(e, note))
      return
    }
    const titleInput = col.querySelector<HTMLInputElement>('.note-ed-title')!
    const bodyInput = col.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    const onEdit = () => {
      const current = this.selectedNote()
      if (!current || current.id !== note.id) return
      const next = joinNoteText(titleInput.value, bodyInput.value).slice(0, NOTE_TEXT_LIMIT)
      if (next === current.text) return
      current.text = next
      current.updatedAt = Date.now()
      this.markDirty()
      this.syncEditedRows(current)
      this.updateEditorMeta(current)
    }
    titleInput.addEventListener('input', onEdit)
    bodyInput.addEventListener('input', onEdit)
    titleInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      bodyInput.focus()
      bodyInput.setSelectionRange(0, 0)
    })
    bodyInput.addEventListener('keydown', (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'b' || key === 'i' || key === 'k') {
        e.preventDefault()
        const format = key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'link'
        this.formatSelection(bodyInput, format, onEdit)
      }
    })
    col.querySelectorAll<HTMLButtonElement>('[data-md]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.formatSelection(bodyInput, btn.dataset.md as MarkdownFormat, onEdit)
      })
    })
  }

  /**
   * Typing only changes the selected note's title, snippet and timestamp.
   * Patch those two rows in place instead of rebuilding the whole list and
   * sidebar on every keystroke; full renders still happen on navigation.
   */
  private syncEditedRows(note: NoteItem): void {
    const listRow = this.shell.body?.querySelector<HTMLElement>(`.note-list-row[data-id="${CSS.escape(note.id)}"]`)
    if (listRow) {
      const isTrash = this.activeFolderId === FOLDER_TRASH
      listRow.outerHTML = this.listRowMarkup(note, isTrash, !isTrash && !!note.pinned)
    }
    const widgetRow = this.el.querySelector<HTMLElement>(`#noteItemsContainer .note-item[data-id="${CSS.escape(note.id)}"]`)
    if (widgetRow) {
      widgetRow.outerHTML = this.widgetRowMarkup(note)
      // The cached sidebar markup no longer matches the patched row; let the
      // next full render rebuild it with the latest note order.
      this.lastWidgetMarkup = ''
    }
  }

  private formatSelection(textarea: HTMLTextAreaElement, format: MarkdownFormat, onEdit: () => void): void {
    const result = applyMarkdownFormat(
      textarea.value,
      textarea.selectionStart,
      textarea.selectionEnd,
      format,
      t('noteLinkText'),
    )
    textarea.value = result.value
    textarea.focus()
    textarea.setSelectionRange(result.selectionStart, result.selectionEnd)
    onEdit()
  }

  private setEditorMode(mode: EditorMode): void {
    if (!this.shell.isOpen || mode === this.wbMode) return
    this.flushSave()
    this.wbMode = mode
    this.renderEditor()
    this.shell.body?.querySelector<HTMLButtonElement>(`[data-note-mode="${mode}"]`)?.focus()
  }

  /** Toggle a rendered task by mapping its position back to the Markdown source line. */
  private onPreviewTaskEvent(e: Event, note: NoteItem): void {
    const target = e.target as HTMLElement
    const check = target.closest<HTMLElement>('.md-check')
    if (!check || check.getAttribute('role') !== 'checkbox') return
    if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Enter' && (e as KeyboardEvent).key !== ' ') return
    if (e.type === 'keydown') e.preventDefault()
    const previewBody = check.closest<HTMLElement>('.note-ed-preview-body')
    if (!previewBody) return
    const tasks = [...previewBody.querySelectorAll<HTMLElement>('.md-task')]
    const index = tasks.indexOf(check.closest<HTMLElement>('.md-task')!)
    if (index < 0) return
    const { title, body } = splitNoteText(note.text)
    const lines = body.split('\n')
    const taskLine = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](\s+)(.*)$/
    let seen = -1
    let toggled = false
    for (let i = 0; i < lines.length; i++) {
      const match = taskLine.exec(lines[i])
      if (!match) continue
      seen++
      if (seen !== index) continue
      lines[i] = `${match[1]}[${match[2] === ' ' ? 'x' : ' '}]${match[3]}${match[4]}`
      toggled = true
      break
    }
    if (!toggled) return
    const current = this.selectedNote()
    if (!current || current.id !== note.id) return
    const nextBody = lines.join('\n')
    const next = joinNoteText(title, nextBody).slice(0, NOTE_TEXT_LIMIT)
    if (next === current.text) return
    current.text = next
    current.updatedAt = Date.now()
    this.markDirty()
    const hadFocus = previewBody.contains(document.activeElement)
    previewBody.innerHTML = renderMarkdown(nextBody, { interactiveTasks: true })
      || `<p class="note-ed-preview-empty">${escHtml(t('noteEmptyBody'))}</p>`
    this.updateEditorMeta(current)
    this.renderList()
    this.renderWidget()
    if (hadFocus || document.activeElement === document.body) {
      previewBody.querySelectorAll<HTMLElement>('.md-check')[index]?.focus()
    }
  }

  private editorMarkup(note: NoteItem, title: string, body: string, mode: EditorMode): string {
    const pinned = !!note.pinned
    const pinLabel = t(pinned ? 'noteUnpin' : 'notePin')
    const folder = this.folderOf(note)
    const folderOptions = `<option value="${FOLDER_DEFAULT}"${folder === FOLDER_DEFAULT ? ' selected' : ''}>${escHtml(t('noteFolderDefault'))}</option>`
      + this.folders.map(item => `<option value="${escAttr(item.id)}"${folder === item.id ? ' selected' : ''}>${escHtml(item.name)}</option>`).join('')
    const mdButtons = MD_BUTTONS.map(btn => `<button type="button" class="note-md-btn" data-md="${btn.format}" aria-label="${escAttr(t(btn.key))}" title="${escAttr(t(btn.key))}"><i class="${btn.icon}" aria-hidden="true"></i></button>`).join('')
    const displayTitle = noteTitle(note) || t('noteUntitled')
    const fields = mode === 'edit'
      ? `<div class="note-ed-format" role="toolbar" aria-label="${escAttr(t('noteFormatting'))}">${mdButtons}</div>
        <div class="note-ed-fields">
          <input type="text" class="note-ed-title" placeholder="${escAttr(t('noteTitlePlaceholder'))}" aria-label="${escAttr(t('noteTitlePlaceholder'))}" maxlength="${NOTE_TEXT_LIMIT}" value="${escAttr(title)}" autocomplete="off" spellcheck="false">
          <textarea class="note-ed-body" placeholder="${escAttr(t('noteBodyPlaceholder'))}" aria-label="${escAttr(t('noteBodyPlaceholder'))}" maxlength="${NOTE_TEXT_LIMIT}" spellcheck="false">${escHtml(body)}</textarea>
        </div>`
      : `<div class="note-ed-preview" tabindex="0">
          <h1 class="note-ed-preview-title">${escHtml(displayTitle)}</h1>
          <div class="note-ed-preview-body">${renderMarkdown(body, { interactiveTasks: true }) || `<p class="note-ed-preview-empty">${escHtml(t('noteEmptyBody'))}</p>`}</div>
        </div>`
    return `
      <div class="note-editor" data-note-id="${escAttr(note.id)}">
        <div class="note-ed-toolbar">
          <button type="button" class="note-ed-icon note-ed-back" data-note-action="back" aria-label="${escAttr(t('noteBackToList'))}" title="${escAttr(t('noteBackToList'))}"><i class="ri-arrow-left-line" aria-hidden="true"></i></button>
          <label class="note-ed-folder-wrap" title="${escAttr(t('noteMoveToFolder'))}">
            <i class="ri-folder-line" aria-hidden="true"></i>
            <select class="note-ed-folder" aria-label="${escAttr(t('noteMoveToFolder'))}">${folderOptions}</select>
          </label>
          <span class="note-ed-spacer"></span>
          <div class="note-ed-mode" role="group" aria-label="${escAttr(t('noteViewMode'))}">
            <button type="button" class="note-ed-mode-btn" data-note-mode="edit" aria-pressed="${mode === 'edit'}" title="${escAttr(t('noteEdit'))} (Ctrl/⌘+Enter)" aria-keyshortcuts="Control+Enter Meta+Enter">${escHtml(t('noteEdit'))}</button>
            <button type="button" class="note-ed-mode-btn" data-note-mode="preview" aria-pressed="${mode === 'preview'}" title="${escAttr(t('notePreview'))} (Ctrl/⌘+Enter)" aria-keyshortcuts="Control+Enter Meta+Enter">${escHtml(t('notePreview'))}</button>
          </div>
          <button type="button" class="note-ed-icon note-ed-pin${pinned ? ' is-active' : ''}" data-note-action="pin" aria-pressed="${pinned}" aria-label="${escAttr(pinLabel)}" title="${escAttr(pinLabel)}"><i class="ri-pushpin-${pinned ? 'fill' : 'line'}" aria-hidden="true"></i></button>
          <button type="button" class="note-ed-icon note-ed-delete" data-note-action="delete" aria-label="${escAttr(t('delete'))}" title="${escAttr(t('delete'))}"><i class="ri-delete-bin-line" aria-hidden="true"></i></button>
        </div>
        ${fields}
        <footer class="note-ed-foot">
          <span class="note-ed-status" data-state="saved">${escHtml(t('noteSaved'))}</span>
          <span class="note-ed-limit" hidden></span>
          <span class="note-ed-meta">${escHtml(this.editorMetaText(note))}</span>
        </footer>
      </div>
    `
  }

  private trashEditorMarkup(note: NoteItem): string {
    const displayTitle = noteTitle(note) || t('noteUntitled')
    const { body } = splitNoteText(note.text)
    const deletedAt = note.deletedAt ?? noteUpdatedAt(note)
    return `
      <div class="note-editor note-editor--trash" data-note-id="${escAttr(note.id)}">
        <div class="note-ed-trash-bar">
          <span class="note-ed-trash-hint"><i class="ri-delete-bin-6-line" aria-hidden="true"></i>${escHtml(t('noteTrashBanner'))}</span>
          <span class="note-ed-trash-retention">${escHtml(t('noteTrashRetention'))}</span>
          <span class="note-ed-spacer"></span>
          <button type="button" class="note-ed-btn" data-note-action="restore">${escHtml(t('noteRestore'))}</button>
          <button type="button" class="note-ed-btn note-ed-btn--danger" data-note-action="delete-forever">${escHtml(t('noteDeleteForever'))}</button>
        </div>
        <div class="note-ed-preview note-ed-preview--trash" tabindex="0">
          <h1 class="note-ed-preview-title">${escHtml(displayTitle)}</h1>
          <div class="note-ed-preview-body">${renderMarkdown(body) || `<p class="note-ed-preview-empty">${escHtml(t('noteEmptyBody'))}</p>`}</div>
        </div>
        <footer class="note-ed-foot">
          <span class="note-ed-meta">${escHtml(t('noteDeletedAt', { time: formatNoteTimestamp(deletedAt, getLocale()) }))}</span>
        </footer>
      </div>
    `
  }

  private editorMetaText(note: NoteItem): string {
    const lang = getLocale()
    const updated = noteUpdatedAt(note)
    const parts = [t('noteEdited', { time: formatNoteTimestamp(updated, lang) })]
    if (note.createdAt !== updated) parts.push(t('noteCreated', { time: formatNoteTimestamp(note.createdAt, lang) }))
    parts.push(t('noteChars', { count: String(Array.from(note.text).length) }))
    return parts.join(' · ')
  }

  private updateEditorMeta(note: NoteItem): void {
    const meta = this.shell.body?.querySelector<HTMLElement>('.note-ed-meta')
    if (meta) meta.textContent = this.editorMetaText(note)
    const limit = this.shell.body?.querySelector<HTMLElement>('.note-ed-limit')
    if (limit) {
      const used = Array.from(note.text).length
      limit.hidden = used < NOTE_TEXT_LIMIT - NOTE_COUNTER_GAP
      limit.textContent = `${used}/${NOTE_TEXT_LIMIT}`
      limit.classList.toggle('is-near-limit', !limit.hidden)
    }
  }

  private setSaveStatus(state: 'saving' | 'saved' | 'error'): void {
    const status = this.shell.body?.querySelector<HTMLElement>('.note-ed-status')
    if (!status) return
    status.dataset.state = state
    status.textContent = t(state === 'saving' ? 'noteSaving' : state === 'error' ? 'noteSaveFailed' : 'noteSaved')
  }

  private togglePin(id: string): void {
    const note = this.notes.find(item => item.id === id)
    if (!note || note.deletedAt) return
    if (note.pinned) delete note.pinned
    else note.pinned = true
    void this.persist()
    this.renderWidget()
    this.renderList()
    const btn = this.shell.body?.querySelector<HTMLButtonElement>('.note-ed-pin')
    if (!btn) return
    const pinned = !!note.pinned
    const label = t(pinned ? 'noteUnpin' : 'notePin')
    btn.classList.toggle('is-active', pinned)
    btn.setAttribute('aria-pressed', String(pinned))
    btn.setAttribute('aria-label', label)
    btn.title = label
    const icon = btn.querySelector('i')
    if (icon) icon.className = `ri-pushpin-${pinned ? 'fill' : 'line'}`
  }

  // ── Lifecycle ────────────────────────────────────────────────────

  destroy(): void {
    if (this.draftTimer !== null) {
      window.clearTimeout(this.draftTimer)
      this.draftTimer = null
    }
    if (this.dirty) this.flushSave()
    this.unsubscribeStorage()
    this.unsubscribeFolders()
    document.removeEventListener('lancer:date-tick', this.onDateTick)
    document.removeEventListener('visibilitychange', this.onDateTick)
    this.shell.close()
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}

// ── Pure helpers ───────────────────────────────────────────────────

function noteUpdatedAt(note: NoteItem): number {
  return note.updatedAt ?? note.createdAt
}

function compareNotes(a: NoteItem, b: NoteItem): number {
  const pinned = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
  if (pinned !== 0) return pinned
  const updated = noteUpdatedAt(b) - noteUpdatedAt(a)
  if (updated !== 0) return updated
  const created = b.createdAt - a.createdAt
  if (created !== 0) return created
  return a.id.localeCompare(b.id)
}

function noteTitle(note: NoteItem): string {
  const { title } = splitNoteText(note.text)
  return stripMarkdown(title)
}

function noteSnippet(note: NoteItem): string {
  const { body } = splitNoteText(note.text)
  const plain = stripMarkdown(body)
  const chars = Array.from(plain)
  return chars.length > 160 ? `${chars.slice(0, 160).join('')}…` : plain
}

function noteDateBucket(ts: number, now: number): { key: string; labelKey: string } {
  const date = new Date(ts)
  const current = new Date(now)
  const dayStart = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const dayDiff = Math.round((dayStart(current) - dayStart(date)) / 86_400_000)
  if (dayDiff <= 0) return { key: 'today', labelKey: 'noteGroupToday' }
  if (dayDiff === 1) return { key: 'yesterday', labelKey: 'noteGroupYesterday' }
  if (dayDiff <= 7) return { key: 'week', labelKey: 'noteGroupPrevious7' }
  if (dayDiff <= 30) return { key: 'month', labelKey: 'noteGroupPrevious30' }
  return { key: 'earlier', labelKey: 'noteGroupEarlier' }
}

function pickNextId(list: NoteItem[], index: number): string | null {
  if (list.length === 0) return null
  return list[Math.min(Math.max(index, 0), list.length - 1)].id
}

/** Keep delete labels readable when the note itself is long. */
function compactNoteText(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(compact)
  return chars.length > 80 ? `${chars.slice(0, 80).join('')}…` : compact
}
