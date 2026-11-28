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

describe('responsive audit fixes', () => {
  it('lets settings rows and button groups wrap inside the compact panel', () => {
    expect(ruleBody('.settings-row')).toContain('flex-wrap: wrap')
    expect(ruleBody('.settings-row-label')).toContain('min-width: 0')
    expect(ruleBody('.settings-row .card-size-opts')).toContain('flex-wrap: wrap')
    expect(ruleBody('.settings-row .card-size-opts')).not.toContain('flex-wrap: nowrap')
  })

  it('keeps adjacent calendar day hit boxes from overlapping', () => {
    expect(ruleBody('.cal-day::after')).toContain('inset: -1px')
    expect(css).not.toMatch(/\.cal-day::after,\s*\.cal-nav::after,[\s\S]*?inset: -8px;/)
  })

  it('preserves the approved quick-links edit layout tradeoff', () => {
    const view = ruleBody('.quick-links-editing .quick-links-view')
    const removeHit = ruleBody('.quick-link-remove::before')

    expect(view).toContain('padding: 6px 84px 0 8px')
    expect(view).toContain('margin: -6px 0 0')
    expect(removeHit).toContain('inset: -14px')
  })
})
