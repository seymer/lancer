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
  it('keeps the compact remove badge inside the scroll container', () => {
    const wrap = ruleBody('.quick-links-wrap.quick-links-editing')
    const view = ruleBody('.quick-links-editing .quick-links-view')
    const remove = ruleBody('.quick-link-remove')

    expect(wrap).toContain('padding-top: 6px')
    expect(wrap).toContain('padding-bottom: 4px')
    expect(view).toContain('padding: 4px 96px 0 8px')
    expect(view).toContain('margin: -4px 0 0')
    expect(remove).toContain('top: -4px')
    expect(remove).toContain('right: -6px')
    expect(remove).toContain('width: 16px')
    expect(remove).toContain('height: 16px')
  })

  it('pins the add button in reserved space without covering the last badge', () => {
    const add = ruleBody('.quick-link-add')
    const actions = ruleBody('.quick-links-actions')
    const addHit = ruleBody('.quick-links-editing .quick-link-add::after')

    expect(add).toContain('position: sticky')
    expect(add).toContain('right: -92px')
    expect(add).toContain('margin-left: 20px')
    expect(add).toContain('background: var(--topbar-bg)')
    expect(addHit).toContain('left: 0')
    expect(actions).toContain('z-index: 4')
    expect(css).not.toMatch(/\.note-submit,\s*\.quick-link-add,/)
  })
})
