import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const html = readFileSync(join(root, 'src/pages/popup/index.html'), 'utf8')
const source = readFileSync(join(root, 'src/pages/popup/popup.ts'), 'utf8')

describe('popup keyboard shortcuts', () => {
  it('advertises single-key shortcuts on the main actions', () => {
    for (const [id, key] of [
      ['btnCurrent', 'S'],
      ['btnRestore', 'R'],
      ['btnSelect', 'T'],
      ['btnAll', 'A'],
      ['btnCloseDupes', 'D'],
    ]) {
      expect(html).toContain(`id="${id}" aria-keyshortcuts="${key}"`)
    }
    expect(html).toContain('id="btnSaveSelected" aria-keyshortcuts="Control+Enter Meta+Enter"')
    // Hints stay in tooltips instead of adding visual clutter to the popup.
    expect(source).toContain("btnCurrent.title = `${t('popupSaveCurrent')} (S)`")
    expect(source).not.toContain('popup-kbd')
  })

  it('handles plain keys without colliding with browser chords or typing', () => {
    // Plain letters only: modifier combos are ignored so Ctrl+D / Ctrl+T / Ctrl+W stay native.
    expect(source).toContain('if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return')
    expect(source).toContain('if (isTypingTarget(e.target)) return')
    expect(source).toContain("key === 's'")
    expect(source).toContain("key === 'a'")
    expect(source).toContain("key === 't'")
    expect(source).toContain("key === 'r'")
    expect(source).toContain("key === 'd'")
    // Escape leaves subviews and Ctrl/Cmd+Enter saves the selection.
    expect(source).toContain("e.key === 'Escape'")
    expect(source).toContain("e.key === 'Enter'")
    expect(source).toContain('void saveSelected()')
  })
})
