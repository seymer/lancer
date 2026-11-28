import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')
const main = readFileSync(join(root, 'src/pages/newtab/main.ts'), 'utf8')

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`))
  if (!match) throw new Error(`missing CSS rule: ${selector}`)
  return match[1]
}

describe('workspace indicator visibility', () => {
  it('hides the indicator when there is only one workspace', () => {
    expect(main).toMatch(/if \(workspaces\.length <= 1\) \{[\s\S]*?indicator\.hidden = true[\s\S]*?indicator\.innerHTML = ''[\s\S]*?return/)
    expect(main).toMatch(/indicator\.hidden = false/)
  })

  it('keeps a hidden indicator out of layout', () => {
    expect(ruleBody('.workspace-indicator[hidden]')).toContain('display: none')
  })

  it('does not leave the discarded breathing animation behind', () => {
    expect(ruleBody('.ws-dot.active')).not.toContain('animation:')
    expect(css).not.toMatch(/@keyframes ws-breathe/)
  })
})
