import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { initLocale, t } from '../src/i18n'
import { encodeReadLaterShare } from '../src/utils/readLaterShare'
import { saveAsBookmarkFolder } from '../src/utils/readLaterTransfer'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

function seedReadLater(items: { id: string; url: string; title: string }[]): void {
  localStorage.setItem('lancer_read_later', JSON.stringify({
    ungrouped: items.map((item, i) => ({ ...item, addedAt: 1 + i })),
    groups: [],
  }))
}

describe('2026-12-14 audit regressions: layout and hit areas', () => {
  it('scopes the desktop sidebar stack so the ≤900px grid can win', () => {
    expect(css).toContain('@media (min-width: 901px)')
    expect(css).toMatch(/@media \(min-width: 901px\) \{\s*\.sidebar \{\s*display: flex;/)

    // Any `display: flex` on .sidebar must live in the min-width query, not
    // in a later unscoped base rule that would override the mobile grid.
    for (const match of css.matchAll(/\.sidebar \{([^}]*)\}/g)) {
      if (!match[1].includes('display: flex')) continue
      const before = css.slice(0, match.index)
      expect(before.lastIndexOf('@media (min-width: 901px)'))
        .toBeGreaterThan(before.lastIndexOf('@media (max-width: 900px)'))
    }

    expect(css).toContain('.sidebar-widget-wrap {\n  cursor: grab;\n  min-width: 0;\n  max-width: 100%;')
  })

  it('keeps horizontal hit reach inside the 4px action gap', () => {
    expect(css).toMatch(/\.widget-action::after \{\s*inset: -10px -2px;/)
    expect(css).toContain('inset: -13px -2px;')
  })
})

describe('2026-12-14 audit regressions: read later interactions', () => {
  let widget: ReadLaterWidget | null = null

  beforeEach(async () => {
    localStorage.clear()
    document.body.innerHTML = ''
    await initLocale('en')
  })

  afterEach(() => {
    widget?.destroy()
    widget = null
    document.body.innerHTML = ''
    delete (globalThis as any).chrome
  })

  async function mount(confirm: () => Promise<boolean> = async () => true): Promise<ReadLaterWidget> {
    const instance = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: vi.fn(confirm) })
    instance.mount(document.body)
    widget = instance
    await vi.waitFor(() => {
      expect(document.querySelector('.read-later-item')).not.toBeNull()
    })
    return instance
  }

  it('moves focus to Cancel when entering selection mode and back to Select on exit', async () => {
    seedReadLater([{ id: 'u1', url: 'https://example.com/one', title: 'One' }])
    await mount()

    const select = document.querySelector<HTMLElement>('.read-later-group-select-btn[data-ungrouped]')!
    select.focus()
    select.click()
    expect(document.activeElement).toBe(
      document.querySelector('.read-later-group-select-cancel[data-ungrouped]'),
    )

    document.querySelector<HTMLElement>('.read-later-group-select-cancel[data-ungrouped]')!.click()
    expect(document.activeElement).toBe(
      document.querySelector('.read-later-group-select-btn[data-ungrouped]'),
    )
  })

  it('opens the import dialog without announcing a failure', async () => {
    seedReadLater([{ id: 'u1', url: 'https://example.com/one', title: 'One' }])
    await mount()

    document.querySelector<HTMLElement>('#rlImport')!.click()
    const status = document.querySelector<HTMLElement>('#rlImportStatus')!
    const code = document.querySelector<HTMLTextAreaElement>('#rlImportCode')!
    expect(status.textContent).toBe('')

    code.value = 'not a link'
    code.dispatchEvent(new Event('input', { bubbles: true }))
    expect(status.textContent).toBe(t('readLaterImportInvalid'))

    code.value = ''
    code.dispatchEvent(new Event('input', { bubbles: true }))
    expect(status.textContent).toBe('')
  })

  it('confirms a large bulk open and keeps Save selected primary', async () => {
    seedReadLater([{ id: 'u1', url: 'https://example.com/one', title: 'One' }])
    const confirm = vi.fn(async () => false)
    await mount(confirm)

    document.querySelector<HTMLElement>('#rlImport')!.click()
    const code = document.querySelector<HTMLTextAreaElement>('#rlImportCode')!
    const items = Array.from({ length: 11 }, (_, i) => ({
      url: `https://example.com/${i}`,
      title: `Link ${i}`,
    }))
    code.value = encodeReadLaterShare({ items })
    code.dispatchEvent(new Event('input', { bubbles: true }))

    const save = document.querySelector<HTMLButtonElement>('#rlImportSave')!
    const open = document.querySelector<HTMLButtonElement>('#rlImportOpen')!
    expect(save.classList.contains('btn-primary')).toBe(true)
    expect(open.classList.contains('btn-cancel')).toBe(true)

    open.click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(confirm.mock.calls[0][0].message).toBe(t('readLaterConfirmRestoreMany', { count: '11' }))
  })

  it('exposes view and menu state', async () => {
    seedReadLater([{ id: 'u1', url: 'https://example.com/one', title: 'One' }])
    await mount()

    const more = document.querySelector<HTMLElement>('.read-later-group-more[data-ungrouped]')!
    expect(more.getAttribute('aria-haspopup')).toBe('menu')
    expect(more.getAttribute('aria-expanded')).toBe('false')
    more.click()
    expect(more.getAttribute('aria-expanded')).toBe('true')

    await new Promise(resolve => setTimeout(resolve, 0))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(more.getAttribute('aria-expanded')).toBe('false')

    const view = document.querySelector<HTMLButtonElement>('#rlViewToggle')!
    expect(view.getAttribute('aria-pressed')).toBe('false')
    view.click()
    expect(view.getAttribute('aria-pressed')).toBe('true')
    expect(view.getAttribute('aria-label')).toBe(t('readLaterViewDefault'))
  })

  it('moves crowded group actions into the menu on coarse pointers', async () => {
    seedReadLater([{ id: 'u1', url: 'https://example.com/one', title: 'One' }])
    await mount()

    const coarse = css.match(/@media \(pointer: coarse\) \{[\s\S]*?\n\}/)?.[0] ?? ''
    expect(coarse).toContain('min-width: 36px')
    expect(coarse).toContain('inset: -13px -4px')
    expect(coarse).toContain('.read-later-group-restore-remove,')
    expect(coarse).toContain('.read-later-group-to-nav {')
    expect(coarse).toContain('display: none;')

    document.querySelector<HTMLElement>('.read-later-group-more[data-ungrouped]')!.click()
    const actions = [...document.querySelectorAll<HTMLElement>('.read-later-group-menu [data-action]')]
      .map(button => button.dataset.action)
    expect(actions).toEqual(expect.arrayContaining(['restore', 'restore-remove', 'to-nav']))
  })

  it('warns when a code share cannot carry every selected link', async () => {
    seedReadLater(Array.from({ length: 600 }, (_, i) => ({
      id: `u${i}`,
      url: `https://example.com/${i}`,
      title: `Link ${i}`,
    })))
    await mount()

    document.querySelector<HTMLElement>('#rlShareAll')!.click()
    const capacity = document.querySelector<HTMLElement>('#rlShareCapacity')!
    expect(capacity.hidden).toBe(true)

    document.querySelector<HTMLButtonElement>('[data-format="code"]')!.click()
    expect(capacity.hidden).toBe(false)
    expect(capacity.textContent).toContain('500')
    expect(capacity.textContent).toContain('600')
  })
})

