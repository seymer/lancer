import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/popup/popup.css'), 'utf8')
const html = readFileSync(join(root, 'src/pages/popup/index.html'), 'utf8')

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start, `missing ${selector}`).toBeGreaterThanOrEqual(0)
  const end = css.indexOf('\n}', start)
  expect(end, `unterminated ${selector}`).toBeGreaterThan(start)
  return css.slice(start, end)
}

describe('popup toast layout', () => {
  it('keeps the status strip in normal flow below the views', () => {
    const body = block('body')
    expect(body).toContain('display: flex')
    expect(body).toContain('flex-direction: column')
    expect(body).toContain('border-radius: 0 0 10px 10px')
    expect(body).toContain('overflow: hidden')

    const toast = block('.popup-toast')
    expect(toast).toContain('flex: 0 0 auto')
    expect(toast).not.toContain('position: fixed')
    expect(toast).not.toContain('bottom: 0')
    expect(toast).toContain('height: 0')
    expect(toast).toContain('overflow: hidden')

    const visible = block('.popup-toast.is-visible')
    expect(visible).toContain('height: 29px')
    expect(visible).toContain('padding: 7px 14px')
    expect(visible).not.toContain('padding-bottom')
    expect(visible).toContain('border-radius: 0 0 10px 10px')
    expect(visible).toContain('box-shadow: inset 0 .5px 0 var(--border)')
    expect(block('.popup-toast')).toContain('line-height: 15px')
    expect(css).toContain('.popup-toast::before')
    expect(css).not.toContain('.popup-toast.hidden')
  })

  it('uses one body-level live region after both switchable views', () => {
    expect(html.match(/class="popup-toast"/g) ?? []).toHaveLength(1)
    expect(html).toContain('<div class="popup-toast" id="toast" role="status" aria-live="polite"></div>')
    expect(html.indexOf('id="toast"')).toBeGreaterThan(html.indexOf('id="viewSelect"'))
  })
})
