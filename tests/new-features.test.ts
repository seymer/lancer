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
  const overlaySrc = () => (ReadLaterWidget.prototype as any).showShareOverlay.toString()

  it('lets the user tick which links to share', () => {
    const src = overlaySrc()
    expect(src).toContain('rlShareList')
    expect(src).toContain('read-later-share-cb')
    expect(src).toContain('rlShareToggleAll')
    expect(src).toContain('readLaterShareCount')
    // Everything starts selected; the count and the select-all label follow.
    expect(src).toContain('new Set(items.map((_, i) => i))')
    expect(src).toContain('cb.checked = true')
  })

  it('copies only the selected links, in the chosen format', () => {
    const src = overlaySrc()
    expect(src).toContain('selectedItems()')
    expect(src).toContain('formatReadableShare')
    expect(src).toContain('encodeReadLaterShare')
    expect(src).toContain('picked')
    expect(src).toContain('copyBtn.disabled = picked.length === 0')
  })

  it('offers to leave local and private links out of the share', () => {
    const src = overlaySrc()
    expect(src).toContain('isLocalOrPrivateUrl')
    expect(src).toContain('rlShareFilter')
    expect(src).toContain('readLaterShareExcludeLocalShort')
    expect(src).toContain('visibleIndexes')
    // Hidden rows also leave the selection, and the count follows.
    expect(src).toContain('rowEls[i].hidden = excludeLocal')
    expect(src).toContain('excludeLocal ? items.length - localIndexes.length : items.length')
    // Unticking restores what was picked, not every local row.
    expect(src).toContain('localWasChosen')
    expect(src).toContain('localWasChosen.has(i)')
    // display:flex on the row would otherwise defeat the hidden attribute.
    expect(css).toContain('.read-later-share-item[hidden]')
  })

  it('places the exclude-local toggle in the footer as a chip', () => {
    const src = overlaySrc()
    // In the footer beside the primary action, not a full-width row of its own.
    const footer = src.slice(src.indexOf('read-later-select-footer'), src.indexOf('rlShareFilter'))
    expect(footer).toContain('read-later-select-footer')
    const bar = src.slice(src.indexOf('read-later-share-bar'), src.indexOf('read-later-share-list'))
    expect(bar).not.toContain('read-later-share-chip')
    expect(src).not.toContain('read-later-share-filter')
    // A toggle button, so the pressed state is exposed and styleable.
    expect(src).toContain('aria-pressed="false"')
    // Quotes are normalized by the transform, so match the call shape.
    expect(src).toMatch(/excludeBtn\.setAttribute\(\s*['"]aria-pressed['"]/)
    // The count moved out of the label into a badge.
    expect(src).toContain('read-later-share-chip-count')
    expect(css).toContain('.read-later-share-chip')
    expect(css).toContain('.read-later-share-chip[aria-pressed="true"]')
    // display:inline-flex on the chip would otherwise defeat hidden.
    expect(css).toContain('.read-later-share-chip[hidden]')
    // The footer keeps the primary action right-aligned now that it shares a row.
    expect(css).toMatch(/#rlShareCopy \{[^}]*margin-left: auto/)
    // A squeezed toolbar must not break chip labels across lines.
    expect(css).toMatch(/\.read-later-share-format button \{[^}]*white-space: nowrap/)
  })

  it('offers a format switch and a single primary copy action', () => {
    const src = overlaySrc()
    expect(src).toContain('data-format="list"')
    expect(src).toContain('data-format="code"')
    expect(src).toContain('aria-pressed')
    expect(src).toContain('id="rlShareCopy"')
    expect(src).toContain('btn-primary')
    // The old stacked textareas and twin secondary buttons are gone.
    expect(src).not.toContain('rlShareReadable')
    expect(src).not.toContain('rlShareCopyList')
    expect(src).not.toContain('rlShareCopyCode')
    expect(src).not.toContain('rlSharePreview')
  })

  it('does not touch the clipboard just by opening the dialog', () => {
    const shareSrc = (ReadLaterWidget.prototype as any).share.toString()
    expect(shareSrc).not.toContain('copyToClipboard')
  })

  it('confirms the copy in place as well as in the toast', () => {
    expect(overlaySrc()).toContain('readLaterShareCopiedInline')
    expect(overlaySrc()).toContain('is-copied')
    expect(overlaySrc()).toContain('1400')
  })

  it('keeps dialog-triggered toasts above the overlay', () => {
    expect(css).toContain('--z-toast: 560')
    expect(css).toContain('--z-modal: 500')
    expect(css).not.toContain('Toast must stay under modal dialogs')
  })

  it('scrolls a long list inside the dialog instead of overflowing it', () => {
    const block = css.match(/\.read-later-share-list \{[^}]*\}/)?.[0] ?? ''
    expect(block).toContain('max-height: 232px')
    expect(block).toContain('overflow-y: auto')
    expect(block).toContain('margin: 10px 16px 12px')
    // A div sizes itself to the content box, so no width:100% overflow.
    expect(block).not.toContain('width: 100%')
  })

  it('keeps the footer steady while the label swaps to the copied state', () => {
    expect(css).toContain('.read-later-share-modal #rlShareCopy {')
    expect(css).toContain('min-width: 104px')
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

  it('only shows the note counter near the shared text limit', () => {
    expect(note).toContain('const NOTE_TEXT_LIMIT = IMPORT_LIMITS.text')
    expect(note).toContain('maxlength="${NOTE_TEXT_LIMIT}"')
    expect(note).toContain('NOTE_COUNTER_GAP')
    expect(note).toContain('is-near-limit')
    expect(css).toContain('.note-counter')
    expect(css).toContain('.note-ed-body')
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

  it('keeps popup press feedback to the background plus the shared dip', () => {
    const active = popupCss.match(/\.popup-action:active \{[^}]*\}/)?.[0] ?? ''
    expect(active).toContain('background: var(--bg3)')
    expect(active).toContain('transform: scale(.97)')
    expect(active).toContain('transition-duration: 120ms')
    expect(active).toContain('transition-timing-function: var(--ease-out)')
    expect(popupCss).toContain('transform 220ms var(--ease-spring)')
  })
})

describe('press feedback', () => {
  const active = css.match(/\.topbar-btn:active:not\(:disabled\),[\s\S]*?\n\}/)?.[0] ?? ''

  it('dips to .97 in 120ms on an ease-out curve while held', () => {
    expect(active).toContain('transform: scale(.97)')
    expect(active).toContain('transition-duration: 120ms')
    expect(active).toContain('transition-timing-function: var(--ease-out)')
  })

  it('settles back on a spring curve when released', () => {
    expect(css).toContain('--ease-spring: cubic-bezier(.34, 1.4, .64, 1)')
    const base = css.match(/\.topbar-btn,\n\.quick-link,[\s\S]*?\n\}/)?.[0] ?? ''
    expect(base).toContain('transition-timing-function: ease, ease, ease, ease, ease, ease, var(--ease-spring)')
    expect(base).toContain('transform')
  })

  it('covers every compact control but leaves draggable rows alone', () => {
    for (const selector of ['.quick-link', '.widget-action', '.btn-primary', '.btn-cancel', '.note-submit']) {
      expect(active, selector).toContain(`${selector}:active`)
    }
    expect(active).toContain('.read-later-group-actions > [role="button"]:active')
    expect(active).not.toContain('.card:active')
    expect(active).not.toContain('.group-card:active')
  })

  it('drops the scale when reduced motion is requested', () => {
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{\n  \.topbar-btn:active[\s\S]*?\n\}/)?.[0] ?? ''
    expect(reduced).toContain('transform: none')
  })
})

describe('read-later group action buttons', () => {
  it('gives every span button a visible surface and a hover state', () => {
    const base = css.match(/\.read-later-group-actions > \[role="button"\],[\s\S]*?\{[^}]*\}/)?.[0] ?? ''
    expect(base).toContain('background: var(--bg3)')
    expect(base).toContain('border: 1px solid var(--border)')
    expect(base).toContain('border-radius: var(--radius-sm)')

    const hover = css.match(/\.read-later-group-actions > \[role="button"\]:hover,[\s\S]*?\{[^}]*\}/)?.[0] ?? ''
    expect(hover).toContain('background: var(--accent-hover)')
    expect(hover).toContain('border-color: var(--border-h)')

    const focus = css.match(/\.read-later-group-actions > \[role="button"\]:focus-visible,[\s\S]*?\{[^}]*\}/)?.[0] ?? ''
    expect(focus).toContain('border-color: var(--accent)')
  })

  it('stops adjacent hit areas from stealing clicks on pointer devices', () => {
    expect(css).toContain('@media (hover: hover) and (pointer: fine)')
    const fine = css.match(/@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?\n\}/)?.[0] ?? ''
    expect(fine).toContain('.read-later-group-actions > [role="button"]::after')
    expect(fine).toContain('inset: -2px')
  })
})

