import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyGlassIntensity, GLASS_INTENSITIES } from '../src/utils/appearance'
import { createRefractionMap, GLASS_SURFACE_SELECTOR, refractionStrength } from '../src/utils/liquidGlass'
import { normalizeSettings } from '../src/store/storage'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')
const newtabCss = read('src/pages/newtab/style.css')
const popupCss = read('src/pages/popup/popup.css')
const settingsSource = read('src/components/SettingsPanel.ts')
const themeInit = read('public/theme-init.js')
const locales = ['en', 'zh-CN', 'zh-TW', 'ja'].map(code =>
  JSON.parse(read(`src/locales/${code}.json`)) as Record<string, string>,
)

describe('liquid glass appearance', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-glass')
  })

  it('offers four Appearance levels and persists the selection', () => {
    expect(GLASS_INTENSITIES).toEqual(['off', 'subtle', 'standard', 'vivid'])
    expect(settingsSource).toContain('card-size-btn[data-glass-option]')
    expect(settingsSource).toContain('this.settings.glassIntensity = btn.dataset.glassOption')
    for (const locale of locales) {
      for (const key of ['glassIntensity', 'glassOff', 'glassSubtle', 'glassStandard', 'glassVivid']) {
        expect(locale[key], `missing ${key}`).toBeTruthy()
      }
    }
  })

  it('keeps all four level buttons on one row in every locale', () => {
    expect(settingsSource).toContain('class="settings-row settings-row--glass"')
    expect(newtabCss).toMatch(/\.settings-row--glass \{[^}]*flex-direction: column/)
    expect(newtabCss).toMatch(/\.settings-row--glass \.card-size-opts \{[^}]*flex-wrap: nowrap/)
    expect(newtabCss).toMatch(/\.settings-row--glass \.card-size-opts \{[^}]*justify-content: space-between/)
  })

  it('applies the material before first paint and mirrors it onto <html>', () => {
    expect(themeInit).toContain("localStorage.getItem('lancer:glass')")
    expect(themeInit).toContain("document.documentElement.dataset.glass = glass")
    expect(themeInit.indexOf('lancer:glass')).toBeLessThan(themeInit.indexOf('dataset.glass = glass'))

    for (const level of GLASS_INTENSITIES) {
      applyGlassIntensity(level)
      expect(document.documentElement.dataset.glass).toBe(level)
      expect(localStorage.getItem('lancer:glass')).toBe(level)
    }
  })

  it('normalizes unknown stored values back to the default material', () => {
    for (const level of GLASS_INTENSITIES) {
      expect(normalizeSettings({ glassIntensity: level }).glassIntensity).toBe(level)
    }
    expect(normalizeSettings({ glassIntensity: 'glowing' }).glassIntensity).toBe('standard')
    expect(normalizeSettings({}).glassIntensity).toBe('standard')
  })

  it('keeps off completely untouched while scaling the material per level', () => {
    for (const css of [newtabCss, popupCss]) {
      expect(css).toContain(':root[data-glass="subtle"]')
      expect(css).toContain(':root[data-glass="standard"]')
      expect(css).toContain(':root[data-glass="vivid"]')
      expect(css).toContain(':root[data-glass]:not([data-glass="off"])')
      // No override may target `off` directly: it must render the original UI.
      expect(css).not.toMatch(/:root\[data-glass="off"\]\s*[{,]/)
    }
    for (const [level, blur] of [['subtle', '2px'], ['standard', '3px'], ['vivid', '5px']]) {
      const block = newtabCss.match(new RegExp(`:root\\[data-glass="${level}"\\] \\{([\\s\\S]*?)\\}`))?.[1] ?? ''
      expect(block, level).toContain(`--glass-blur: ${blur}`)
      expect(block, level).toContain('--glass-sheen:')
      expect(block, level).toContain('--glass-glow-a:')
    }
    expect(newtabCss).toMatch(/:root\[data-glass\]:not\(\[data-glass="off"\]\) :is\([\s\S]*?\) \{[\s\S]*?background-color: var\(--glass-bg\)/)
  })

  it('adds real refraction, a specular rim, cursor light and a drifting backdrop', () => {
    // Backdrop-filter must run the generated displacement map before blur/saturation.
    expect(newtabCss).toContain('backdrop-filter: var(--glass-url) blur(var(--glass-blur)) saturate(var(--glass-saturate))')
    expect(popupCss).toContain('backdrop-filter: var(--glass-url) blur(var(--glass-blur)) saturate(var(--glass-saturate))')
    for (const css of [newtabCss, popupCss]) {
      expect(css).toContain('mask-composite: exclude')
      expect(css).toContain('var(--glass-mx,')
      expect(css).toContain('@keyframes glassAmbient')
      expect(css).toContain('animation: glassAmbient')
      expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*glassAmbient|glassAmbient[\s\S]*prefers-reduced-motion: reduce/)
    }
    // The strength table drives the generated maps and grows with the level.
    expect(refractionStrength('subtle')).toBeLessThan(refractionStrength('standard'))
    expect(refractionStrength('standard')).toBeLessThan(refractionStrength('vivid'))
    // A surface without a canvas still falls back to the CSS blur look.
    expect(createRefractionMap(120, 80, 12, 0.05)).toBeNull()
    expect(GLASS_SURFACE_SELECTOR).toContain('.widget-note')
    expect(GLASS_SURFACE_SELECTOR).toContain('.popup-action')
  })

  it('applies the material to the main newtab and popup surfaces', () => {
    for (const surface of [
      '.topbar', '.widget-note', '.widget-read-later', '.widget-focus-dialog',
      '.modal-box', '.settings-panel', '.read-later-select-modal', '.toast',
      '.nav-card',
    ]) {
      expect(newtabCss, surface).toContain(surface)
      expect(GLASS_SURFACE_SELECTOR, surface).toContain(surface)
    }
    expect(newtabCss).toContain('color-mix(in srgb, var(--glass-bg) 28%, var(--bg2))')
    expect(newtabCss).toContain('background-attachment: fixed')
    for (const surface of [
      '.popup-header', '.popup-preview:not(.is-invalid)', '.popup-action',
      '.popup-select-head', '.popup-select-row', '.popup-toast.is-visible',
    ]) {
      expect(popupCss, surface).toContain(surface)
      expect(GLASS_SURFACE_SELECTOR, surface).toContain(surface)
    }
    // Action states stay explicit on top of the material.
    expect(popupCss).toContain('.popup-action:hover')
    expect(popupCss).toContain('.popup-action.primary')
    expect(popupCss).toContain('.popup-action.is-disabled')
  })

  it('generates displacement maps only for visible surfaces and clears them when off', () => {
    const source = read('src/utils/liquidGlass.ts')
    expect(source).toContain('createRefractionMap')
    expect(source).toContain('feDisplacementMap')
    expect(source).toContain('xChannelSelector')
    expect(source).toContain('offsetWidth')
    expect(source).toContain('ResizeObserver')
    expect(source).toContain('MutationObserver')
    expect(source).toContain("if (intensity === 'off')")
    expect(source).toContain("host.style.removeProperty('--glass-url')")
  })

  it('is wired into every page and the settings change path', () => {
    for (const page of [
      'src/pages/newtab/main.ts',
      'src/pages/sidepanel/sidepanel.ts',
      'src/pages/popup/popup.ts',
    ]) {
      expect(read(page), page).toContain('applyGlassIntensity(')
    }
    expect(read('src/pages/newtab/main.ts')).toContain("changed('glassIntensity')")
  })
})
