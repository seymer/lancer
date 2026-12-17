import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoteItem, ReadLaterData } from '../src/types'
import { ConfirmModal } from '../src/components/ConfirmModal'
import { NoteWidget } from '../src/components/NoteWidget'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { WidgetFocusShell } from '../src/components/WidgetFocusShell'
import { initLocale, t } from '../src/i18n'
import { clearSyncedCloudData } from '../src/store/storage'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

const NOTES_KEY = 'lancer_notes'
const RL_KEY = 'lancer_read_later'

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void

let store: Map<string, string>
let listeners: Set<Listener>

/** Chrome mock that persists to an in-memory map and emits onChanged like the real API. */
function installChrome(): void {
  store = new Map()
  listeners = new Set()
  store.set('lancer_data', JSON.stringify({ settings: { openLinkIn: 'newTab', syncEnabled: false } }))
  ;(globalThis as any).chrome = {
    runtime: {
      sendMessage: () => Promise.resolve(),
      onMessage: { addListener() {}, removeListener() {} },
      connect: () => ({ onDisconnect: { addListener() {} } }),
      getURL: (p: string) => 'chrome-extension://fake/' + p,
    },
    storage: {
      local: {
        get(key: string, cb: (result: Record<string, string>) => void) {
          const result: Record<string, string> = {}
          if (key && store.has(key)) result[key] = store.get(key)!
          cb(result)
        },
        set(obj: Record<string, string>, cb?: () => void) {
          const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {}
          for (const [key, value] of Object.entries(obj)) {
            changes[key] = { oldValue: store.get(key), newValue: value }
            store.set(key, value)
          }
          cb?.()
          for (const listener of [...listeners]) listener(changes, 'local')
        },
        remove(key: string, cb?: () => void) {
          store.delete(key)
          cb?.()
        },
      },
      sync: {
        get: (_key: unknown, cb?: (result: Record<string, unknown>) => void) => {
          const result = {}
          if (cb) { cb(result); return }
          return Promise.resolve(result)
        },
        set: (_obj: unknown, cb?: () => void) => cb?.(),
        remove: (_key: unknown, cb?: () => void) => cb?.(),
      },
      onChanged: {
        addListener(fn: Listener) { listeners.add(fn) },
        removeListener(fn: Listener) { listeners.delete(fn) },
      },
    },
    tabs: { create: vi.fn(async () => ({ id: 1 })), update: vi.fn(async () => ({ id: 1 })) },
  }
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve(null)))

interface UndoDetail { message: string; undo: () => void | Promise<void> }

