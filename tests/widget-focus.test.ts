import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoteItem, ReadLaterData } from '../src/types'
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
})

describe('notes expanded workbench', () => {
  let widget: NoteWidget | null = null

  const seed: NoteItem[] = [
    { id: 'n1', text: 'Buy milk', createdAt: Date.now() - 60_000 },
    { id: 'n2', text: 'Ship the expanded view', createdAt: Date.now() - 3_600_000 },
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
    widget = new NoteWidget(seed.map(note => ({ ...note })))
    widget.mount(document.body)
    return widget
  }

  function openWorkbench(): HTMLElement {
    const expand = document.querySelector<HTMLButtonElement>('#noteExpandBtn')!
    expand.focus()
    expand.click()
    return document.querySelector<HTMLElement>('.widget-focus-overlay')!
  }

  it('opens a centered workbench with full rows, metadata and a summary', async () => {
    mount()
    const expand = document.querySelector<HTMLButtonElement>('#noteExpandBtn')!
    expect(expand.getAttribute('aria-label')).toBe(t('widgetExpand'))
    expect(expand.getAttribute('aria-haspopup')).toBe('dialog')

    const overlay = openWorkbench()
    const dialog = overlay.querySelector<HTMLElement>('.widget-focus-dialog')!
    expect(dialog.getAttribute('role')).toBe('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(overlay.querySelector('.widget-focus-title')?.textContent).toBe(t('noteTitle'))
    const totalChars = seed.reduce((sum, note) => sum + Array.from(note.text).length, 0)
    expect(overlay.querySelector('.widget-focus-summary')?.textContent)
      .toBe(t('noteWorkbenchSummary', { count: '2', chars: String(totalChars) }))

    const rows = overlay.querySelectorAll<HTMLElement>('.note-wb-list .note-item')
    expect(rows).toHaveLength(2)
    expect(rows[0].querySelector('.note-text')?.textContent).toBe('Buy milk')
    expect(rows[0].querySelector('.note-wb-meta-dot')?.textContent)
      .toBe(t('noteChars', { count: String(Array.from('Buy milk').length) }))
    expect(rows[0].querySelector('.note-wb-time')?.textContent).toBeTruthy()
    // The sidebar keeps its compact list underneath the dialog.
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(2)

    await nextFrame()
    expect(document.activeElement).toBe(overlay.querySelector('.note-wb-compose .note-input'))
  })

  it('mirrors the draft with the sidebar composer and adds from the workbench', async () => {
    mount()
    const side = document.querySelector<HTMLTextAreaElement>('#noteInputField')!
    side.value = 'Half-written thought'
    side.dispatchEvent(new Event('input'))

    const overlay = openWorkbench()
    const wbInput = overlay.querySelector<HTMLTextAreaElement>('.note-wb-compose .note-input')!
    expect(wbInput.value).toBe('Half-written thought')

    wbInput.value = 'Draft from the workbench'
    wbInput.dispatchEvent(new Event('input'))
    expect(side.value).toBe('Draft from the workbench')

    overlay.querySelector<HTMLButtonElement>('.note-wb-add')!.click()
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(3))

    expect(store.get(NOTES_KEY)).toContain('Draft from the workbench')
    expect(overlay.querySelector('.note-wb-list .note-text')?.textContent).toBe('Draft from the workbench')
    expect(document.querySelectorAll('#noteItemsContainer .note-item')).toHaveLength(3)
    expect(wbInput.value).toBe('')
    expect(side.value).toBe('')
    expect(overlay.querySelector('.widget-focus-summary')?.textContent).toContain('3 notes')
  })

  it('filters notes from the workbench search box', () => {
    mount()
    const overlay = openWorkbench()
    const search = overlay.querySelector<HTMLInputElement>('.note-wb-search-input')!
    const count = overlay.querySelector<HTMLElement>('.note-wb-count')!

    search.value = 'milk'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(1)
    expect(overlay.querySelector('.note-wb-list .note-text')?.textContent).toBe('Buy milk')
    expect(count.hidden).toBe(false)
    expect(count.textContent).toBe('1/2')

    search.value = 'zzz'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(0)
    expect(overlay.querySelector('.note-wb-empty')?.textContent).toContain(t('noteSearchEmpty'))
    expect(count.textContent).toBe('0/2')

    search.value = ''
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(2)
    expect(count.hidden).toBe(true)
  })

  it('edits in place inside the workbench and cancels without writing', async () => {
    mount()
    const overlay = openWorkbench()

    overlay.querySelector<HTMLButtonElement>('.note-wb-list .note-item[data-id="n1"] .note-text')!.click()
    const editor = overlay.querySelector<HTMLTextAreaElement>('.note-wb-list .note-item--wb.is-editing .note-edit-input')!
    expect(editor.value).toBe('Buy milk')
    editor.value = 'Buy oat milk'
    editor.dispatchEvent(new Event('input'))
    overlay.querySelector<HTMLButtonElement>('.note-wb-list .note-edit-save')!.click()

    await vi.waitFor(() => expect(JSON.parse(store.get(NOTES_KEY)!)[0].text).toBe('Buy oat milk'))
    expect(overlay.querySelector('.note-wb-list .note-item[data-id="n1"] .note-text')?.textContent).toBe('Buy oat milk')
    expect(document.querySelector('#noteItemsContainer .note-item[data-id="n1"] .note-text')?.textContent).toBe('Buy oat milk')

    overlay.querySelector<HTMLButtonElement>('.note-wb-list .note-item[data-id="n2"] .note-text')!.click()
    const second = overlay.querySelector<HTMLTextAreaElement>('.note-wb-list .note-edit-input')!
    second.value = 'Do not save this'
    second.dispatchEvent(new Event('input'))
    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(overlay.querySelector('.note-wb-list .note-item[data-id="n2"] .note-text')?.textContent)
      .toBe('Ship the expanded view')
    // Cancelling the editor keeps the workbench open.
    expect(document.querySelector('.widget-focus-overlay')).toBe(overlay)
  })

  it('deletes from the workbench with an undo that restores both lists', async () => {
    mount()
    const overlay = openWorkbench()
    const toasts: UndoDetail[] = []
    const onToast = (e: Event) => { toasts.push((e as CustomEvent<UndoDetail>).detail) }
    document.addEventListener('lancer:undo-toast', onToast)

    overlay.querySelector<HTMLButtonElement>('.note-wb-list .note-item[data-id="n1"] .note-del')!.click()
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(1))
    expect(overlay.querySelector('.note-wb-list .note-item[data-id="n1"]')).toBeNull()
    expect(document.querySelector('#noteItemsContainer .note-item[data-id="n1"]')).toBeNull()
    // The toast is raised after the delete finishes persisting.
    await vi.waitFor(() => expect(toasts).toHaveLength(1))

    await vi.waitFor(() => expect(JSON.parse(store.get(NOTES_KEY)!)).toHaveLength(1))
    await toasts[0].undo()
    await vi.waitFor(() => expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(2))
    expect(overlay.querySelector('.note-wb-list .note-item[data-id="n1"] .note-text')?.textContent).toBe('Buy milk')
    document.removeEventListener('lancer:undo-toast', onToast)
  })

  it('closes with Escape, resets the search and returns focus to the expand button', async () => {
    mount()
    const overlay = openWorkbench()
    const search = overlay.querySelector<HTMLInputElement>('.note-wb-search-input')!
    search.value = 'milk'
    search.dispatchEvent(new Event('input'))
    expect(overlay.querySelectorAll('.note-wb-list .note-item')).toHaveLength(1)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.widget-focus-overlay')).toBeNull()
    await Promise.resolve()
    expect(document.activeElement).toBe(document.querySelector('#noteExpandBtn'))

    const reopened = openWorkbench()
    expect(reopened.querySelectorAll('.note-wb-list .note-item')).toHaveLength(2)
    expect(reopened.querySelector<HTMLInputElement>('.note-wb-search-input')!.value).toBe('')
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
    const expand = document.querySelector<HTMLButtonElement>('#rlExpandBtn')!
    expand.focus()
    expand.click()
    const overlay = document.querySelector<HTMLElement>('.widget-focus-overlay')!
    await nextFrame()
    return overlay
  }

  it('opens the workbench with a summary, roomy sections and host labels', async () => {
    await mount()
    const expand = document.querySelector<HTMLButtonElement>('#rlExpandBtn')!
    expect(expand.getAttribute('aria-label')).toBe(t('widgetExpand'))
    expect(expand.getAttribute('aria-haspopup')).toBe('dialog')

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
    expect(document.activeElement).toBe(document.querySelector('#rlExpandBtn'))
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
    expect(css).toMatch(/\.note-wb-list > \.note-item \{\s*flex-shrink: 0;/)
    expect(css).toMatch(/\.rl-wb-items > \.rl-wb-item \{\s*flex-shrink: 0;/)
    expect(css).toMatch(/\.rl-wb-section \{\s*min-width: 0;\s*flex-shrink: 0;/)
  })

  it('extends touch targets for the new compact controls', () => {
    expect(css).toMatch(/\.widget-expand-btn::after,/)
    expect(css).toContain('.widget-focus-close::after')
    expect(css).toContain('.rl-wb-item-del::after')
    expect(css).toMatch(/\.note-item--wb \.note-del::after \{\s*inset: -8px;/)
  })
})
