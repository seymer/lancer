import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings } from '../src/types'
import { SettingsPanel } from '../src/components/SettingsPanel'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { renderQuickLinks } from '../src/components/QuickLinks'
import { initLocale } from '../src/i18n'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const readLaterSource = readFileSync(join(root, 'src/components/ReadLaterWidget.ts'), 'utf8')
const bookmarkSource = readFileSync(join(root, 'src/components/BookmarkPickWidget.ts'), 'utf8')
const calendarSource = readFileSync(join(root, 'src/components/CalendarPopover.ts'), 'utf8')

function functionBody(source: string, pattern: RegExp): string {
  const body = source.match(pattern)?.[0]
  if (!body) throw new Error(`missing function for ${pattern}`)
  return body
}

function baseSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    searchEngine: 'https://www.google.com/search?q=',
    theme: 'dark',
    cardSize: 'm',
    iconStyle: 'line',
    language: 'en',
    openLinkIn: 'newTab',
    confirmPolicy: 'all',
    syncEnabled: false,
    notificationsEnabled: false,
    gridBg: false,
    clockVisible: true,
    clockFormat: '24h',
    sidebarOrder: [],
    sidebarHidden: [],
    worldClocks: [],
    countdowns: [],
    ...overrides,
  } as AppSettings
}

describe('keyboard-accessible audit controls', () => {
  let readLater: ReadLaterWidget | null = null

  beforeEach(async () => {
    localStorage.clear()
    document.body.innerHTML = ''
    await initLocale('en')
  })
  afterEach(() => {
    readLater?.destroy()
    readLater = null
    document.body.innerHTML = ''
  })

  it('reconciles settings controls after an external settings change', () => {
    const panel = new SettingsPanel(baseSettings(), {
      onExport: vi.fn(),
      onImport: vi.fn(),
      onSettingsChange: vi.fn(),
    })

    panel.refresh(baseSettings({ theme: 'light', cardSize: 'l', language: 'ja', syncEnabled: true }))

    expect(document.querySelector('[data-theme-option="light"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('[data-size="l"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('#syncToggle')?.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector<HTMLSelectElement>('#languageSelect')?.value).toBe('ja')
  })

  it('exposes read-later group collapse as a stateful button', async () => {
    localStorage.setItem('lancer_read_later', JSON.stringify({
      ungrouped: [],
      groups: [{ id: 'g1', name: 'Work', addedAt: 1, items: [{ id: 'i1', url: 'https://example.com', title: 'Example' }] }],
    }))
    readLater = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: async () => true })
    readLater.mount(document.body)

    await vi.waitFor(() => {
      expect(document.querySelector('.read-later-group-toggle')).not.toBeNull()
    })
    const toggle = document.querySelector<HTMLButtonElement>('.read-later-group-toggle')
    expect(toggle?.tagName).toBe('BUTTON')
    expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    expect(toggle?.getAttribute('aria-label')).toContain('Work')

    toggle?.click()
    expect(document.querySelector('.read-later-group-toggle')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('lets quick-link reorder handles move links with arrow keys', async () => {
    localStorage.setItem('lancer_quick_links', JSON.stringify([
      { id: 'a', name: 'Alpha', url: 'https://a.example', icon: 'ri-link-line', addedAt: 1 },
      { id: 'b', name: 'Beta', url: 'https://b.example', icon: 'ri-link-line', addedAt: 2 },
    ]))
    localStorage.setItem('lancer_quick_links_mode', 'more')
    localStorage.setItem('lancer_quick_links_edit', '1')
    const container = document.createElement('div')
    document.body.appendChild(container)

    await renderQuickLinks(container, { settings: baseSettings() })
    const handles = container.querySelectorAll<HTMLButtonElement>('.quick-link-drag-handle')
    expect(handles).toHaveLength(2)
    expect(handles[0].tagName).toBe('BUTTON')
    expect(handles[0].getAttribute('aria-label')).toContain('Alpha')

    handles[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await vi.waitFor(() => {
      const ids = JSON.parse(localStorage.getItem('lancer_quick_links') ?? '[]').map((l: { id: string }) => l.id)
      expect(ids).toEqual(['b', 'a'])
    })
  })
})

describe('focus and dialog semantics', () => {
  it('tracks read-later menu focus lifecycle', () => {
    const show = functionBody(readLaterSource, /private showGroupMenu\([\s\S]*?\n  \}/)
    const close = functionBody(readLaterSource, /private closeGroupMenu\(\): void \{[\s\S]*?\n  \}/)

    expect(show).toContain("role', 'menu'")
    expect(show).toContain("items[0]?.focus()")
    expect(close).toContain('anchor.focus()')
  })

  it('announces bookmark folder state and restores focus after selection', () => {
    expect(bookmarkSource).toContain('aria-expanded')
    const toggle = functionBody(bookmarkSource, /private async toggleFolderList\([\s\S]*?\n  \}/)
    expect(toggle).toContain("aria-expanded', 'false'")
    expect(toggle).toContain("aria-expanded', 'true'")
    expect(toggle).toContain('trigger.focus()')
  })

  it('exposes the calendar popover as a labeled dialog and focuses it on open', () => {
    expect(calendarSource).toContain("setAttribute('role', 'dialog')")
    expect(calendarSource).toContain("setAttribute('aria-label', t('openCalendar'))")
    const toggle = functionBody(calendarSource, /  toggle\(anchor: HTMLElement\): void \{[\s\S]*?\n  \}/)
    expect(toggle).toContain('.cal-day.cal-selected')
    expect(toggle).toContain('.focus()')
  })
})
