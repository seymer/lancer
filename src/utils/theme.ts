import type { AppSettings } from '../types'

export type ThemeSetting = AppSettings['theme']
export type ResolvedTheme = 'dark' | 'light'

export const DEFAULT_DARK_START = '19:00'
export const DEFAULT_DARK_END = '07:00'

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

/** Clamp an arbitrary value to a valid 24-hour "HH:MM" string. */
export function normalizeThemeTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && TIME_PATTERN.test(value) ? value : fallback
}

function minutesOf(time: string, fallback: string): number {
  const match = TIME_PATTERN.exec(time) ? time : fallback
  const [hours, minutes] = match.split(':').map(Number)
  return hours * 60 + minutes
}

/** True when `now` falls inside the nightly dark window [start, end). */
export function isDarkScheduled(
  now: Date,
  darkStart: string = DEFAULT_DARK_START,
  darkEnd: string = DEFAULT_DARK_END,
): boolean {
  const start = minutesOf(darkStart, DEFAULT_DARK_START)
  const end = minutesOf(darkEnd, DEFAULT_DARK_END)
  const current = now.getHours() * 60 + now.getMinutes()
  if (start === end) return false
  if (start < end) return current >= start && current < end
  // Overnight window, e.g. 19:00 → 07:00.
  return current >= start || current < end
}

export interface ResolveThemeOptions {
  systemDark?: boolean
  now?: Date
  darkStart?: string
  darkEnd?: string
}

export function resolveTheme(theme: ThemeSetting, options: ResolveThemeOptions = {}): ResolvedTheme {
  if (theme === 'auto') return options.systemDark ? 'dark' : 'light'
  if (theme === 'schedule') {
    return isDarkScheduled(options.now ?? new Date(), options.darkStart, options.darkEnd) ? 'dark' : 'light'
  }
  return theme === 'light' ? 'light' : 'dark'
}

/** Milliseconds until the next scheduled dark/light boundary. */
export function msUntilNextThemeChange(
  now: Date,
  darkStart: string = DEFAULT_DARK_START,
  darkEnd: string = DEFAULT_DARK_END,
): number {
  const boundaries = [darkStart, darkEnd].map(time => {
    const minutes = minutesOf(time, DEFAULT_DARK_START)
    const next = new Date(now)
    next.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
    if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1)
    return next.getTime() - now.getTime()
  })
  return Math.max(1000, Math.min(...boundaries))
}

export interface ThemeScheduler {
  /** Re-arm for the current theme settings; disarms for non-scheduled themes. */
  update(theme: ThemeSetting, darkStart?: string, darkEnd?: string): void
  dispose(): void
}

/**
 * Re-applies a scheduled theme when the next dark/light boundary passes.
 * Timers can be suspended while a laptop sleeps, so callers should also
 * re-apply on visibilitychange.
 */
export function createThemeScheduler(onBoundary: () => void): ThemeScheduler {
  let timer: ReturnType<typeof setTimeout> | undefined
  const dispose = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  return {
    update(theme, darkStart, darkEnd) {
      dispose()
      if (theme !== 'schedule') return
      const arm = (): void => {
        const delay = msUntilNextThemeChange(new Date(), darkStart, darkEnd)
        timer = setTimeout(() => {
          onBoundary()
          arm()
        }, delay)
      }
      arm()
    },
    dispose,
  }
}
