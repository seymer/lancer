import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarNote, NoteItem } from '../src/types'
import { NoteWidget } from '../src/components/NoteWidget'
import { CalendarPopover } from '../src/components/CalendarPopover'
import { initLocale, t } from '../src/i18n'
import { formatNoteTimestamp } from '../src/utils/time'
import { TRASH_RETENTION_MS, trashDaysLeft } from '../src/utils/notes'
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
  const FOLDERS_KEY = 'lancer_note_folders'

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
    localStorage.removeItem('lancer:note-sort')
  })

  afterEach(() => {
    widget?.destroy()
    widget = null
    document.body.innerHTML = ''
    delete (globalThis as { chrome?: unknown }).chrome
  })

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve(null)))
  const storedNotes = (): NoteItem[] => JSON.parse(store.get(NOTES_KEY) ?? '[]') as NoteItem[]
  const storedFolders = () => JSON.parse(store.get(FOLDERS_KEY) ?? '[]') as { id: string; name: string }[]

  function mount(notes: NoteItem[], options: ConstructorParameters<typeof NoteWidget>[1] = {}): NoteWidget {
    widget = new NoteWidget(notes, options)
    widget.mount(document.body)
    return widget
  }

  function openSeeAll(): HTMLElement {
    document.querySelector<HTMLButtonElement>('#noteSeeAll')!.click()
    return document.querySelector<HTMLElement>('.widget-focus-overlay')!
  }

  function openRow(id: string): HTMLElement {
    const row = document.querySelector<HTMLButtonElement>(`#noteItemsContainer .note-item[data-id="${id}"] .note-text`)!
    row.focus()
    row.click()
    return document.querySelector<HTMLElement>('.widget-focus-overlay')!
  }

  function closeWithEscape(): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  }

  it('applies remote notes after a draft loses focus', async () => {
    const local: NoteItem = { id: 'local', text: 'Local', createdAt: 1 }
    const remote: NoteItem = { id: 'remote', text: 'Remote', createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([local]))
    mount([local])

    const input = document.querySelector<HTMLTextAreaElement>('#noteInputField')!
    input.value = 'draft'
    input.dispatchEvent(new Event('input'))
    store.set(NOTES_KEY, JSON.stringify([remote]))
    emit({ [NOTES_KEY]: { newValue: store.get(NOTES_KEY) } })
    await sleep(0)
    expect(document.querySelector('#noteItemsContainer .note-row-title')?.textContent).toBe('Local')

    input.dispatchEvent(new Event('blur'))
    await vi.waitFor(() =>
      expect(document.querySelector('#noteItemsContainer .note-row-title')?.textContent).toBe('Remote'))
    expect(input.value).toBe('draft')
  })

  it('renders compact preview rows instead of the full note text', () => {
    const now = Date.now()
    const longBody = 'Milk, eggs, bread, '.repeat(12) + 'and a long tail that must stay hidden'
    mount([
      { id: 'long', text: `Shopping list\n${longBody}`, createdAt: now, updatedAt: now },
      { id: 'pinned', text: 'Pinned idea\nWith a short body', createdAt: now - 1000, updatedAt: now - 1000, pinned: true },
    ])

    const rows = [...document.querySelectorAll<HTMLElement>('#noteItemsContainer .note-item')]
    expect(rows).toHaveLength(2)
    // Pinned notes lead regardless of age.
    expect(rows[0].dataset.id).toBe('pinned')
    expect(rows[0].querySelector('.note-row-title')?.textContent).toBe('Pinned idea')
    expect(rows[0].querySelector('.note-row-pin')).not.toBeNull()
    expect(rows[0].querySelector('.note-row-snippet')?.textContent).toBe('With a short body')
    expect(rows[0].querySelector('.note-row-time')?.textContent).toBeTruthy()

    const longSnippet = rows[1].querySelector('.note-row-snippet')?.textContent ?? ''
    expect(longSnippet.length).toBeLessThanOrEqual(161)
    expect(longSnippet.endsWith('…')).toBe(true)
    expect(document.querySelector('#noteItemsContainer')?.textContent).not.toContain('long tail')
    expect(document.querySelector('#noteSeeAllCount')?.textContent).toBe('(2)')
    expect(document.querySelector('#noteSeeAll')?.getAttribute('title')).toBe(t('noteSeeAllHint'))
  })

  it('opens the workbench at the clicked note, focuses its editor and restores focus on Escape', async () => {
    mount([
      { id: 'n1', text: 'Pay rent\nRent is due Friday', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Second note', createdAt: 2, updatedAt: 2 },
    ])
    const row = document.querySelector<HTMLButtonElement>('#noteItemsContainer .note-item[data-id="n1"] .note-text')!
    expect(row.title).toBe(t('noteOpen'))
    expect(row.getAttribute('aria-label')).toBe(`${t('noteOpen')}: Pay rent`)

    const overlay = openRow('n1')
    expect(overlay.querySelector('.widget-focus-title')?.textContent).toBe(t('noteTitle'))
    expect(overlay.querySelector('.note-list-row.is-selected')?.getAttribute('data-id')).toBe('n1')
    expect(overlay.querySelector<HTMLInputElement>('.note-ed-title')?.value).toBe('Pay rent')
    expect(overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')?.value).toBe('Rent is due Friday')
    await nextFrame()
    expect(document.activeElement).toBe(overlay.querySelector('.note-ed-body'))

    closeWithEscape()
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    await Promise.resolve()
    expect(document.activeElement)
      .toBe(document.querySelector('#noteItemsContainer .note-item[data-id="n1"] .note-text'))
  })

  it('opens the workbench from the See all footer, creates a note and discards untouched new notes', async () => {
    mount([{ id: 'n1', text: 'Existing', createdAt: 1, updatedAt: 1 }])
    const seeAll = document.querySelector<HTMLButtonElement>('#noteSeeAll')!
    expect(seeAll.textContent).toContain(t('noteSeeAll'))
    expect(seeAll.textContent).toContain('(1)')
    const overlay = openSeeAll()

    overlay.querySelector<HTMLButtonElement>('.note-new-btn')!.click()
    const title = overlay.querySelector<HTMLInputElement>('.note-ed-title')!
    expect(document.activeElement).toBe(title)
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2)

    title.value = 'Fresh note'
    title.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(storedNotes().some(note => note.text === 'Fresh note')).toBe(true), { timeout: 2000 })
    expect(document.querySelector('#noteItemsContainer .note-row-title')?.textContent).toBe('Fresh note')
    expect(document.querySelector('#noteSeeAllCount')?.textContent).toBe('(2)')

    // A second new note that stays empty is dropped when the selection moves on.
    overlay.querySelector<HTMLButtonElement>('.note-new-btn')!.click()
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(3)
    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-btn')!.click()
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2))
    expect(storedNotes().map(note => note.text)).not.toContain('')
    expect(overlay.querySelector<HTMLInputElement>('.note-ed-title')?.value).toBe('Existing')
  })

  it('auto-saves edits after a pause and flushes immediately when switching notes', async () => {
    mount([
      { id: 'n1', text: 'Pay rent\nRent is due Friday', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Second', createdAt: 2, updatedAt: 2 },
    ])
    const overlay = openRow('n1')
    const title = overlay.querySelector<HTMLInputElement>('.note-ed-title')!
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    const status = overlay.querySelector<HTMLElement>('.note-ed-status')!

    expect(status.dataset.state).toBe('saved')
    body.value = 'Rent is due Monday'
    body.dispatchEvent(new Event('input'))
    expect(status.dataset.state).toBe('saving')
    expect(status.textContent).toBe(t('noteSaving'))
    // The sidebar preview follows the draft immediately.
    expect(document.querySelector('#noteItemsContainer .note-item[data-id="n1"] .note-row-snippet')?.textContent)
      .toBe('Rent is due Monday')

    await vi.waitFor(() => {
      expect(storedNotes().find(note => note.id === 'n1')?.text).toBe('Pay rent\nRent is due Monday')
    }, { timeout: 2000 })
    expect(overlay.querySelector<HTMLElement>('.note-ed-status')?.dataset.state).toBe('saved')
    expect(overlay.querySelector<HTMLElement>('.note-ed-status')?.textContent).toBe(t('noteSaved'))

    body.value = 'Rent is due Tuesday'
    body.dispatchEvent(new Event('input'))
    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n2"] .note-list-btn')!.click()
    await vi.waitFor(() => {
      expect(storedNotes().find(note => note.id === 'n1')?.text).toBe('Pay rent\nRent is due Tuesday')
    })
    expect(overlay.querySelector<HTMLInputElement>('.note-ed-title')?.value).toBe('Second')
    expect(overlay.querySelector<HTMLElement>('.note-ed-status')?.dataset.state).toBe('saved')
  })

  it('patches only the edited rows instead of rebuilding the full list while typing', () => {
    mount([
      { id: 'n1', text: 'One\nBody', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Two\nOther', createdAt: 2, updatedAt: 2 },
    ])
    const overlay = openRow('n1')
    const list = overlay.querySelector<HTMLElement>('#noteList')!
    const otherRow = overlay.querySelector<HTMLElement>('.note-list-row[data-id="n2"]')!
    const otherWidgetRow = document.querySelector<HTMLElement>('#noteItemsContainer .note-item[data-id="n2"]')!
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!

    body.value = 'Updated body'
    body.dispatchEvent(new Event('input'))

    expect(overlay.querySelector('.note-list-row[data-id="n1"] .note-list-snippet')?.textContent).toBe('Updated body')
    expect(overlay.querySelector('.note-list-row[data-id="n2"]')).toBe(otherRow)
    expect(otherRow.isConnected).toBe(true)
    expect(document.querySelector('#noteList')).toBe(list)
    expect(document.querySelector('#noteItemsContainer .note-item[data-id="n2"]')).toBe(otherWidgetRow)
    expect(document.querySelector('#noteItemsContainer .note-item[data-id="n1"] .note-row-snippet')?.textContent)
      .toBe('Updated body')
  })

  it('closes the workbench with Escape and flushes pending edits', async () => {
    mount([{ id: 'n1', text: 'Original', createdAt: 1, updatedAt: 1 }])
    const overlay = openRow('n1')
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    body.value = 'Changed'
    body.dispatchEvent(new Event('input'))

    closeWithEscape()
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    await vi.waitFor(() => expect(storedNotes()[0].text).toBe('Original\nChanged'))
    expect(document.querySelector('#noteItemsContainer .note-row-snippet')?.textContent).toBe('Changed')
  })

  it('holds remote reloads while the editor has unsaved changes', async () => {
    const local: NoteItem = { id: 'local', text: 'Local', createdAt: 1 }
    const remote: NoteItem = { id: 'remote', text: 'Remote', createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([local]))
    // Load through storage so the widget carries the merge origin, like the app.
    mount(await loadNotes())

    const overlay = openRow('local')
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    body.value = 'Draft'
    body.dispatchEvent(new Event('input'))

    // A remote page adds another note while this editor still has unsaved text.
    store.set(NOTES_KEY, JSON.stringify([local, remote]))
    emit({ [NOTES_KEY]: { newValue: store.get(NOTES_KEY) } })
    await sleep(10)
    expect(overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')?.value).toBe('Draft')
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(1)

    closeWithEscape()
    await vi.waitFor(() => {
      const stored = storedNotes()
      expect(stored.map(note => note.id)).toEqual(['local', 'remote'])
      expect(stored[0].text).toBe('Local\nDraft')
    })
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(2))
  })

  it('moves deleted notes to Recently deleted and undoes by id without clobbering remote notes', async () => {
    const note: NoteItem = { id: 'n1', text: 'Original', createdAt: 1 }
    const remote: NoteItem = { id: 'remote', text: 'Remote', createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([note]))
    mount([note])

    let undo: (() => void | Promise<void>) | null = null
    const captureUndo = (event: Event) => { undo = (event as CustomEvent).detail.undo }
    document.addEventListener('lancer:undo-toast', captureUndo)
    document.querySelector<HTMLButtonElement>('.note-del')!.click()
    await vi.waitFor(() => expect(storedNotes()[0].deletedAt).toBeTypeOf('number'))
    expect(document.querySelector('#noteItemsContainer .note-item')).toBeNull()
    expect(document.querySelector('#noteSeeAllCount')?.textContent).toBe('(0)')

    store.set(NOTES_KEY, JSON.stringify([storedNotes()[0], remote]))
    emit({ [NOTES_KEY]: { newValue: store.get(NOTES_KEY) } })
    await vi.waitFor(() =>
      expect(document.querySelector('#noteItemsContainer .note-row-title')?.textContent).toBe('Remote'))

    expect(undo).not.toBeNull()
    await undo!()
    await vi.waitFor(() => {
      expect(storedNotes().map(n => n.id)).toEqual(['n1', 'remote'])
      expect(storedNotes().find(n => n.id === 'n1')?.deletedAt).toBeUndefined()
    })
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(2))
    document.removeEventListener('lancer:undo-toast', captureUndo)
  })

  it('creates, renames and deletes folders, moving deleted folder notes to the default folder', async () => {
    const confirm = vi.fn(async () => true)
    mount([
      { id: 'n1', text: 'Work item', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Personal', createdAt: 2, updatedAt: 2 },
    ], { confirm })
    const overlay = openSeeAll()
    const folderNames = () => [...overlay.querySelectorAll<HTMLElement>('.note-folder-row .note-folder-name')]
      .map(el => el.textContent)
    expect(folderNames()).toEqual([t('noteFolderAll'), t('noteFolderDefault'), t('noteFolderTrash')])
    expect(overlay.querySelectorAll('.note-folder-row .note-folder-count')[0].textContent).toBe('2')

    // Create with Enter; the new folder becomes active.
    overlay.querySelector<HTMLButtonElement>('.note-folder-add')!.click()
    const createInput = overlay.querySelector<HTMLInputElement>('.note-folder-input')!
    expect(document.activeElement).toBe(createInput)
    createInput.value = 'Work'
    createInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() => expect(storedFolders().map(folder => folder.name)).toEqual(['Work']))
    const workId = storedFolders()[0].id
    expect(folderNames()).toEqual([t('noteFolderAll'), t('noteFolderDefault'), 'Work', t('noteFolderTrash')])
    expect(overlay.querySelector('.note-folder-row.is-active .note-folder-name')?.textContent).toBe('Work')
    expect(overlay.querySelector<HTMLSelectElement>('.note-folder-select')?.value).toBe(workId)
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(0)

    // A duplicate name is ignored, and Escape cancels without creating.
    overlay.querySelector<HTMLButtonElement>('.note-folder-add')!.click()
    const duplicate = overlay.querySelector<HTMLInputElement>('.note-folder-input')!
    duplicate.value = 'work'
    duplicate.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(storedFolders()).toHaveLength(1)
    overlay.querySelector<HTMLButtonElement>('.note-folder-add')!.click()
    const cancelled = overlay.querySelector<HTMLInputElement>('.note-folder-input')!
    cancelled.value = 'Nope'
    cancelled.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(overlay.querySelector('.note-folder-input')).toBeNull()
    expect(document.querySelector('.widget-focus-overlay')).toBe(overlay)
    expect(storedFolders()).toHaveLength(1)

    // Rename.
    overlay.querySelector<HTMLButtonElement>(`[data-folder-rename="${workId}"]`)!.click()
    const renameInput = overlay.querySelector<HTMLInputElement>('.note-folder-input')!
    expect(renameInput.value).toBe('Work')
    renameInput.value = 'Projects'
    renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() => expect(storedFolders()[0].name).toBe('Projects'))
    expect(folderNames()).toContain('Projects')

    // Move a note into the folder from the editor picker, then delete the folder.
    overlay.querySelector<HTMLButtonElement>('.note-folder-row[data-folder-id="all"]')!.click()
    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-btn')!.click()
    const picker = overlay.querySelector<HTMLSelectElement>('.note-ed-folder')!
    picker.value = workId
    picker.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.folderId).toBe(workId))
    expect(overlay.querySelector('.note-list-row[data-id="n1"] .note-list-folder')?.textContent).toBe('Projects')

    overlay.querySelector<HTMLButtonElement>(`[data-folder-delete="${workId}"]`)!.click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(confirm.mock.calls[0][0].message).toContain('Projects')
    await vi.waitFor(() => expect(storedFolders()).toHaveLength(0))
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.folderId).toBeUndefined())
    expect(overlay.querySelector('.note-folder-row[data-folder-id="all"]')?.classList.contains('is-active')).toBe(true)
    expect(overlay.querySelector('.note-list-row[data-id="n1"]')).not.toBeNull()
  })

  it('pins a note to the top of the list and sidebar and unpins it again', async () => {
    mount([
      { id: 'n1', text: 'Older', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Newer', createdAt: 2, updatedAt: 2 },
    ])
    const overlay = openRow('n1')
    const pin = overlay.querySelector<HTMLButtonElement>('.note-ed-pin')!
    expect(pin.getAttribute('aria-pressed')).toBe('false')
    expect(pin.getAttribute('aria-label')).toBe(t('notePin'))

    pin.click()
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.pinned).toBe(true))
    expect(pin.getAttribute('aria-pressed')).toBe('true')
    expect(pin.getAttribute('aria-label')).toBe(t('noteUnpin'))
    expect(pin.querySelector('i')?.className).toContain('ri-pushpin-fill')
    expect(overlay.querySelector('.note-group-label')?.textContent).toBe(t('notePinned'))
    expect(overlay.querySelector('.note-list-row')?.dataset.id).toBe('n1')
    expect(overlay.querySelector('.note-list-row .note-list-pin')).not.toBeNull()
    expect(document.querySelector('#noteItemsContainer .note-item')?.dataset.id).toBe('n1')
    expect(document.querySelector('#noteItemsContainer .note-row-pin')).not.toBeNull()

    pin.click()
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.pinned).toBeUndefined())
    expect(overlay.querySelector('.note-group-label')?.textContent).toBe(t('noteGroupEarlier'))
    expect(overlay.querySelector('.note-list-row')?.dataset.id).toBe('n2')
    expect(document.querySelector('#noteItemsContainer .note-row-pin')).toBeNull()
  })

  it('reports whole days left before a trashed note is purged', () => {
    const now = Date.now()
    expect(trashDaysLeft({ id: 'a', text: 'x', createdAt: 1, deletedAt: now }, now)).toBe(30)
    expect(trashDaysLeft({ id: 'b', text: 'x', createdAt: 1, deletedAt: now - 29.5 * 86_400_000 }, now)).toBe(1)
    expect(trashDaysLeft({ id: 'c', text: 'x', createdAt: 1, deletedAt: now - TRASH_RETENTION_MS }, now)).toBe(0)
  })

  it('restores notes from Recently deleted and deletes them permanently after confirmation', async () => {
    const confirm = vi.fn(async () => true)
    const onToast = vi.fn()
    mount([
      { id: 'n1', text: 'Keep me\n**Bold** body', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Second', createdAt: 2, updatedAt: 2 },
    ], { confirm, onToast })
    const overlay = openRow('n2')

    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-del')!.click()
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.deletedAt).toBeTypeOf('number'))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(1)
    const trashRow = () => overlay.querySelector<HTMLButtonElement>('.note-folder-row[data-folder-id="trash"]')!
    expect(trashRow().querySelector('.note-folder-count')?.textContent).toBe('1')

    trashRow().click()
    const trashItem = overlay.querySelector<HTMLElement>('.note-list-row[data-id="n1"]')!
    expect(trashItem.querySelector('.note-list-del')?.getAttribute('aria-label'))
      .toBe(`${t('noteDeleteForever')}: Keep me`)
    expect(trashItem.querySelector('.note-list-retention')?.textContent)
      .toBe(t('noteTrashDaysLeft', { days: '30' }))
    trashItem.querySelector<HTMLButtonElement>('.note-list-btn')!.click()
    expect(overlay.querySelector('.note-ed-trash-hint')?.textContent).toContain(t('noteTrashBanner'))
    expect(overlay.querySelector('.note-ed-trash-retention')?.textContent).toBe(t('noteTrashRetention'))
    expect(overlay.querySelector('.note-ed-preview-title')?.textContent).toBe('Keep me')
    expect(overlay.querySelector('.note-ed-preview-body strong')?.textContent).toBe('Bold')

    overlay.querySelector<HTMLButtonElement>('[data-note-action="restore"]')!.click()
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.deletedAt).toBeUndefined())
    expect(onToast).toHaveBeenCalledWith(t('noteRestored'))
    expect(overlay.querySelector('.note-wb-empty')?.textContent).toContain(t('noteTrashEmpty'))
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(2)

    // Back to All notes: delete it again, then remove it for good from the trash editor.
    overlay.querySelector<HTMLButtonElement>('.note-folder-row[data-folder-id="all"]')!.click()
    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-del')!.click()
    await vi.waitFor(() => expect(storedNotes().find(note => note.id === 'n1')?.deletedAt).toBeTypeOf('number'))
    overlay.querySelector<HTMLButtonElement>('.note-folder-row[data-folder-id="trash"]')!.click()
    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-btn')!.click()
    overlay.querySelector<HTMLButtonElement>('[data-note-action="delete-forever"]')!.click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(confirm.mock.calls[0][0].message).toContain('Keep me')
    expect(confirm.mock.calls[0][0].message).not.toMatch(/can't be undone/i)
    await vi.waitFor(() => expect(storedNotes().some(note => note.id === 'n1')).toBe(false))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(0)
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(1)
  })

  it('empties the trash after confirmation and restores everything from the undo toast', async () => {
    const confirm = vi.fn(async () => true)
    const now = Date.now()
    mount([
      { id: 't1', text: 'First', createdAt: 1, deletedAt: now },
      { id: 't2', text: 'Second', createdAt: 2, deletedAt: now },
      { id: 'live', text: 'Live', createdAt: 3 },
    ], { confirm })
    let undo: (() => void | Promise<void>) | null = null
    const captureUndo = (event: Event) => { undo = (event as CustomEvent).detail.undo }
    document.addEventListener('lancer:undo-toast', captureUndo)

    const overlay = openSeeAll()
    overlay.querySelector<HTMLButtonElement>('.note-folder-row[data-folder-id="trash"]')!.click()
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2)
    const empty = overlay.querySelector<HTMLButtonElement>('.note-trash-empty')!
    expect(empty.disabled).toBe(false)
    empty.click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(confirm.mock.calls[0][0].message).toBe(t('noteEmptyTrashConfirm', { count: '2' }))
    expect(confirm.mock.calls[0][0].message).not.toMatch(/can't be undone/i)
    await vi.waitFor(() => expect(storedNotes().map(note => note.id)).toEqual(['live']))
    expect(overlay.querySelector('.note-wb-empty')?.textContent).toContain(t('noteTrashEmpty'))
    expect(overlay.querySelector<HTMLButtonElement>('.note-trash-empty')?.disabled).toBe(true)

    expect(undo).not.toBeNull()
    await undo!()
    await vi.waitFor(() => expect(storedNotes().map(note => note.id).sort()).toEqual(['live', 't1', 't2']))
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2))
    document.removeEventListener('lancer:undo-toast', captureUndo)
  })

  it('reorders custom folders by dragging them and persists the order', async () => {
    store.set(FOLDERS_KEY, JSON.stringify([
      { id: 'f1', name: 'Work', createdAt: 1 },
      { id: 'f2', name: 'Ideas', createdAt: 2 },
    ]))
    widget = new NoteWidget([{ id: 'n1', text: 'Task', createdAt: 1, updatedAt: 1 }])
    await sleep(0)
    widget.mount(document.body)
    const overlay = openSeeAll()

    const f1 = overlay.querySelector<HTMLElement>('.note-folder-item[data-folder-item="f1"]')!
    const f2 = overlay.querySelector<HTMLElement>('.note-folder-item[data-folder-item="f2"]')!
    expect(f1.getAttribute('draggable')).toBe('true')
    f1.dispatchEvent(new Event('dragstart', { bubbles: true }))
    expect(f1.classList.contains('is-dragging')).toBe(true)
    f2.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
    expect(f2.classList.contains('is-drop-after')).toBe(true)
    f2.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))

    await vi.waitFor(() => expect(storedFolders().map(folder => folder.id)).toEqual(['f2', 'f1']))
    expect([...overlay.querySelectorAll<HTMLElement>('.note-folder-item[data-folder-item]')]
      .map(el => el.dataset.folderItem)).toEqual(['f2', 'f1'])
    expect(overlay.querySelector('.note-folder-item.is-dragging, .note-folder-item.is-drop-after')).toBeNull()
    expect(overlay.querySelector<HTMLSelectElement>('.note-folder-select')?.textContent)
      .toContain('Work')
  })

  it('sorts the note list by edited date, created date or title', async () => {
    mount([
      { id: 'n1', text: 'Alpha', createdAt: 100, updatedAt: 300 },
      { id: 'n2', text: 'Beta', createdAt: 300, updatedAt: 100 },
      { id: 'n3', text: 'Gamma', createdAt: 200, updatedAt: 200 },
    ])
    const overlay = openSeeAll()
    const order = () => [...overlay.querySelectorAll<HTMLElement>('.note-list-row')].map(row => row.dataset.id)
    const sort = overlay.querySelector<HTMLSelectElement>('.note-sort-select')!

    expect(sort.getAttribute('aria-label')).toBe(t('noteSortLabel'))
    expect(order()).toEqual(['n1', 'n3', 'n2'])

    sort.value = 'created'
    sort.dispatchEvent(new Event('change'))
    expect(order()).toEqual(['n2', 'n3', 'n1'])
    expect(localStorage.getItem('lancer:note-sort')).toBe('created')

    sort.value = 'title'
    sort.dispatchEvent(new Event('change'))
    expect(order()).toEqual(['n1', 'n2', 'n3'])

    sort.value = 'updated'
    sort.dispatchEvent(new Event('change'))
    expect(order()).toEqual(['n1', 'n3', 'n2'])
  })

  it('moves notes between folders by dragging rows onto a folder', async () => {
    store.set(FOLDERS_KEY, JSON.stringify([{ id: 'f1', name: 'Work', createdAt: 1 }]))
    store.set(NOTES_KEY, JSON.stringify([{ id: 'n1', text: 'Task list', createdAt: 1, updatedAt: 1 }]))
    widget = new NoteWidget([{ id: 'n1', text: 'Task list', createdAt: 1, updatedAt: 1 }])
    await sleep(0)
    widget.mount(document.body)
    const overlay = openSeeAll()

    const row = overlay.querySelector<HTMLElement>('.note-list-row[data-id="n1"]')!
    row.dispatchEvent(new Event('dragstart', { bubbles: true }))
    expect(row.classList.contains('is-dragging')).toBe(true)
    const target = overlay.querySelector<HTMLElement>('.note-folder-item[data-drop-folder="f1"]')!
    target.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
    expect(target.classList.contains('is-drop-target')).toBe(true)
    target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))

    await vi.waitFor(() => expect(storedNotes()[0].folderId).toBe('f1'))
    expect(overlay.querySelector('.note-list-row[data-id="n1"] .note-list-folder')?.textContent).toBe('Work')
    expect(overlay.querySelector('.note-list-row.is-dragging')).toBeNull()
    expect(overlay.querySelector('.note-folder-row[data-folder-id="f1"] .note-folder-count')?.textContent).toBe('1')

    // The editor picker moves the same note back to the default folder.
    const picker = overlay.querySelector<HTMLSelectElement>('.note-ed-folder')!
    expect(picker.value).toBe('f1')
    picker.value = 'default'
    picker.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(storedNotes()[0].folderId).toBeUndefined())
    expect(overlay.querySelector('.note-list-folder')).toBeNull()
  })

  it('accepts drops on the default folder and Recently deleted smart rows', async () => {
    store.set(FOLDERS_KEY, JSON.stringify([{ id: 'f1', name: 'Work', createdAt: 1 }]))
    store.set(NOTES_KEY, JSON.stringify([
      { id: 'n1', text: 'Task list', createdAt: 1, updatedAt: 1, folderId: 'f1' },
      { id: 'n2', text: 'Other', createdAt: 2, updatedAt: 2 },
    ]))
    widget = new NoteWidget(await loadNotes())
    await sleep(0)
    widget.mount(document.body)
    const overlay = openSeeAll()

    const drag = (id: string, selector: string): HTMLElement => {
      const row = overlay.querySelector<HTMLElement>(`.note-list-row[data-id="${id}"]`)!
      row.dispatchEvent(new Event('dragstart', { bubbles: true }))
      const target = overlay.querySelector<HTMLElement>(selector)!
      target.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
      expect(target.classList.contains('is-drop-target')).toBe(true)
      target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
      return target
    }

    // Dragging back onto the default "Notes" row clears the folder.
    drag('n1', '.note-folder-row[data-folder-id="default"]')
    await vi.waitFor(() => expect(storedNotes().find(n => n.id === 'n1')?.folderId).toBeUndefined())
    expect(overlay.querySelector('.note-folder-row[data-folder-id="default"] .note-folder-count')?.textContent).toBe('2')

    // Dropping on Recently deleted is the same soft delete as the row button.
    let undo: (() => void | Promise<void>) | null = null
    const captureUndo = (event: Event) => { undo = (event as CustomEvent).detail.undo }
    document.addEventListener('lancer:undo-toast', captureUndo)
    drag('n2', '.note-folder-row[data-folder-id="trash"]')
    await vi.waitFor(() => expect(storedNotes().find(n => n.id === 'n2')?.deletedAt).toBeTypeOf('number'))
    expect(overlay.querySelector('.note-list-row[data-id="n2"]')).toBeNull()
    expect(undo).not.toBeNull()
    document.removeEventListener('lancer:undo-toast', captureUndo)
  })

  it('keeps focus in the workbench after deleting a note from the list or the editor', async () => {
    mount([
      { id: 'n1', text: 'First note', createdAt: 2, updatedAt: 2 },
      { id: 'n2', text: 'Second note', createdAt: 1, updatedAt: 1 },
    ])
    const overlay = openRow('n1')
    await nextFrame()

    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-del')!.click()
    await vi.waitFor(() => expect(storedNotes().find(n => n.id === 'n1')?.deletedAt).toBeTypeOf('number'))
    expect(overlay.querySelector('.note-list-row.is-selected')?.getAttribute('data-id')).toBe('n2')
    expect(document.activeElement).toBe(overlay.querySelector('.note-list-row[data-id="n2"] .note-list-btn'))

    overlay.querySelector<HTMLButtonElement>('.note-ed-delete')!.click()
    await vi.waitFor(() => expect(storedNotes().find(n => n.id === 'n2')?.deletedAt).toBeTypeOf('number'))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(0)
    expect(document.activeElement).toBe(overlay.querySelector('.note-editor-new'))
  })

  it('reports a failed save, keeps the edit dirty and retries on the next change', async () => {
    const onToast = vi.fn()
    const note: NoteItem = { id: 'n1', text: 'Original', createdAt: 1, updatedAt: 1 }
    store.set(NOTES_KEY, JSON.stringify([note]))
    mount(await loadNotes(), { onToast })
    const overlay = openRow('n1')
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    const status = () => overlay.querySelector<HTMLElement>('.note-ed-status')!

    // Simulate Chrome's quota error: runtime.lastError is set while the set callback runs.
    const local = (globalThis as any).chrome.storage.local
    const realSet = local.set
    let failNext = true
    local.set = (obj: Record<string, string>, cb?: () => void) => {
      if (failNext) {
        failNext = false
        ;(globalThis as any).chrome.runtime.lastError = { message: 'QUOTA_BYTES quota exceeded' }
        cb?.()
        delete (globalThis as any).chrome.runtime.lastError
        return
      }
      realSet(obj, cb)
    }

    body.value = 'Edited offline'
    body.dispatchEvent(new Event('input'))
    expect(status().dataset.state).toBe('saving')
    await vi.waitFor(() => expect(status().dataset.state).toBe('error'), { timeout: 2000 })
    expect(status().textContent).toBe(t('noteSaveFailed'))
    expect(onToast).toHaveBeenCalledWith(t('noteSaveFailed'))
    expect(storedNotes()[0].text).toBe('Original')

    body.value = 'Edited online'
    body.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(storedNotes()[0].text).toContain('Edited online'), { timeout: 2000 })
    await vi.waitFor(() => expect(status().dataset.state).toBe('saved'))
  })

  it('manages folders from the picker row on narrow widths', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    try {
      const confirm = vi.fn(async () => true)
      store.set(FOLDERS_KEY, JSON.stringify([{ id: 'f1', name: 'Work', createdAt: 1 }]))
      widget = new NoteWidget([{ id: 'n1', text: 'Task', createdAt: 1, updatedAt: 1 }], { confirm })
      await sleep(0)
      widget.mount(document.body)
      const overlay = openSeeAll()
      const editHost = overlay.querySelector<HTMLElement>('#noteFolderNarrowEdit')!
      const renameBtn = overlay.querySelector<HTMLButtonElement>('.note-folder-mini-rename')!
      const deleteBtn = overlay.querySelector<HTMLButtonElement>('.note-folder-mini-delete')!
      expect(editHost.hidden).toBe(true)
      expect(renameBtn.hidden).toBe(true)
      expect(deleteBtn.hidden).toBe(true)

      overlay.querySelector<HTMLButtonElement>('.note-folder-mini-add')!.click()
      expect(editHost.hidden).toBe(false)
      const createInput = editHost.querySelector<HTMLInputElement>('.note-folder-input')!
      expect(document.activeElement).toBe(createInput)
      // The hidden sidebar must not render a duplicate input.
      expect(overlay.querySelectorAll('.note-folder-input')).toHaveLength(1)
      createInput.value = 'Ideas'
      createInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await vi.waitFor(() => expect(storedFolders().map(folder => folder.name)).toEqual(['Work', 'Ideas']))
      const ideasId = storedFolders()[1].id
      expect(overlay.querySelector<HTMLSelectElement>('.note-folder-select')?.value).toBe(ideasId)
      expect(editHost.hidden).toBe(true)
      expect(renameBtn.hidden).toBe(false)
      expect(deleteBtn.hidden).toBe(false)

      renameBtn.click()
      const renameInput = editHost.querySelector<HTMLInputElement>('.note-folder-input')!
      expect(renameInput.value).toBe('Ideas')
      renameInput.value = 'Reading'
      renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await vi.waitFor(() => expect(storedFolders()[1].name).toBe('Reading'))

      renameBtn.click()
      const cancelInput = editHost.querySelector<HTMLInputElement>('.note-folder-input')!
      cancelInput.value = 'Nope'
      cancelInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(editHost.hidden).toBe(true)
      expect(storedFolders()[1].name).toBe('Reading')
      expect(document.activeElement).toBe(overlay.querySelector('.note-folder-select'))

      deleteBtn.click()
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
      await vi.waitFor(() => expect(storedFolders().map(folder => folder.name)).toEqual(['Work']))
      expect(renameBtn.hidden).toBe(true)
      expect(deleteBtn.hidden).toBe(true)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
    }
  })

  it('formats Markdown from the toolbar and renders a safe preview', () => {
    mount([{ id: 'n1', text: 'Trip plan\nPack bags', createdAt: 1, updatedAt: 1 }])
    const overlay = openRow('n1')
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    expect(overlay.querySelectorAll('.note-md-btn')).toHaveLength(10)

    body.focus()
    body.setSelectionRange(0, 4)
    overlay.querySelector<HTMLButtonElement>('.note-md-btn[data-md="bold"]')!.click()
    expect(body.value).toBe('**Pack** bags')
    expect(body.selectionStart).toBe(2)
    expect(body.selectionEnd).toBe(6)

    body.setSelectionRange(2, 6)
    overlay.querySelector<HTMLButtonElement>('.note-md-btn[data-md="strikethrough"]')!.click()
    expect(body.value).toBe('**~~Pack~~** bags')

    body.value = 'Buy milk'
    body.dispatchEvent(new Event('input'))
    body.setSelectionRange(0, 0)
    overlay.querySelector<HTMLButtonElement>('.note-md-btn[data-md="checklist"]')!.click()
    expect(body.value).toBe('- [ ] Buy milk')

    body.value = '## Heading\n\n**Bold** and *italic*\n\n- [x] Done\n- [ ] Todo\n\n> Quote\n\n[Site](https://example.com)\n\n<script>alert(1)</script>'
    body.dispatchEvent(new Event('input'))
    overlay.querySelector<HTMLButtonElement>('[data-note-mode="preview"]')!.click()
    const preview = overlay.querySelector<HTMLElement>('.note-ed-preview-body')!
    expect(preview.querySelector('h2')?.textContent).toBe('Heading')
    expect(preview.querySelector('strong')?.textContent).toBe('Bold')
    expect(preview.querySelector('em')?.textContent).toBe('italic')
    expect(preview.querySelectorAll('.md-task')).toHaveLength(2)
    expect(preview.querySelector('.md-check.is-checked')).not.toBeNull()
    expect(preview.querySelector('blockquote')?.textContent).toContain('Quote')
    expect(preview.querySelector('a')?.getAttribute('href')).toBe('https://example.com')
    expect(preview.querySelector('a')?.getAttribute('target')).toBe('_blank')
    expect(preview.querySelector('script')).toBeNull()
    expect(preview.textContent).toContain('<script>alert(1)</script>')
    expect(overlay.querySelector('[data-note-mode="preview"]')?.getAttribute('aria-pressed')).toBe('true')

    overlay.querySelector<HTMLButtonElement>('[data-note-mode="edit"]')!.click()
    expect(overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')?.value).toContain('## Heading')
  })

  it('groups notes by Today, Yesterday, previous days and Earlier', () => {
    const at = (daysAgo: number) => {
      const date = new Date()
      date.setHours(12, 0, 0, 0)
      date.setDate(date.getDate() - daysAgo)
      return date.getTime()
    }
    mount([
      { id: 'today', text: 'Today note', createdAt: at(0), updatedAt: at(0) },
      { id: 'yesterday', text: 'Yesterday note', createdAt: at(1), updatedAt: at(1) },
      { id: 'week', text: 'Week note', createdAt: at(3), updatedAt: at(3) },
      { id: 'month', text: 'Month note', createdAt: at(15), updatedAt: at(15) },
      { id: 'earlier', text: 'Earlier note', createdAt: at(60), updatedAt: at(60) },
    ])
    const overlay = openSeeAll()
    const labels = [...overlay.querySelectorAll<HTMLElement>('.note-group-label')].map(el => el.textContent)
    expect(labels).toEqual([
      t('noteGroupToday'),
      t('noteGroupYesterday'),
      t('noteGroupPrevious7'),
      t('noteGroupPrevious30'),
      t('noteGroupEarlier'),
    ])
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(5)
  })

  it('shows edited, created and character metadata in the editor footer', () => {
    const created = new Date(2026, 0, 5, 9, 30).getTime()
    const updated = new Date(2026, 0, 6, 10, 15).getTime()
    mount([{ id: 'n1', text: 'Plan\nBody', createdAt: created, updatedAt: updated }])
    const overlay = openRow('n1')
    const meta = overlay.querySelector('.note-ed-meta')?.textContent ?? ''
    expect(meta).toContain(t('noteEdited', { time: formatNoteTimestamp(updated, 'en') }))
    expect(meta).toContain(t('noteCreated', { time: formatNoteTimestamp(created, 'en') }))
    expect(meta).toContain(t('noteChars', { count: '9' }))
  })

  it('filters the list from the workbench search box and clears the query before closing', () => {
    mount([
      { id: 'n1', text: 'Buy milk', createdAt: 1, updatedAt: 1 },
      { id: 'n2', text: 'Ship release', createdAt: 2, updatedAt: 2 },
    ])
    const overlay = openSeeAll()
    const search = overlay.querySelector<HTMLInputElement>('.note-wb-search-input')!

    search.value = 'milk'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(1)
    expect(overlay.querySelector('.note-list-title')?.textContent).toBe('Buy milk')

    search.value = 'zzz'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(0)
    expect(overlay.querySelector('.note-wb-empty')?.textContent).toContain(t('noteSearchEmpty'))

    search.value = 'milk'
    search.dispatchEvent(new Event('input'))
    search.focus()
    closeWithEscape()
    // The first Escape clears the query instead of closing the workbench.
    expect(document.querySelector('.widget-focus-overlay')).toBe(overlay)
    expect(search.value).toBe('')
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2)

    closeWithEscape()
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
  })

  it('starts on the list at narrow widths and switches panes when a note is picked', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    try {
      mount([
        { id: 'n1', text: 'First note', createdAt: 1, updatedAt: 1 },
        { id: 'n2', text: 'Second note', createdAt: 2, updatedAt: 2 },
      ])
      const overlay = openSeeAll()
      const app = overlay.querySelector<HTMLElement>('.note-app')!
      expect(app.classList.contains('has-selection')).toBe(false)
      expect(overlay.querySelector('.note-editor-empty')).not.toBeNull()

      overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n2"] .note-list-btn')!.click()
      expect(app.classList.contains('has-selection')).toBe(true)
      expect(overlay.querySelector<HTMLInputElement>('.note-ed-title')?.value).toBe('Second note')

      overlay.querySelector<HTMLButtonElement>('.note-ed-back')!.click()
      expect(app.classList.contains('has-selection')).toBe(false)
      expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
    }
  })

  it('toggles task checkboxes in preview and writes the Markdown source back', async () => {
    mount([{ id: 'n1', text: 'Plan\n- [ ] Todo\n- [x] Done', createdAt: 1, updatedAt: 1 }])
    const overlay = openRow('n1')
    overlay.querySelector<HTMLButtonElement>('[data-note-mode="preview"]')!.click()
    const checks = () => [...overlay.querySelectorAll<HTMLElement>('.note-ed-preview-body .md-check')]
    expect(checks()).toHaveLength(2)
    expect(checks()[0].getAttribute('role')).toBe('checkbox')
    expect(checks()[0].getAttribute('aria-checked')).toBe('false')

    checks()[0].click()
    await vi.waitFor(() => expect(storedNotes()[0].text).toBe('Plan\n- [x] Todo\n- [x] Done'))
    expect(checks()[0].getAttribute('aria-checked')).toBe('true')

    checks()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() => expect(storedNotes()[0].text).toBe('Plan\n- [x] Todo\n- [ ] Done'))
    expect(checks()[1].getAttribute('aria-checked')).toBe('false')

    overlay.querySelector<HTMLButtonElement>('[data-note-mode="edit"]')!.click()
    expect(overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!.value).toBe('- [x] Todo\n- [ ] Done')
  })

  it('supports workbench shortcuts and arrow-key note navigation', async () => {
    mount([
      { id: 'n1', text: 'First note', createdAt: 3, updatedAt: 3 },
      { id: 'n2', text: 'Second note', createdAt: 2, updatedAt: 2 },
      { id: 'n3', text: 'Third note', createdAt: 1, updatedAt: 1 },
    ])
    const overlay = openSeeAll()
    const search = overlay.querySelector<HTMLInputElement>('.note-wb-search-input')!
    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!

    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true }))
    expect(document.activeElement).toBe(search)

    // Cmd/Ctrl+N is reserved by Chrome; Alt+N (e.code keeps Option+N working
    // on macOS) creates the note instead.
    const countBefore = overlay.querySelectorAll('.note-list-row').length
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', metaKey: true, bubbles: true }))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(countBefore)
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', altKey: true, bubbles: true }))
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(countBefore + 1))
    expect(document.activeElement).toBe(overlay.querySelector('.note-ed-title'))

    // ArrowDown in the search box moves into the note list.
    search.focus()
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(document.activeElement?.closest('.note-list-row')).not.toBeNull()

    overlay.querySelector<HTMLElement>('.note-ed-title')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }))
    expect(overlay.querySelector('.note-ed-preview')).not.toBeNull()

    overlay.querySelector<HTMLElement>('[data-note-mode="preview"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }))
    expect(overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')).not.toBeNull()

    const editorBody = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    editorBody.value = 'call'
    editorBody.setSelectionRange(0, 4)
    editorBody.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))
    expect(editorBody.value).toBe('[call](https://)')

    // Shortcuts still work when focus escapes the workbench body (for example
    // after clicking the dialog header).
    ;(document.activeElement as HTMLElement | null)?.blur()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }))
    expect(overlay.querySelector('.note-ed-preview')).not.toBeNull()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }))
    expect(overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')).not.toBeNull()

    const rows = () => [...overlay.querySelectorAll<HTMLElement>('.note-list-row')]
      .map(row => row.getAttribute('data-id'))
    expect(rows()[0]).not.toBe('n3')
    const firstRow = rows()[0]!
    overlay.querySelector<HTMLElement>(`.note-list-row[data-id="${firstRow}"] .note-list-btn`)!.focus()
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement?.closest('.note-list-row')?.getAttribute('data-id')).toBe(rows()[1])
    expect(overlay.querySelector('.note-list-row.is-selected')?.getAttribute('data-id')).toBe(rows()[1])
  })

  it('shows a near-limit counter and keeps editor focus on a date tick', () => {
    mount([{ id: 'n1', text: 'Short', createdAt: 1, updatedAt: 1 }])
    const overlay = openRow('n1')
    const limit = overlay.querySelector<HTMLElement>('.note-ed-limit')!
    expect(limit.hidden).toBe(true)

    const body = overlay.querySelector<HTMLTextAreaElement>('.note-ed-body')!
    body.value = 'x'.repeat(1900)
    body.dispatchEvent(new Event('input'))
    expect(limit.hidden).toBe(false)
    expect(limit.textContent).toContain('/2000')
    expect(limit.classList.contains('is-near-limit')).toBe(true)

    body.focus()
    document.dispatchEvent(new Event('lancer:date-tick'))
    expect(document.activeElement).toBe(body)
    expect(overlay.querySelector('.note-list-row[data-id="n1"]')).not.toBeNull()
  })

  it('saves the composer with Enter but leaves Shift+Enter and IME alone', async () => {
    mount([])
    const input = document.querySelector<HTMLTextAreaElement>('#noteInputField')!

    input.value = 'First note'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() => expect(storedNotes()).toHaveLength(1))
    expect(storedNotes()[0].text).toBe('First note')
    expect(document.querySelector('#noteSeeAllCount')?.textContent).toBe('(1)')

    input.value = 'Still drafting'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
    await sleep(10)
    expect(input.value).toBe('Still drafting')
    expect(storedNotes()).toHaveLength(1)

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))
    await sleep(10)
    expect(input.value).toBe('Still drafting')
    expect(storedNotes()).toHaveLength(1)
  })

  it('labels the icon-only add button', () => {
    mount([])
    const button = document.querySelector<HTMLButtonElement>('#noteSubmitBtn')!
    expect(button.getAttribute('aria-label')).toBe('Add')
    expect(button.getAttribute('title')).toBe('Add')
  })

  it('no longer renders task-completion controls', () => {
    mount([])
    expect(document.querySelector('#clearDoneBtn')).toBeNull()
    expect(document.querySelector('.note-checkbox')).toBeNull()
  })

  it('merges concurrent note writes by id instead of replacing them', async () => {
    const base: NoteItem[] = [{ id: 'base', text: 'Base', createdAt: 1 }]
    store.set(NOTES_KEY, JSON.stringify(base))
    const notes = await loadNotes()
    notes.push({ id: 'local', text: 'Local', createdAt: 2 })
    store.set(NOTES_KEY, JSON.stringify([
      ...base,
      { id: 'remote', text: 'Remote', createdAt: 3 },
    ]))

    await saveNotes(notes)

    expect(storedNotes().map(n => n.id)).toEqual(['base', 'local', 'remote'])
    expect(notes.map(n => n.id)).toEqual(['base', 'local', 'remote'])
  })

  it('retires old trash on the date tick but leaves an unsaved draft intact', async () => {
    const now = Date.now()
    const old: NoteItem = { id: 'old', text: 'Old trash', createdAt: 1, deletedAt: now - TRASH_RETENTION_MS - 1000 }
    const active: NoteItem = { id: 'active', text: 'Keep me', createdAt: 2 }
    store.set(NOTES_KEY, JSON.stringify([old, active]))
    mount([old, active])

    // An actively typed draft blocks the cleanup so a remote reload cannot
    // discard it; the expired note must survive until the draft is safe.
    const input = document.querySelector<HTMLTextAreaElement>('#noteInputField')!
    input.value = 'Unsaved draft'
    input.dispatchEvent(new Event('input'))
    document.dispatchEvent(new CustomEvent('lancer:date-tick'))
    expect(storedNotes().map(note => note.id)).toEqual(['old', 'active'])

    input.dispatchEvent(new Event('blur'))
    await vi.waitFor(() => expect(storedNotes().map(note => note.id)).toContain('old'))
    document.dispatchEvent(new CustomEvent('lancer:date-tick'))
    await vi.waitFor(() => expect(storedNotes().map(note => note.id)).toEqual(['active']))
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(1)
  })

  it('keeps legacy > text editable and caps input at the shared limit', async () => {
    const legacy: NoteItem = { id: 'quote', text: '> Famous quote', createdAt: 1 }
    store.set(NOTES_KEY, JSON.stringify([legacy]))
    mount([legacy])

    expect(document.querySelector('.note-checkbox')).toBeNull()
    expect(document.querySelector('#noteItemsContainer .note-row-title')?.textContent).toBe('Famous quote')

    const overlay = openRow('quote')
    expect(overlay.querySelector<HTMLInputElement>('.note-ed-title')?.value).toBe('> Famous quote')
    overlay.querySelector<HTMLButtonElement>('.widget-focus-close')!.click()

    const input = document.querySelector<HTMLTextAreaElement>('#noteInputField')!
    expect(input.maxLength).toBe(2000)
    input.value = 'x'.repeat(2500)
    input.dispatchEvent(new Event('input'))
    document.querySelector<HTMLButtonElement>('#noteSubmitBtn')!.click()
    await vi.waitFor(() => expect(storedNotes()).toHaveLength(2))
    expect(storedNotes()[0].text).toHaveLength(2000)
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
