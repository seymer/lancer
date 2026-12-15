import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

function block(selector: string, fromEnd = false): string {
  const marker = `${selector} {`
  const start = fromEnd ? css.lastIndexOf(marker) : css.indexOf(marker)
  expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0)
  const end = css.indexOf('\n}', start)
  expect(end, `unterminated ${selector}`).toBeGreaterThan(start)
  return css.slice(start, end)
}

describe('scrollbar layout', () => {
  it('keeps both scrollbar axes slim', () => {
    const globalScrollbar = block('::-webkit-scrollbar', true)
    expect(globalScrollbar).toContain('width: 4px')
    expect(globalScrollbar).toContain('height: 4px')
  })

  it('reserves space for the right-edge hit areas in the scrolling lists', () => {
    const readLater = block('.read-later-list')
    expect(readLater).toContain('overflow-y: auto')
    expect(readLater).toContain('padding-inline-end: 8px')
    expect(readLater).toContain('scrollbar-width: thin')

    const calendarNotes = block('.cal-note-list')
    expect(calendarNotes).toContain('overflow-y: auto')
    expect(calendarNotes).toContain('padding-inline-end: 8px')
    expect(calendarNotes).toContain('scrollbar-width: thin')
  })

  it('pins read later section heads while their items scroll', () => {
    const head = block('.read-later-section-head')
    expect(head).toContain('position: sticky')
    expect(head).toContain('top: 0')
    expect(head).toContain('z-index: 2')
    expect(head).toContain('background: var(--bg2)')
    // The gutter belongs to the pinned surface. As a margin it stays
    // transparent and rows stop flush against the action chips, so their
    // bottom border reads as cut off while the head is stuck.
    expect(head).toContain('padding-bottom: 6px')
    expect(head).not.toContain('margin-bottom')
    expect(block('.read-later-ungrouped-head')).not.toContain('margin-bottom')
    expect(block('.read-later-group .read-later-section-head')).not.toContain('margin-bottom')
  })

  it('keeps read later rows compact', () => {
    const deleteButton = block('.read-later-item-del')
    expect(deleteButton).toContain('width: 16px')
    expect(deleteButton).toContain('height: 16px')

    const hitArea = block('.read-later-item-del::after')
    expect(hitArea).toContain('inset: -13px -8px -13px -13px')
  })

  it('preserves the expanded hit areas that caused the overflow', () => {
    expect(css).toContain('.cal-note-remind-btn::after,')
    expect(css).toContain('.cal-note-del::after,')
    expect(css).toContain('inset: -8px')

    expect(css).toContain('.read-later-group-actions > [role="button"]::after,')
    expect(css).toContain('.read-later-item-del::after,')
    expect(css).toContain('inset: -13px')
  })
})