describe('WidgetFocusShell', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('renders a labelled modal dialog, focuses the preferred control and closes on Escape', async () => {
    const shell = new WidgetFocusShell()
    const trigger = document.createElement('button')
    trigger.textContent = 'open'
    document.body.appendChild(trigger)
    trigger.focus()
    const onClose = vi.fn()

    const body = shell.open({
      id: 'demoFocus',
      title: 'Demo',
      icon: 'ri-sticky-note-line',
      initialFocus: rootEl => rootEl.querySelector<HTMLElement>('.demo-input'),
      onClose,
    })
    body.innerHTML = '<input class="demo-input"><button class="demo-btn">ok</button>'

    expect(shell.isOpen).toBe(true)
    expect(shell.body).toBe(body)
    const dialog = document.querySelector<HTMLElement>('.widget-focus-dialog')!
    expect(dialog.getAttribute('role')).toBe('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-labelledby')).toBe('demoFocusTitle')
    expect(document.querySelector('#demoFocusTitle')?.textContent).toBe('Demo')
    expect(document.querySelector('.widget-focus-icon')?.className).toContain('ri-sticky-note-line')

    shell.setSummary('2 items')
    expect(document.querySelector('.widget-focus-summary')?.textContent).toBe('2 items')

    await nextFrame()
    expect(document.activeElement).toBe(body.querySelector('.demo-input'))

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(shell.isOpen).toBe(false)
    expect(shell.body).toBeNull()
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    expect(onClose).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    expect(document.activeElement).toBe(trigger)
  })

  it('lets beforeEscape consume Escape and closes from the backdrop or the close button', () => {
    const shell = new WidgetFocusShell()
    let consumed = 0
    shell.open({
      id: 'demoFocus',
      title: 'Demo',
      beforeEscape: () => { consumed++; return true },
    })

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(consumed).toBe(1)
    expect(shell.isOpen).toBe(true)

    document.querySelector<HTMLElement>('.widget-focus-overlay')!.click()
    expect(shell.isOpen).toBe(false)

    shell.open({ id: 'demoFocus', title: 'Demo' })
    document.querySelector<HTMLElement>('.widget-focus-close')!.click()
    expect(shell.isOpen).toBe(false)
  })

  it('keeps a confirm opened from the workbench topmost instead of inert behind it', async () => {
    await initLocale('en')
    const confirm = new ConfirmModal()
    const shell = new WidgetFocusShell()
    shell.open({ id: 'demoFocus', title: 'Demo' })

    const answer = confirm.open({ title: 'Delete folder', message: 'Delete “Work”?', confirmText: 'Delete', danger: true, essential: true })
    const confirmOverlay = document.querySelector<HTMLElement>('#confirmModalOverlay')!
    const workbenchOverlay = document.querySelector<HTMLElement>('.widget-focus-overlay')!
    // The confirm must be the last visible dialog so the focus trap treats it
    // as topmost and only inerts the workbench behind it.
    expect(document.body.lastElementChild).toBe(confirmOverlay)
    expect(confirmOverlay.hasAttribute('inert')).toBe(false)
    expect(workbenchOverlay.hasAttribute('inert')).toBe(true)

    confirmOverlay.querySelector<HTMLButtonElement>('#confirmOkBtn')!.click()
    // happy-dom loads no stylesheet, so the hidden overlay stays "visible"
    // until it leaves the DOM; remove it to mirror display:none in a browser.
    confirmOverlay.remove()
    await expect(answer).resolves.toBe(true)
    expect(shell.isOpen).toBe(true)
    await Promise.resolve()
    expect(workbenchOverlay.hasAttribute('inert')).toBe(false)
  })
})

