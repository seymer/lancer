import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')
const popupCss = readFileSync(join(root, 'src/pages/popup/popup.css'), 'utf8')
const mainSource = readFileSync(join(root, 'src/pages/newtab/main.ts'), 'utf8')
const groupBlockSource = readFileSync(join(root, 'src/components/GroupBlock.ts'), 'utf8')
const quickLinksSource = readFileSync(join(root, 'src/components/QuickLinks.ts'), 'utf8')
const workspaceSource = readFileSync(join(root, 'src/components/WorkspaceSelector.ts'), 'utf8')

function functionBody(source: string, pattern: RegExp): string {
  const body = source.match(pattern)?.[0]
  if (!body) throw new Error(`missing function for ${pattern}`)
  return body
}

describe('audit follow-up: visible focus and motion', () => {
  it('does not suppress outlines in the newtab or popup stylesheets', () => {
    expect(css).not.toMatch(/outline:\s*(none|0)\s*;/)
    expect(popupCss).not.toMatch(/outline:\s*(none|0)\s*;/)
    expect(css).toContain('.note-folder-input:focus-visible')
    expect(css).toContain('.note-ed-title:focus-visible')
    expect(css).toContain('.city-picker-search input:focus-visible')
    expect(popupCss).toContain('.popup-select-input:focus-visible')
  })

  it('applies reduced motion app-wide instead of per-component only', () => {
    const baseline = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\*,\s*\*::before,\s*\*::after \{[\s\S]*?\n  \}\s*\n\}/)?.[0] ?? ''
    expect(baseline).toContain('animation-duration: .01ms !important')
    expect(baseline).toContain('animation-iteration-count: 1 !important')
    expect(baseline).toContain('transition-duration: .01ms !important')
    expect(baseline).toContain('scroll-behavior: auto !important')
  })

  it('tokenizes the modal scrim and blur so themes can override them', () => {
    expect(css).toContain('--overlay-scrim: rgba(0, 0, 0, .6)')
    expect(css).toContain('--overlay-blur: 4px')
    expect(css).toMatch(/\.modal-overlay \{[\s\S]*?background: var\(--overlay-scrim\)/)
    expect(css).toMatch(/\.modal-overlay \{[\s\S]*?backdrop-filter: blur\(var\(--overlay-blur\)\)/)
  })
})

describe('audit follow-up: stateful menu semantics', () => {
  it('marks quick-link edit mode as a checkbox menu item', () => {
    expect(quickLinksSource).toContain('role="menuitemcheckbox" aria-checked="${editMode}"')
    const keydown = functionBody(quickLinksSource, /dropdown\?\.addEventListener\('keydown', \(e\) => \{[\s\S]*?\n    \}\)/)
    expect(keydown).toContain('[role="menuitem"], [role="menuitemcheckbox"]')
    expect(keydown).toContain("e.key === 'Home'")
    expect(keydown).toContain("e.key === 'End'")
  })

  it('marks the active workspace as a checked radio menu item', () => {
    expect(workspaceSource).toContain('role="menuitemradio" aria-checked="${isActive}"')
    const keydown = functionBody(workspaceSource, /this\.onKeyDown = \(e: KeyboardEvent\) => \{[\s\S]*?\n    \}/)
    expect(keydown).toContain('[role="menuitem"], [role="menuitemradio"]')
    expect(keydown).toContain("e.key === 'Home'")
    expect(keydown).toContain("e.key === 'End'")
  })
})

describe('audit follow-up: focus survives group rerenders', () => {
  it('captures and restores focus when rebuilding the groups area', () => {
    const capture = functionBody(mainSource, /function captureGroupsFocus\(\): GroupsFocusSnapshot \| null \{[\s\S]*?\n\}/)
    const restore = functionBody(mainSource, /function restoreGroupsFocus\(snapshot: GroupsFocusSnapshot \| null\): void \{[\s\S]*?\n\}/)
    expect(capture).toContain('area.contains(active)')
    expect(restore).toContain('target.focus()')

    const groups = functionBody(mainSource, /function renderGroups\(\): void \{[\s\S]*?\n\}/)
    expect(groups).toContain('const focusSnapshot = captureGroupsFocus()')
    expect(groups).toContain('restoreGroupsFocus(focusSnapshot)')

    const search = functionBody(mainSource, /function renderSearchResults\(q: string\): void \{[\s\S]*?\n\}/)
    expect(search).toContain('const focusSnapshot = captureGroupsFocus()')
    expect(search).toContain('restoreGroupsFocus(focusSnapshot)')

    const refresh = functionBody(groupBlockSource, /export function refreshGroupBlock\([\s\S]*?\n\}/)
    expect(refresh).toContain('const focusSnapshot = captureGridFocus(grid)')
    expect(refresh).toContain('restoreGridFocus(grid, focusSnapshot)')
  })
})
