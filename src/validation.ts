/**
 * Shared allowlists for persisted and imported values.
 * Keep a single source of truth so storage normalization and backup import
 * cannot drift apart.
 */

import type {
  CardSize,
  ClockFormat,
  ConfirmPolicy,
  FaviconSource,
  LanguageSetting,
  OpenLinkIn,
  RemixIconStyle,
  SidebarWidgetId,
} from './types'

export const VALID_WIDGET_IDS: SidebarWidgetId[] = [
  'clock', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater', 'worldClock', 'countdown',
]

export const VALID_SEARCH_ENGINES: string[] = [
  'https://www.google.com/search?q=',
  'https://www.bing.com/search?q=',
  'https://duckduckgo.com/?q=',
  'https://kagi.com/search?q=',
  'https://yandex.com/search/?text=',
  'https://www.baidu.com/s?wd=',
]

/** Remix icon names: lowercase letters, digits and hyphens, optional `ri-` prefix. */
export const SAFE_ICON_RE = /^(ri-)?[a-z0-9]+(-[a-z0-9]+)*$/

/** ISO calendar date `YYYY-MM-DD`. */
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const DEFAULT_QUICK_LINK_ICON = 'link-line'

/** Return the icon if it is a well-formed Remix icon name, otherwise the fallback. */
export function safeIconName(value: unknown, fallback = DEFAULT_QUICK_LINK_ICON): string {
  return typeof value === 'string' && value.length <= 100 && SAFE_ICON_RE.test(value) ? value : fallback
}

export const VALID_THEMES = ['dark', 'light', 'auto'] as const

export const VALID_CARD_SIZES: CardSize[] = ['s', 'm', 'l']

export const VALID_ICON_STYLES: RemixIconStyle[] = ['line', 'fill']

export const VALID_LANGUAGES: LanguageSetting[] = ['auto', 'zh-CN', 'zh-TW', 'en', 'ja']

export const VALID_OPEN_LINK: OpenLinkIn[] = ['newTab', 'currentTab', 'focusTab']
export const VALID_CONFIRM_POLICY: ConfirmPolicy[] = ['all', 'essential', 'none']

export const VALID_CLOCK_FORMATS: ClockFormat[] = ['auto', '12h', '24h']

export const VALID_FAVICON_SOURCES: FaviconSource[] = [
  'iconhorse', 'google_s2', 'google_www', 'favicon_is', 'favicon_im',
]
