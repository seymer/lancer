import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings } from '../src/types'
import { SettingsPanel } from '../src/components/SettingsPanel'
import { initLocale } from '../src/i18n'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')
const newtabMain = readFileSync(join(root, 'src/pages/newtab/main.ts'), 'utf8')
const sidepanel = readFileSync(join(root, 'src/pages/sidepanel/sidepanel.ts'), 'utf8')

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`))
  if (!match) throw new Error(`missing CSS rule: ${selector}`)
  return match[1]
}

describe('theme option controls', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    await initLocale('en')
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('uses a dedicated attribute that does not receive global theme tokens', () => {
    const onSettingsChange = vi.fn()
    const settings = {
      searchEngine: 'https://www.google.com/search?q=',
      theme: 'dark',
      language: 'en',
      confirmPolicy: 'all',
      syncEnabled: false,
      notificationsEnabled: false,
      clockVisible: true,
      clockFormat: 'auto',
      sidebarHidden: [],
    } as AppSettings
    new SettingsPanel(settings, {
      onExport: vi.fn(),
      onImport: vi.fn(),
      onSettingsChange,
    })

    const panel = document.querySelector<HTMLElement>('#settingsPanel')!
    const buttons = panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-theme-option]')
    expect(buttons).toHaveLength(4)
    expect(panel.querySelector('[data-theme]')).toBeNull()

    panel.querySelector<HTMLButtonElement>('[data-theme-option="light"]')!.click()
    expect(onSettingsChange).toHaveBeenCalledTimes(1)
    expect(onSettingsChange.mock.calls[0][0].theme).toBe('light')
    expect(panel.querySelector('[data-theme-option="light"]')?.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('audit batch 1 CSS regressions', () => {
  it('scopes theme token blocks to the document root', () => {
    expect(css).toContain(':root[data-theme="light"]')
    expect(css).toContain(':root[data-theme="dark"]')
    expect(css).not.toMatch(/(?:^|\n)\s*\[data-theme=/)
  })

  it('keeps the off-state toggle knob visible', () => {
    expect(ruleBody('.toggle::after')).toContain('background: var(--text2)')
    expect(ruleBody('.toggle.on::after')).toContain('background: var(--text-on-accent)')
  })

  it('creates hit-area pseudo-elements for calendar note actions', () => {
    const hitRule = css.match(/\.topbar-btn::after,[\s\S]*?\.read-later-group-more::after \{[\s\S]*?\n\}/)?.[0]
    expect(hitRule).toContain(".cal-note-remind-btn::after")
    expect(hitRule).toContain(".cal-note-del::after")
    expect(hitRule).toContain("content: ''")
  })
})

describe('audit batch 1 behavior regressions', () => {
  it('updates collapse disclosure state when a group is toggled', () => {
    const toggle = newtabMain.match(/function toggleGroupCollapse[\s\S]*?\n\}/)?.[0]
    expect(toggle).toContain("setAttribute('aria-expanded', String(!g.collapsed))")
    expect(toggle).toContain("setAttribute('aria-label', collapseLabel)")
    expect(toggle).toContain('collapseButton.title = collapseLabel')
  })

  it('announces sidepanel undo toasts', () => {
    expect(sidepanel).toContain("toast.setAttribute('role', 'status')")
    expect(sidepanel).toContain("toast.setAttribute('aria-live', 'polite')")
  })
})