describe('2026-12-14 audit regressions: remaining accessibility', () => {
  it('keeps the brand h1 in the accessibility tree at narrow widths', () => {
    expect(css).not.toMatch(/\.brand \{[^}]*display: none/)
    expect(css).toMatch(/\.brand \{[^}]*clip-path: inset\(50%\)/)
    expect(css).toMatch(/@container topbar \(min-width: 760px\)/)
  })

  it('gives the side panel a page heading that is hidden from first paint', () => {
    const html = readFileSync(join(root, 'src/pages/sidepanel/index.html'), 'utf8')
    const panelCss = readFileSync(join(root, 'src/pages/sidepanel/sidepanel.css'), 'utf8')
    expect(html).toMatch(/<h1 class="sr-only">/)
    expect(panelCss).toContain('clip-path: inset(50%)')
  })

  it('keeps the empty import live region rendered for its first announcement', () => {
    const empty = css.match(/\.read-later-import-status:empty \{([^}]*)\}/)?.[1] ?? ''
    expect(empty).not.toContain('display: none')
    expect(empty).toContain('padding-top: 0')
  })

  it('keeps invalid preview text and disabled reasons at full opacity', () => {
    const popup = readFileSync(join(root, 'src/pages/popup/popup.css'), 'utf8')
    const preview = popup.match(/\.popup-preview\.is-invalid \{([^}]*)\}/)?.[1] ?? ''
    expect(preview).not.toContain('opacity')
    const disabled = popup.match(/\.popup-action\.is-disabled \{([^}]*)\}/)?.[1] ?? ''
    expect(disabled).not.toContain('opacity')
    expect(disabled).toContain('background: var(--bg2)')
  })
})

describe('2026-12-14 audit regressions: bookmark export atomicity', () => {
  afterEach(() => {
    delete (globalThis as any).chrome
  })

  it('creates no folder when every link is a non-http local file', async () => {
    const create = vi.fn()
    ;(globalThis as any).chrome = {
      bookmarks: {
        getTree: vi.fn(async () => [{ id: '0', children: [{ id: '2', title: 'Other bookmarks' }] }]),
        create,
        removeTree: vi.fn(),
      },
    }

    const result = await saveAsBookmarkFolder(
      [{ url: 'file:///Users/me/notes.html', title: 'Local notes' }],
      'Lancer / Local',
    )

    expect(result).toEqual({ ok: false, count: 0 })
    expect(create).not.toHaveBeenCalled()
  })

  it('removes a partially written folder when a bookmark create fails', async () => {
    let calls = 0
    const create = vi.fn(async () => {
      calls++
      if (calls === 1) return { id: 'folder1' }
      if (calls === 2) return { id: 'bookmark1' }
      throw new Error('bookmark create failed')
    })
    const removeTree = vi.fn(async () => {})
    ;(globalThis as any).chrome = {
      bookmarks: {
        getTree: vi.fn(async () => [{ id: '0', children: [{ id: '2', title: 'Other bookmarks' }] }]),
        create,
        removeTree,
      },
    }

    const result = await saveAsBookmarkFolder(
      [
        { url: 'https://a.example.com/', title: 'A' },
        { url: 'https://b.example.com/', title: 'B' },
      ],
      'Lancer / Work',
    )

    expect(result.ok).toBe(false)
    expect(removeTree).toHaveBeenCalledWith('folder1')
  })
})