describe('notes expanded workbench', () => {
  let widget: NoteWidget | null = null

  const seed: NoteItem[] = [
    { id: 'n1', text: 'Buy milk\nFrom the corner shop', createdAt: Date.now() - 60_000, updatedAt: Date.now() - 60_000 },
    { id: 'n2', text: 'Ship the expanded view', createdAt: Date.now() - 3_600_000, updatedAt: Date.now() - 3_600_000 },
  ]

  beforeEach(async () => {
    document.body.innerHTML = ''
    installChrome()
    store.set(NOTES_KEY, JSON.stringify(seed))
    await initLocale('en')
  })

  afterEach(() => {
    widget?.destroy()
    widget = null
    document.body.innerHTML = ''
    delete (globalThis as { chrome?: unknown }).chrome
  })

  function mount(): NoteWidget {
    widget = new NoteWidget(seed.map(note => ({ ...note })), {
      confirm: async () => true,
      onToast: () => {},
    })
    widget.mount(document.body)
    return widget
  }

  function openFromSeeAll(): HTMLElement {
    const trigger = document.querySelector<HTMLButtonElement>('#noteSeeAll')!
    trigger.focus()
    trigger.click()
    return document.querySelector<HTMLElement>('.widget-focus-overlay')!
  }

  it('opens a three-column workbench from the See all footer with folders, groups and a summary', async () => {
    mount()
    // The expand affordance lives at the bottom of the widget, not the header.
    expect(document.querySelector('.widget-expand-btn')).toBeNull()
    const trigger = document.querySelector<HTMLButtonElement>('#noteSeeAll')!
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger.textContent).toContain(t('noteSeeAll'))
    expect(trigger.textContent).toContain('(2)')

    const overlay = openFromSeeAll()
    const dialog = overlay.querySelector<HTMLElement>('.widget-focus-dialog')!
    expect(dialog.classList.contains('widget-focus-dialog--note')).toBe(true)
    expect(dialog.getAttribute('role')).toBe('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(overlay.querySelector('.widget-focus-title')?.textContent).toBe(t('noteTitle'))
    const totalChars = seed.reduce((sum, note) => sum + Array.from(note.text).length, 0)
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('noteWorkbenchSummary', { count: '2', chars: String(totalChars) }))

    expect(overlay.querySelector('.note-app')).not.toBeNull()
    expect(overlay.querySelector('.note-folders')).not.toBeNull()
    expect(overlay.querySelector('.note-list-col')).not.toBeNull()
    expect(overlay.querySelector('.note-editor-col')).not.toBeNull()
    expect([...overlay.querySelectorAll<HTMLElement>('.note-folder-row .note-folder-name')].map(el => el.textContent))
      .toEqual([t('noteFolderAll'), t('noteFolderDefault'), t('noteFolderTrash')])

    const rows = overlay.querySelectorAll<HTMLElement>('.note-list-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].dataset.id).toBe('n1')
    expect(rows[0].classList.contains('is-selected')).toBe(true)
    expect(rows[0].querySelector('.note-list-title')?.textContent).toBe('Buy milk')
    expect(rows[0].querySelector('.note-list-snippet')?.textContent).toBe('From the corner shop')
    expect(rows[0].querySelector('.note-list-time')?.textContent).toBeTruthy()
    expect(overlay.querySelector('.note-group-label')?.textContent).toBe(t('noteGroupToday'))

    // The sidebar keeps its compact preview rows underneath the dialog.
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(2)

    await nextFrame()
    expect(document.activeElement).toBe(overlay.querySelector('.note-ed-body'))
  })

  it('opens from a note row, clears the search with Escape first, then closes and restores focus', async () => {
    mount()
    const row = document.querySelector<HTMLButtonElement>('#noteItemsContainer .note-item[data-id="n2"] .note-text')!
    row.focus()
    row.click()
    const overlay = document.querySelector<HTMLElement>('.widget-focus-overlay')!
    expect(overlay.querySelector('.note-list-row.is-selected')?.dataset.id).toBe('n2')
    expect(overlay.querySelector<HTMLInputElement>('.note-ed-title')?.value).toBe('Ship the expanded view')

    const search = overlay.querySelector<HTMLInputElement>('.note-wb-search-input')!
    search.value = 'ship'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(1)

    // First Escape clears the focused search query instead of closing.
    search.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.widget-focus-overlay')).toBe(overlay)
    expect(search.value).toBe('')
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    await Promise.resolve()
    expect(document.activeElement)
      .toBe(document.querySelector('#noteItemsContainer .note-item[data-id="n2"] .note-text'))
  })

  it('resets search state on close and returns focus to the See all footer', async () => {
    mount()
    const overlay = openFromSeeAll()
    const search = overlay.querySelector<HTMLInputElement>('.note-wb-search-input')!
    search.value = 'milk'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(1)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    await Promise.resolve()
    expect(document.activeElement).toBe(document.querySelector('#noteSeeAll'))

    const reopened = openFromSeeAll()
    expect(reopened.querySelectorAll('.note-list-row')).toHaveLength(2)
    expect(reopened.querySelector<HTMLInputElement>('.note-wb-search-input')!.value).toBe('')
  })

  it('soft-deletes from the workbench list with an undo that restores both lists', async () => {
    mount()
    const overlay = openFromSeeAll()
    const toasts: UndoDetail[] = []
    const onToast = (e: Event) => { toasts.push((e as CustomEvent<UndoDetail>).detail) }
    document.addEventListener('lancer:undo-toast', onToast)

    overlay.querySelector<HTMLButtonElement>('.note-list-row[data-id="n1"] .note-list-del')!.click()
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(1))
    expect(overlay.querySelector('.note-list-row[data-id="n1"]')).toBeNull()
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(1)
    // The toast is raised after the delete finishes persisting.
    await vi.waitFor(() => expect(toasts).toHaveLength(1))
    await vi.waitFor(() => {
      const stored = JSON.parse(store.get(NOTES_KEY)!) as NoteItem[]
      expect(stored).toHaveLength(2)
      expect(stored.find(note => note.id === 'n1')?.deletedAt).toBeTypeOf('number')
    })

    await toasts[0].undo()
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-list-row')).toHaveLength(2))
    expect(overlay.querySelector('.note-list-row[data-id="n1"] .note-list-title')?.textContent).toBe('Buy milk')
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(2)
    await vi.waitFor(() => {
      const stored = JSON.parse(store.get(NOTES_KEY)!) as NoteItem[]
      expect(stored.find(note => note.id === 'n1')?.deletedAt).toBeUndefined()
    })
    document.removeEventListener('lancer:undo-toast', onToast)
  })
})

