import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { extensionDetailsUrl } from '../src/utils/extensionHelp'
import { formatReadableShare } from '../src/utils/readLaterShare'
import { formatRelativeTime } from '../src/utils/time'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')
const popupCss = readFileSync(join(root, 'src/pages/popup/popup.css'), 'utf8')
const widget = readFileSync(join(root, 'src/components/ReadLaterWidget.ts'), 'utf8')
const note = readFileSync(join(root, 'src/components/NoteWidget.ts'), 'utf8')
const main = readFileSync(join(root, 'src/pages/newtab/main.ts'), 'utf8')
const calendar = readFileSync(join(root, 'src/components/CalendarPopover.ts'), 'utf8')
const zhCN = readFileSync(join(root, 'src/locales/zh-CN.json'), 'utf8')

describe('extension details deep link', () => {
  it('points to this extension id when available', () => {
    ;(globalThis as any).chrome = { runtime: { id: 'abcdefgh' } }
    expect(extensionDetailsUrl()).toBe('chrome://extensions/?id=abcdefgh')
    delete (globalThis as any).chrome
  })
})

describe('readable share list', () => {
  it('renders one title + URL per line for Notes', () => {
    const text = formatReadableShare([
      { title: 'Docs', url: 'https://example.com/docs' },
      { title: 'Repo', url: 'https://github.com/o/r' },
    ])
    expect(text).toBe('Docs — https://example.com/docs\nRepo — https://github.com/o/r')
  })
})

describe('relative time', () => {
  it('uses locale-aware compact labels', () => {
    const now = new Date('2026-12-14T12:00:00').getTime()
    expect(formatRelativeTime(now - 3 * 60_000, 'en', now)).toMatch(/min/)
    expect(formatRelativeTime(now - 3 * 60 * 60_000, 'zh-CN', now)).toContain('小时前')
    expect(formatRelativeTime(now + 2 * 86_400_000, 'zh-CN', now)).toContain('后天')
  })

  it('caps old labels as a short date so group names cannot clip', () => {
    const now = new Date('2026-12-14T12:00:00').getTime()
    const old = formatRelativeTime(now - 400 * 86_400_000, 'zh-CN', now)
    expect(old).not.toContain('年')
    expect(old.length).toBeLessThanOrEqual(10)
    expect(formatRelativeTime(now - 400 * 86_400_000, 'en', now)).toMatch(/^\d{1,2}\/\d{1,2}$/)
  })
})

describe('popup select view', () => {
  const html = readFileSync(join(root, 'src/pages/popup/index.html'), 'utf8')

  it('offers a dropdown of existing groups', () => {
    expect(html).toContain('<select class="popup-select-input" id="groupSelect"></select>')
  })

  it('has no confusing close-selected button', () => {
    expect(html).not.toContain('btnCloseSelected')
  })

  it('shows a preview of which duplicate tabs are kept and closed', () => {
    expect(html).toContain('id="viewDupes"')
    expect(html).toContain('id="dupesList"')
    const ts = readFileSync(join(root, 'src/pages/popup/popup.ts'), 'utf8')
    expect(ts).toContain('popupDupesKeep')
    expect(ts).toContain('popupDupesClose')
  })
})

describe('read later share dialog', () => {
  it('always exposes both the readable list and the LRL1 code with copy buttons', () => {
    const proto = (ReadLaterWidget.prototype as any).showShareOverlay
    expect(typeof proto).toBe('function')
    const src = proto.toString()
    expect(src).toContain('rlShareReadable')
    expect(src).toContain('rlShareCode')
    expect(src).toContain('rlShareCopyList')
    expect(src).toContain('rlShareCopyCode')
  })

  it('does not use middle-ellipsis on item titles', () => {
    expect(widget).not.toContain('middleEllipsis')
  })
})