describe('read later import matches what sharing produces', () => {
  it('accepts both the LRL1 code and the readable list', () => {
    expect(widget).toContain('parseReadLaterShare(codeEl.value)')
    expect(widget).not.toContain('decodeReadLaterShare')
  })

  it('marks local file links and leaves them unchecked by default', () => {
    expect(widget).toContain("badge.className = 'read-later-import-local'")
    expect(widget).toContain('isFileUrl(item.url) ? -1 : i')
    expect(widget).toContain('readLaterImportLocalNote')
    expect(css).toContain('.read-later-import-local')
    expect(zhCN).toContain('本地文件')
  })

  it('tells users that either format can be received', () => {
    expect(zhCN).toContain('选择格式后复制')
    expect(zhCN).toContain('粘贴 LRL1 分享码或链接列表')
  })
})

/**
 * Body of a rule whose selector occupies exactly these lines. Matching whole
 * lines matters: a bare `.read-later-group-menu {` lookup would hit the second
 * line of the shared `.card-context-menu, .read-later-group-menu` selector.
 */
function ruleBody(source: string, selector: string): string {
  const lines = source.split('\n')
  const wanted = selector.split('\n').map(l => l.trim())
  for (let i = 0; i + wanted.length <= lines.length; i++) {
    if (!wanted.every((w, k) => lines[i + k].trim() === w)) continue
    // Skip a match that is only the tail of a comma-separated selector list.
    if (i > 0 && lines[i - 1].trim().endsWith(',')) continue
    const body: string[] = []
    for (let j = i + wanted.length; j < lines.length; j++) {
      if (lines[j].trim() === '}') return body.join('\n')
      body.push(lines[j])
    }
  }
  return ''
}

