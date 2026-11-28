import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')
const panel = readFileSync(join(root, 'src/components/SettingsPanel.ts'), 'utf8')

describe('confirmations setting layout', () => {
  it('marks the confirmations row as a compact button group', () => {
    expect(panel).toContain('<div class="settings-row settings-row--open-link settings-row--confirm-policy">')
  })

  it('keeps the three buttons on the same line as their label', () => {
    expect(css).toContain('.settings-row--confirm-policy {')
    expect(css).toContain('gap: 4px;')

    expect(css).toContain('.settings-row--confirm-policy .card-size-opts {')
    expect(css).toContain('.settings-row--confirm-policy .card-size-btn {')
    expect(css).toContain('padding: 5px 6px;')

    // Compact visuals must not shrink the expanded hit area below ~44px.
    expect(css).toContain('.card-size-btn::after,')
    expect(css).toContain('inset: -10px;')
  })
})
