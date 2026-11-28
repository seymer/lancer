import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import type { IconConfig } from '../src/types'
import { getBrandColorForRemixIcon, isVeryDarkBrandColor, renderIconEl } from '../src/utils/icon'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const newtabCss = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

function render(value: string, color: string, noBackground = true): HTMLElement {
  const container = document.createElement('div')
  const icon: IconConfig = { type: 'remix', value, color }
  renderIconEl(container, icon, 'favicon_im', 'https://example.com', { noBackground })
  return container
}

describe('brand icon theme contrast', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.documentElement.dataset.theme = 'dark'
  })

  it('exposes theme variants for the dark logos instead of locking in a bright inline colour', () => {
    const cases = [
      ['ri-github-line', '#181717'],
      ['ri-twitter-x-line', '#000000'],
      ['ri-markdown-line', '#000000'],
    ] as const

    for (const [value, brandColor] of cases) {
      expect(getBrandColorForRemixIcon(value)).toBe(brandColor)
      expect(isVeryDarkBrandColor(brandColor)).toBe(true)

      const el = render(value, '#7c6af7')
      expect(el.classList.contains('brand-icon')).toBe(true)
      expect(el.style.getPropertyValue('--icon-color')).toBe(brandColor)
      expect(el.style.getPropertyValue('--icon-dark-color')).toBe('#f5f5f5')
      expect(el.style.color).toBe('')
      expect(el.style.background).toBe('')
    }
  })

  it('keeps the normal inline colour for non-remix icons', () => {
    const container = document.createElement('div')
    renderIconEl(
      container,
      { type: 'text', value: 'G', color: '#123456' },
      'favicon_im',
      'https://example.com',
    )

    expect(container.classList.contains('brand-icon')).toBe(false)
    expect(container.style.color).toBe('#123456')
    expect(container.style.background).toBe('#12345622')
  })

  it('uses the CSS background class when a brand icon needs a tint', () => {
    const el = render('ri-github-line', '#7c6af7', false)
    expect(el.classList.contains('brand-icon-bg')).toBe(true)
    expect(el.style.background).toBe('')
  })

  it('resolves the dark variant through the theme selector', () => {
    expect(newtabCss).toContain('.brand-icon {')
    expect(newtabCss).toContain('color: var(--icon-color)')
    expect(newtabCss).toContain(':root[data-theme="dark"] .brand-icon')
    expect(newtabCss).toContain('color: var(--icon-dark-color, var(--icon-color))')
  })
})
