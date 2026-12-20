import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings } from '../src/types'
import { SettingsPanel } from '../src/components/SettingsPanel'
import { initLocale } from '../src/i18n'
import { normalizeSettings } from '../src/store/storage'
import {
  createThemeScheduler,
  isDarkScheduled,
  msUntilNextThemeChange,
  normalizeThemeTime,
  resolveTheme,
} from '../src/utils/theme'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/pages/newtab/style.css'), 'utf8')

function at(hours: number, minutes = 0): Date {
  return new Date(2026, 11, 19, hours, minutes, 0, 0)
}

describe('scheduled theme resolution', () => {
  it('treats the default 19:00–07:00 window as an overnight dark range', () => {
    expect(isDarkScheduled(at(18, 59), '19:00', '07:00')).toBe(false)
    expect(isDarkScheduled(at(19, 0), '19:00', '07:00')).toBe(true)
    expect(isDarkScheduled(at(23, 30), '19:00', '07:00')).toBe(true)
    expect(isDarkScheduled(at(0, 0), '19:00', '07:00')).toBe(true)
    expect(isDarkScheduled(at(6, 59), '19:00', '07:00')).toBe(true)
    expect(isDarkScheduled(at(7, 0), '19:00', '07:00')).toBe(false)
  })

  it('supports same-day windows and an empty window', () => {
    expect(isDarkScheduled(at(3), '01:00', '05:00')).toBe(true)
    expect(isDarkScheduled(at(6), '01:00', '05:00')).toBe(false)
    expect(isDarkScheduled(at(12), '09:00', '09:00')).toBe(false)
  })

  it('resolves light, dark, system and scheduled settings', () => {
    expect(resolveTheme('light')).toBe('light')
    expect(resolveTheme('dark')).toBe('dark')
    expect(resolveTheme('auto', { systemDark: true })).toBe('dark')
    expect(resolveTheme('auto', { systemDark: false })).toBe('light')
    expect(resolveTheme('schedule', { now: at(22, 36), darkStart: '19:00', darkEnd: '07:00' })).toBe('dark')
    expect(resolveTheme('schedule', { now: at(10, 36), darkStart: '19:00', darkEnd: '07:00' })).toBe('light')
  })

  it('normalizes invalid times and computes the next boundary', () => {
    expect(normalizeThemeTime('21:15', '19:00')).toBe('21:15')
    expect(normalizeThemeTime('25:00', '19:00')).toBe('19:00')
    expect(normalizeThemeTime('', '07:00')).toBe('07:00')
    expect(normalizeThemeTime(undefined, '07:00')).toBe('07:00')
    // 22:00 → next boundary is 07:00 the following morning.
    expect(msUntilNextThemeChange(at(22), '19:00', '07:00')).toBe(9 * 60 * 60 * 1000)
    // 06:00 → 07:00 is one hour away.
    expect(msUntilNextThemeChange(at(6), '19:00', '07:00')).toBe(60 * 60 * 1000)
  })

  it('re-arms only for scheduled themes', () => {
    vi.useFakeTimers()
    try {
      const onBoundary = vi.fn()
      const scheduler = createThemeScheduler(onBoundary)
      scheduler.update('auto', '19:00', '07:00')
      vi.advanceTimersByTime(24 * 60 * 60 * 1000)
      expect(onBoundary).not.toHaveBeenCalled()

      scheduler.update('schedule', '19:00', '07:00')
      // Current fake time is 00:00 (epoch-based local date); advancing a full
      // day guarantees crossing both boundaries.
      vi.advanceTimersByTime(24 * 60 * 60 * 1000)
      expect(onBoundary).toHaveBeenCalled()
      scheduler.dispose()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('scheduled theme settings', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    await initLocale('en')
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function baseSettings(overrides: Partial<AppSettings> = {}): AppSettings {
    return {
      searchEngine: 'https://www.google.com/search?q=',
      theme: 'dark',
      themeDarkStart: '19:00',
      themeDarkEnd: '07:00',
      gridBg: true,
      cardSize: 's',
      iconStyle: 'line',
      language: 'en',
      openLinkIn: 'newTab',
      confirmPolicy: 'essential',
      syncEnabled: false,
      notificationsEnabled: false,
      clockVisible: true,
      clockFormat: 'auto',
      sidebarOrder: [],
      sidebarHidden: [],
      worldClocks: [],
      countdowns: [],
      ...overrides,
    } as AppSettings
  }

  it('accepts schedule and normalizes invalid dark-hour values in storage', () => {
    const normalized = normalizeSettings({
      theme: 'schedule',
      themeDarkStart: '22:30',
      themeDarkEnd: 'not-a-time',
    })
    expect(normalized.theme).toBe('schedule')
    expect(normalized.themeDarkStart).toBe('22:30')
    expect(normalized.themeDarkEnd).toBe('07:00')
  })

  it('reveals the dark-hours row only when Schedule is selected', () => {
    const onSettingsChange = vi.fn()
    new SettingsPanel(baseSettings(), {
      onExport: vi.fn(),
      onImport: vi.fn(),
      onSettingsChange,
    })

    const panel = document.querySelector<HTMLElement>('#settingsPanel')!
    const row = panel.querySelector<HTMLElement>('#themeScheduleRow')!
    expect(row.hidden).toBe(true)

    panel.querySelector<HTMLButtonElement>('[data-theme-option="schedule"]')!.click()
    expect(onSettingsChange).toHaveBeenCalledTimes(1)
    expect(onSettingsChange.mock.calls[0][0].theme).toBe('schedule')
    expect(row.hidden).toBe(false)
    expect(panel.querySelector('[data-theme-option="schedule"]')?.getAttribute('aria-pressed')).toBe('true')

    const startInput = panel.querySelector<HTMLInputElement>('#themeDarkStartInput')!
    startInput.value = '21:15'
    startInput.dispatchEvent(new Event('change'))
    expect(onSettingsChange).toHaveBeenCalledTimes(2)
    expect(onSettingsChange.mock.calls[1][0].themeDarkStart).toBe('21:15')

    const endInput = panel.querySelector<HTMLInputElement>('#themeDarkEndInput')!
    endInput.value = '06:30'
    endInput.dispatchEvent(new Event('change'))
    expect(onSettingsChange.mock.calls[2][0].themeDarkEnd).toBe('06:30')

    panel.querySelector<HTMLButtonElement>('[data-theme-option="auto"]')!.click()
    expect(row.hidden).toBe(true)
  })

  it('syncs the schedule controls when settings change elsewhere', () => {
    const panelInstance = new SettingsPanel(baseSettings(), {
      onExport: vi.fn(),
      onImport: vi.fn(),
      onSettingsChange: vi.fn(),
    })
    panelInstance.refresh(baseSettings({ theme: 'schedule', themeDarkStart: '20:00', themeDarkEnd: '06:00' }))
    const panel = document.querySelector<HTMLElement>('#settingsPanel')!
    expect(panel.querySelector<HTMLElement>('#themeScheduleRow')!.hidden).toBe(false)
    expect(panel.querySelector<HTMLInputElement>('#themeDarkStartInput')!.value).toBe('20:00')
    expect(panel.querySelector<HTMLInputElement>('#themeDarkEndInput')!.value).toBe('06:00')
  })

  it('keeps the theme row compact and hides the schedule row with [hidden]', () => {
    expect(css).toMatch(/\.settings-row\[hidden\]\s*\{\s*display:\s*none;/)
    expect(css).toMatch(/\.settings-row--theme \.card-size-btn\s*\{[^}]*padding:/)
    expect(css).toMatch(/\.theme-time-range \.theme-time-input\s*\{[^}]*width:/)
  })
})