describe('read later expanded workbench', () => {
  let widget: ReadLaterWidget | null = null

  const seed: ReadLaterData = {
    ungrouped: [
      { id: 'u1', url: 'https://example.com/one', title: 'Example One', addedAt: 1 },
      { id: 'u2', url: 'https://docs.example.org/two', title: 'Docs Two', addedAt: 2 },
    ],
    groups: [
      {
        id: 'g1',
        name: 'Reading',
        addedAt: 10,
        items: [
          { id: 'g1a', url: 'https://news.ycombinator.com/item?id=1', title: 'HN Thread', addedAt: 3 },
          { id: 'g1b', url: 'file:///Users/me/notes.html', title: 'Local Notes', addedAt: 4 },
        ],
      },
    ],
  }

  beforeEach(async () => {
    document.body.innerHTML = ''
    await clearSyncedCloudData()
    installChrome()
    store.set(RL_KEY, JSON.stringify(seed))
    await initLocale('en')
  })

  afterEach(() => {
    widget?.destroy()
    widget = null
    document.body.innerHTML = ''
    delete (globalThis as { chrome?: unknown }).chrome
  })

  async function mount(): Promise<ReadLaterWidget> {
    const instance = new ReadLaterWidget({
      getOpenLinkIn: () => 'newTab',
      confirm: async () => true,
    })
    instance.mount(document.body)
    widget = instance
    await vi.waitFor(() => expect(document.querySelectorAll('.read-later-item')).toHaveLength(4))
    return instance
  }

  async function openWorkbench(): Promise<HTMLElement> {
    const trigger = document.querySelector<HTMLButtonElement>('#rlOpenWorkbench')!
    trigger.focus()
    trigger.click()
    const overlay = document.querySelector<HTMLElement>('.widget-focus-overlay')!
    await nextFrame()
    return overlay
  }

  it('opens the workbench from the footer entry with a summary, roomy sections and host labels', async () => {
    await mount()
    expect(document.querySelector('.widget-expand-btn')).toBeNull()
    expect(document.querySelector('#rlExpandBtn')).toBeNull()
    const trigger = document.querySelector<HTMLButtonElement>('#rlOpenWorkbench')!
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger.getAttribute('title')).toBe(t('readLaterSeeAllHint'))
    expect(trigger.textContent).toContain(t('readLaterSeeAll'))
    expect(trigger.querySelector('#rlOpenCount')?.textContent).toBe('(4)')

    const overlay = await openWorkbench()
    expect(overlay.querySelector('.widget-focus-title')?.textContent).toBe(t('readLaterTitle'))
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('readLaterWorkbenchSummary', { links: '4', groups: '1' }))

    const sections = overlay.querySelectorAll<HTMLElement>('.rl-wb-section')
    expect(sections).toHaveLength(2)
    expect(sections[0].querySelector('.rl-wb-group-name')?.textContent).toBe(t('readLaterUngrouped'))
    expect(sections[0].querySelector('.rl-wb-group-count')?.textContent).toBe('2')
    expect(sections[1].querySelector('.rl-wb-group-name')?.textContent).toBe('Reading')
    expect(sections[1].querySelector('.rl-wb-group-count')?.textContent).toBe('2')

    const items = overlay.querySelectorAll<HTMLElement>('.rl-wb-item')
    expect(items).toHaveLength(4)
    expect(items[0].querySelector('.rl-wb-item-title')?.textContent).toBe('Example One')
    expect(items[0].querySelector('.rl-wb-item-host')?.textContent).toBe('example.com')
    expect(items[3].querySelector('.rl-wb-item-host')?.textContent).toBe('file')

    // The expanded surface spells out every bulk action instead of abbreviating.
    expect([...overlay.querySelectorAll<HTMLElement>('[data-wb-action]')].map(btn => btn.dataset.wbAction))
      .toEqual(['addAll', 'selectTabs', 'import', 'shareAll', 'restoreAll', 'dedupe', 'clearAll'])
    expect(overlay.querySelector('[data-wb-action="clearAll"]')?.textContent).toBe(t('readLaterClearAll'))
    expect(document.activeElement).toBe(overlay.querySelector('.rl-wb-search-input'))
  })

  it('filters links and groups from the workbench search box', async () => {
    await mount()
    const overlay = await openWorkbench()
    const search = overlay.querySelector<HTMLInputElement>('.rl-wb-search-input')!

    search.value = 'docs'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.rl-wb-item')).toHaveLength(1)
    expect(overlay.querySelector('.rl-wb-item-title')?.textContent).toBe('Docs Two')
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('readLaterSearchCount', { shown: '1', total: '4' }))

    // A group name matches every link inside that group.
    search.value = 'reading'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.rl-wb-section')).toHaveLength(1)
    expect(overlay.querySelectorAll('.rl-wb-item')).toHaveLength(2)
    expect(overlay.querySelector('.rl-wb-group-name')?.textContent).toBe('Reading')
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('readLaterSearchCount', { shown: '2', total: '4' }))

    search.value = 'nothing-here'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.rl-wb-item')).toHaveLength(0)
    expect(overlay.querySelector('.rl-wb-noresults')?.textContent).toContain(t('readLaterSearchEmpty'))
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('readLaterSearchCount', { shown: '0', total: '4' }))
  })

  it('selects links inside the workbench and returns focus when selection ends', async () => {
    await mount()
    const overlay = await openWorkbench()

    const select = overlay.querySelector<HTMLButtonElement>('.read-later-group-select-btn[data-group-id="g1"]')!
    select.focus()
    select.click()
    const cancel = overlay.querySelector<HTMLButtonElement>('.read-later-group-select-cancel[data-group-id="g1"]')!
    expect(cancel).not.toBeNull()
    expect(document.activeElement).toBe(cancel)

    overlay.querySelector<HTMLElement>('.rl-wb-item[data-id="g1a"]')!.click()
    const selected = overlay.querySelector<HTMLElement>('.rl-wb-item[data-id="g1a"]')!
    expect(selected.classList.contains('is-selected')).toBe(true)
    expect(selected.querySelector('.read-later-item-cb')?.getAttribute('aria-pressed')).toBe('true')
    expect(overlay.querySelector('.rl-wb-section .read-later-selected-count')?.textContent).toBe('(1)')

    // Clicking the row again clears the selection.
    selected.click()
    expect(overlay.querySelector('.rl-wb-item[data-id="g1a"]')?.classList.contains('is-selected')).toBe(false)

    overlay.querySelector<HTMLElement>('.read-later-group-select-cancel[data-group-id="g1"]')!.click()
    expect(overlay.querySelector('.read-later-group-select-cancel')).toBeNull()
    expect(document.activeElement).toBe(
      overlay.querySelector('.read-later-group-select-btn[data-group-id="g1"]'),
    )
  })

  it('supports keyboard shortcuts and arrow navigation in the workbench', async () => {
    await mount()
    const overlay = await openWorkbench()
    const search = overlay.querySelector<HTMLInputElement>('.rl-wb-search-input')!
    const first = overlay.querySelector<HTMLElement>('.rl-wb-item[data-id="u1"] .rl-wb-item-title')!
    first.focus()
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(overlay.querySelector('.rl-wb-item[data-id="u2"] .rl-wb-item-title'))
    overlay.querySelector<HTMLElement>('.rl-wb-item[data-id="u2"] .rl-wb-item-title')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(first)

    // Ctrl/Cmd+F jumps to the search field from anywhere in the workbench.
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(search)

    // Ctrl/Cmd+Enter toggles the grouped-by-domain view, like Notes' edit/preview toggle.
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(overlay.querySelector('[data-wb-view="byDomain"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(overlay.querySelectorAll('.rl-wb-domain').length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(overlay.querySelector('[data-wb-view="byDomain"]'))

    overlay.querySelector<HTMLButtonElement>('[data-wb-view="byDomain"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }))
    expect(overlay.querySelector('[data-wb-view="default"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(overlay.querySelectorAll('.rl-wb-section')).toHaveLength(2)

    // ArrowDown in the search box moves into the list, and shortcuts keep
    // working when focus is outside the workbench body.
    search.focus()
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(overlay.querySelector('.rl-wb-item[data-id="u1"] .rl-wb-item-title'))
    ;(document.activeElement as HTMLElement | null)?.blur()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(search)
  })

  it('groups by domain, labels local files and collapses sections', async () => {
    await mount()
    const overlay = await openWorkbench()

    overlay.querySelector<HTMLButtonElement>('[data-wb-view="byDomain"]')!.click()
    expect(overlay.querySelector('[data-wb-view="byDomain"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(overlay.querySelector('[data-wb-view="default"]')?.getAttribute('aria-pressed')).toBe('false')
    expect(document.querySelector('#rlViewToggle')?.getAttribute('aria-pressed')).toBe('true')

    const sections = [...overlay.querySelectorAll<HTMLElement>('.rl-wb-domain')]
    expect(sections.map(section => section.querySelector('.rl-wb-group-name')?.textContent))
      .toEqual([t('readLaterLocalFile'), 'Example.com', 'Example.org', 'Ycombinator.com'])
    expect(sections[0].querySelectorAll('.rl-wb-item')).toHaveLength(1)
    expect(sections[0].querySelector('.rl-wb-item-title')?.textContent).toBe('Local Notes')

    sections[0].querySelector<HTMLButtonElement>('.rl-wb-group-toggle')!.click()
    const collapsed = overlay.querySelector<HTMLElement>('.rl-wb-domain')!
    expect(collapsed.querySelector('.rl-wb-group-toggle')?.getAttribute('aria-expanded')).toBe('false')
    expect(collapsed.querySelector('.rl-wb-items')?.classList.contains('is-collapsed')).toBe(true)

    overlay.querySelector<HTMLButtonElement>('[data-wb-view="default"]')!.click()
    expect(overlay.querySelectorAll('.rl-wb-domain')).toHaveLength(0)
    expect(overlay.querySelectorAll('.rl-wb-section')).toHaveLength(2)
  })

  it('elevates the group menu above the dialog and closes it before the dialog on Escape', async () => {
    await mount()
    const overlay = await openWorkbench()

    const more = overlay.querySelector<HTMLButtonElement>('.rl-wb-section [data-wb-more][data-group-id="g1"]')!
    expect(more.getAttribute('aria-expanded')).toBe('false')
    more.click()

    const menu = document.querySelector<HTMLElement>('.read-later-group-menu')!
    expect(menu.classList.contains('read-later-group-menu--modal')).toBe(true)
    expect(more.getAttribute('aria-expanded')).toBe('true')
    expect(menu.querySelectorAll('[data-action]')).toHaveLength(6)
    await sleep(0)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.read-later-group-menu')).toBeNull()
    expect(document.querySelector('.widget-focus-overlay')).not.toBeNull()
    expect(document.activeElement).toBe(more)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    await Promise.resolve()
    expect(document.activeElement).toBe(document.querySelector('#rlOpenWorkbench'))
  })

  it('opens a workbench link in a new tab and removes it with undo', async () => {
    await mount()
    const overlay = await openWorkbench()
    const toasts: UndoDetail[] = []
    const onToast = (e: Event) => { toasts.push((e as CustomEvent<UndoDetail>).detail) }
    document.addEventListener('lancer:undo-toast', onToast)

    overlay.querySelector<HTMLAnchorElement>('.rl-wb-item[data-id="u2"] .rl-wb-item-title')!.click()
    await vi.waitFor(() => expect(overlay.querySelector('.rl-wb-item[data-id="u2"]')).toBeNull())
    expect((globalThis as any).chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://docs.example.org/two' })
    expect(overlay.querySelectorAll('.rl-wb-item')).toHaveLength(3)
    expect(toasts).toHaveLength(1)
    expect(toasts[0].message).toContain('Docs Two')

    await toasts[0].undo()
    await vi.waitFor(() => expect(overlay.querySelector('.rl-wb-item[data-id="u2"]')).not.toBeNull())
    expect(overlay.querySelectorAll('.rl-wb-item')).toHaveLength(4)
    document.removeEventListener('lancer:undo-toast', onToast)
  })

  it('removes a workbench link from its row delete button', async () => {
    await mount()
    const overlay = await openWorkbench()

    overlay.querySelector<HTMLButtonElement>('.rl-wb-item[data-id="u1"] .rl-wb-item-del')!.click()
    await vi.waitFor(() => expect(overlay.querySelector('.rl-wb-item[data-id="u1"]')).toBeNull())
    expect(overlay.querySelectorAll('.rl-wb-item')).toHaveLength(3)
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('readLaterWorkbenchSummary', { links: '3', groups: '1' }))
  })
})

describe('expanded widget view styles', () => {
  it('centers a bounded dialog above the page', () => {
    expect(css).toMatch(/\.widget-focus-overlay \{[\s\S]*?position: fixed;[\s\S]*?display: flex;[\s\S]*?align-items: center;[\s\S]*?justify-content: center;/)
    expect(css).toContain('width: min(860px, calc(100vw - 32px));')
    expect(css).toContain('height: min(84vh, 700px);')
    expect(css).toContain('animation: modalPop')
  })

  it('lifts the group menu above the expanded dialog layer', () => {
    expect(css).toMatch(/\.read-later-group-menu--modal \{\s*z-index: calc\(var\(--z-modal\) \+ 5\);/)
  })

  it('keeps workbench rows from shrinking inside the scroll column', () => {
    expect(css).toMatch(/\.note-list-row \{\s*position: relative;\s*flex-shrink: 0;/)
    expect(css).toMatch(/\.note-group-label \{\s*flex-shrink: 0;/)
    expect(css).toMatch(/\.rl-wb-items > \.rl-wb-item \{\s*flex-shrink: 0;/)
    expect(css).toMatch(/\.rl-wb-section \{\s*min-width: 0;\s*flex-shrink: 0;/)
  })

  it('extends touch targets for the new compact controls', () => {
    expect(css).toMatch(/\.note-list-del::after \{\s*content: '';\s*position: absolute;\s*inset: -4px;/)
    expect(css).toMatch(/\.note-folder-add::after \{\s*content: '';\s*position: absolute;\s*inset: -6px;/)
    expect(css).toContain('.widget-focus-close::after')
    expect(css).toContain('.rl-wb-item-del::after')
  })

  it('sizes the notes workbench as a wider dialog with collapsing columns', () => {
    expect(css).toMatch(/\.widget-focus-dialog--note \{\s*width: min\(1040px, calc\(100vw - 32px\)\);/)
    expect(css).toContain('grid-template-columns: 188px 272px minmax(0, 1fr);')
    expect(css).toMatch(/@media \(max-width: 640px\) \{[\s\S]*?\.note-app\.has-selection \.note-list-col \{\s*display: none;/)
    expect(css).toMatch(/\.note-app:not\(\.has-selection\) \.note-editor-col \{\s*display: none;/)
  })

  it('anchors the workbench entry to a quiet footer button shared by both widgets', () => {
    expect(css).toMatch(/\.widget-footer-btn \{[\s\S]*?width: 100%;[\s\S]*?min-height: var\(--control-h-sm\);/)
    expect(css).toContain('.widget-footer-btn:hover')
    expect(css).toMatch(/\.widget-read-later \.widget-footer-btn \{\s*margin: 8px 0 0;/)
  })

  it('keeps folder management reachable and drop targets clear on narrow widths', () => {
    expect(css).toMatch(/\.note-folder-item\.is-drop-target,\s*\.note-folder-row\.is-drop-target \{/)
    expect(css).toMatch(/\.note-folder-mini\[hidden\] \{\s*display: none;/)
    expect(css).toMatch(/\.note-folder-narrow-edit\[hidden\] \{\s*display: none;/)
    expect(css).toMatch(/\.note-ed-status\[data-state="error"\] \{\s*color: var\(--red\);/)
    expect(css).toMatch(/\.note-md-btn \{\s*width: 34px;[\s\S]*?\.note-folder-mini \{\s*width: 32px;\s*height: 32px;/)
    expect(css).toMatch(/\.note-ed-preview-body \.md-check\[role="checkbox"\] \{\s*cursor: pointer;/)
    expect(css).toMatch(/\.note-ed-limit\[hidden\] \{\s*display: none;/)
  })
})