describe('one shared menu surface', () => {
  it('declares the shared layer once for both menus', () => {
    const shared = ruleBody(css, '.card-context-menu,\n.read-later-group-menu {')
    expect(shared).toContain('position: fixed')
    expect(shared).toContain('background: var(--bg2)')
    expect(shared).toContain('border-radius: 8px')
    expect(shared).toContain('box-shadow: var(--shadow-md)')
    // One border strength, not 7% for one menu and 15% for the other. It is the
    // raised-edge token, which is what every other floating layer here uses.
    expect(shared).toContain('border: 1px solid var(--border-h)')
  })

  it('leaves only width and entrance to each menu', () => {
    const card = ruleBody(css, '.card-context-menu {')
    const group = ruleBody(css, '.read-later-group-menu {')
    for (const body of [card, group]) {
      expect(body).not.toContain('background:')
      expect(body).not.toContain('border-radius:')
      expect(body).not.toContain('box-shadow:')
      expect(body).not.toContain('border:')
    }
    expect(card).toContain('min-width: 140px')
    expect(group).toContain('min-width: 170px')
  })

  it('matches the border token the other floating layers use', () => {
    const menu = ruleBody(css, '.card-context-menu,\n.read-later-group-menu {')
    for (const selector of ['.toast {', '.modal {', '.read-later-select-modal {']) {
      expect(ruleBody(css, selector)).toContain('border: 1px solid var(--border-h)')
    }
    expect(menu).toContain('border: 1px solid var(--border-h)')
  })

  it('animates the group menu in and respects reduced motion', () => {
    expect(ruleBody(css, '.read-later-group-menu {')).toContain('animation: menu-in')
    expect(css).toContain('@keyframes menu-in')
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.read-later-group-menu \{ animation: none; \}/)
    expect(reduced).not.toBeNull()
  })
})