describe('retained effects after review', () => {
  it('reveals header actions on hover and focus without hiding from touch', () => {
    expect(css).toContain('.sidebar-widget-wrap:hover .widget-header-actions .widget-action')
    expect(css).toContain('.sidebar-widget-wrap:focus-within .widget-header-actions .widget-action')
    expect(css).toContain('@media (hover: none)')
    expect(css).toContain('--ease-out: cubic-bezier(.32, .72, 0, 1)')
  })

  it('keeps a short note counter instead of the oversized import limit', () => {
    expect(note).toContain('const NOTE_INPUT_LIMIT = 200')
    expect(note).toContain('maxlength="${NOTE_INPUT_LIMIT}"')
    expect(note).toContain('0/${NOTE_INPUT_LIMIT}')
    expect(note).toContain('is-near-limit')
    expect(note).not.toContain('IMPORT_LIMITS.text')
    expect(css).toContain('.note-counter')
  })

  it('exposes matching actions in the ⌘K search', () => {
    expect(main).toContain('command-palette-actions')
    expect(main).toContain('actionDefs')
    expect(css).toContain('.command-palette-btn kbd')
  })

  it('flips the calendar popover near the viewport edge', () => {
    expect(calendar).toContain('Viewport flip')
    expect(calendar).toContain('rect.top - popover.height - 8')
  })

  it('uses an actionable but correct empty state', () => {
    expect(widget).toContain('read-later-empty-hint')
    expect(note).toContain('note-empty')
    expect(widget).not.toContain('rlEmptyAdd')
    expect(widget).not.toContain('read-later-empty-action')
    expect(zhCN).toContain('从浏览器工具栏的扩展图标选择标签加入。')
    expect(zhCN).not.toContain('加入当前标签')
  })
})

describe('reverted effects stay gone', () => {
  const allCss = css + '\n' + popupCss

  it('drops tabular numbers and the other invisible/noisy polish', () => {
    const removed = [
      'font-variant-numeric: tabular-nums',
      '/* Tint & shade',
      '/* Layered shadow',
      '/* Directional / origin-aware motion',
      '/* Selection toolbar',
      '/* Selection card',
      '/* Loading button',
      '@keyframes vocab-spin',
      '@keyframes popup-view-in',
      '.popup-action:disabled',
      '.popup-kbd',
      '.popup-action-danger',
      '/* Status dot',
      '/* Edge fade',
      '/* Stagger',
      '/* Exit motion',
      '@keyframes vocab-row-in',
      '@keyframes vocab-row-out',
      '/* Line clamp — long read-later titles',
      '.widget-action:active:not(:disabled)',
      '.topbar-btn:active:not(:disabled)',
    ]
    for (const token of removed) {
      expect(allCss, token).not.toContain(token)
    }
  })

  it('keeps the floating bar out of the read-later markup', () => {
    expect(widget).not.toContain('read-later-floating-bar')
    expect(widget).not.toContain('fb-share')
    expect(widget).not.toContain('fb-move')
    expect(widget).not.toContain('readLaterSelectedCount')
  })

  it('keeps popup press feedback limited to the original background change', () => {
    expect(popupCss).toContain('.popup-action:active')
    expect(popupCss).not.toContain('--ease-out')
    expect(popupCss).not.toMatch(/\.popup-action:active \{[^}]*transform/s)
  })
})

describe('read-later group action buttons', () => {
  it('gives every span button a visible surface and a hover state', () => {
    const base = css.match(/\.read-later-group-actions > \[role="button"\] \{[^}]*\}/)?.[0] ?? ''
    expect(base).toContain('background: var(--bg3)')
    expect(base).toContain('border: 1px solid var(--border)')
    expect(base).toContain('border-radius: var(--radius-sm)')

    const hover = css.match(/\.read-later-group-actions > \[role="button"\]:hover \{[^}]*\}/)?.[0] ?? ''
    expect(hover).toContain('background: var(--accent-hover)')
    expect(hover).toContain('border-color: var(--border-h)')

    const focus = css.match(/\.read-later-group-actions > \[role="button"\]:focus-visible \{[^}]*\}/)?.[0] ?? ''
    expect(focus).toContain('border-color: var(--accent)')
  })

  it('stops adjacent hit areas from stealing clicks on pointer devices', () => {
    expect(css).toContain('@media (hover: hover) and (pointer: fine)')
    const fine = css.match(/@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?\n\}/)?.[0] ?? ''
    expect(fine).toContain('.read-later-group-actions > [role="button"]::after')
    expect(fine).toContain('inset: -2px')
  })
})
