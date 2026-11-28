import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0)
  const end = css.indexOf('\n}', start)
  expect(end, `unterminated ${selector}`).toBeGreaterThan(start)
  return css.slice(start, end)
}

describe('settings select layout', () => {
  it('sizes selects to their content instead of stretching them to 55%', () => {
    const select = block('.settings-row select.form-input')
    expect(select).toContain('flex: 0 1 auto')
    expect(select).toContain('width: auto')
    expect(select).toContain('max-width: 55%')
    expect(select).not.toContain('appearance: none')
  })
})