describe('read later single-item delete', () => {
  it('routes the row delete through the undo path', () => {
    const src = (ReadLaterWidget.prototype as any).renderItem.toString()
    expect(src).toContain('deleteItemWithUndo')
    // The silent callback is gone; only the bulk restore-and-remove keeps it.
    expect(src).not.toContain('onDelete')
  })

  it('offers an undo for the open-then-consume path too', () => {
    const src = (ReadLaterWidget.prototype as any).renderItem.toString()
    expect(src).toMatch(/openUrl\(item\.url\)\.then\([\s\S]*?deleteItemWithUndo/)
  })

  it('snapshots before mutating so the undo can restore the whole tree', () => {
    const src = (ReadLaterWidget.prototype as any).deleteItemWithUndo.toString()
    expect(src).toContain('const snapshot = this.data')
    expect(src).toContain('this.data = snapshot')
    expect(src).toContain('readLaterItemRemoved')
    expect(zhCN).toContain('"readLaterItemRemoved"')
  })
})

describe('control height scale', () => {
  it('defines four steps and nothing in between', () => {
    for (const [name, value] of [
      ['--control-h-icon', '24px'],
      ['--control-h-sm', '28px'],
      ['--control-h-md', '32px'],
      ['--control-h-lg', '36px'],
    ]) {
      expect(css).toContain(`${name}: ${value};`)
    }
  })

  it('sizes controls through the tokens, not magic numbers', () => {
    const topbar = ruleBody(css, '.topbar-btn {')
    expect(topbar).toContain('width: var(--control-h-md)')
    expect(topbar).toContain('height: var(--control-h-md)')
    expect(topbar).not.toContain('32px')

    const menuBtn = ruleBody(css, '.quick-links-menu-btn {')
    expect(menuBtn).toContain('var(--control-h-sm)')
    expect(menuBtn).not.toContain('28px')

    expect(ruleBody(css, '.widget-action {')).toContain('min-height: var(--control-h-icon)')
    expect(ruleBody(css, '.note-submit {')).toContain('var(--control-h-md)')
    expect(ruleBody(css, '.note-input {')).toContain('min-height: var(--control-h-md)')
    expect(ruleBody(css, '.search-input {')).toContain('height: var(--control-h-md)')
    expect(ruleBody(css, '.card-size-btn {')).toContain('min-height: var(--control-h-sm)')
    expect(ruleBody(css, '.read-later-select-close {')).toContain('min-height: var(--control-h-sm)')
  })

  it('floors the dialog actions at the largest step', () => {
    for (const sel of ['.btn-primary {', '.btn-cancel {']) {
      expect(ruleBody(css, sel)).toContain('min-height: var(--control-h-lg)')
    }
  })

  it('never applies the floor to a bare .form-input', () => {
    // .form-input is defined twice and the later rule sits after
    // .read-later-import-code, so a bare floor silently overrides that
    // textarea's 110px min-height and collapses the import dialog.
    expect(css).not.toMatch(/^\.form-input \{[^}]*min-height/m)
    expect(css).toContain('input.form-input,\nselect.form-input {')
    expect(ruleBody(css, '.read-later-import-code {')).toContain('min-height: 110px')
  })

  it('leaves compact controls to the touch-target overlay', () => {
    // These stay visually small on purpose; ::after extends the hit area.
    expect(ruleBody(css, '.settings-close {')).not.toContain('width:')
    expect(ruleBody(css, '.settings-close {')).not.toContain('height:')
    expect(css).toContain('.settings-close::after')
  })
})

describe('note row fill', () => {
  it('gives each note a resting fill instead of blending into the card', () => {
    const item = ruleBody(css, '.note-item {')
    expect(item).toContain('background: var(--bg3)')
    expect(ruleBody(css, '.note-items {')).toContain('gap: 4px')
  })

  it('keeps hover and focus states readable on top of the fill', () => {
    const hover = ruleBody(css, '.note-item:hover {')
    expect(hover).toContain('border-color: var(--border)')
    // Hover moves the edge, not the fill, so the row does not jump.
    expect(hover).not.toContain('background:')
    expect(ruleBody(css, '.note-item:hover .note-del,\n.note-item:focus-within .note-del {')).toContain('opacity: 1')
  })
})
