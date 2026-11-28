import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`))
  if (!match) throw new Error(`missing CSS rule: ${selector}`)
  return match[1]
}

describe('quick-links edit mode layout', () => {
  it('keeps the original remove badge position clear of the topbar', () => {
    const wrap = ruleBody('.quick-links-wrap.quick-links-editing')
    const view = ruleBody('.quick-links-editing .quick-links-view')
    const remove = ruleBody('.quick-link-remove')

    expect(wrap).toContain('padding-top: 8px')
    expect(wrap).toContain('padding-bottom: 2px')
    expect(view).toContain('padding: 0 8px')
    expect(view).not.toMatch(/\bmargin\s*:/)
    expect(remove).toContain('top: -8px')
    expect(remove).toContain('right: -8px')
  })

  it('pins the add button inside the horizontal scroller', () => {
    const add = ruleBody('.quick-link-add')
    const actions = ruleBody('.quick-links-actions')

    expect(add).toContain('position: sticky')
    expect(add).toContain('right: 0')
    expect(add).toContain('background: var(--topbar-bg)')
    expect(actions).toContain('z-index: 4')
    expect(css).not.toMatch(/\.note-submit,\s*\.quick-link-add,/)
  })
})
