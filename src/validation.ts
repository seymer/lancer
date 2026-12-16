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
  IconConfig,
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

const SAFE_UPLOAD_PREFIX = ['data:image/', 'blob:']
const SAFE_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/

/**
 * Normalize a nav icon before it is persisted or rendered. Uploaded icons are
 * data URLs, so cap the value here too — import sanitization alone cannot
 * protect data written directly by an older or hostile extension context.
 */
export function normalizeNavIcon(raw: unknown): IconConfig {
  const fallback: IconConfig = { type: 'remix', value: 'ri-link-line', color: '#4f9cf9' }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const obj = raw as Record<string, unknown>
  const type = obj.type
  const value = typeof obj.value === 'string' ? obj.value : ''
  const color = typeof obj.color === 'string' && SAFE_COLOR_RE.test(obj.color)
    ? obj.color : fallback.color

  if (type === 'upload') {
    if (!SAFE_UPLOAD_PREFIX.some(prefix => value.startsWith(prefix))) return fallback
    if (value.toLowerCase().includes('svg')) return fallback
    if (value.length > IMPORT_LIMITS.uploadIcon) return fallback
    return { type: 'upload', value, color }
  }
  if (type === 'remix') {
    return { type: 'remix', value: safeIconName(value, fallback.value), color }
  }
  if (type === 'auto' || type === 'text') {
    return { type, value: value.slice(0, 4), color }
  }
  return fallback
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

/** Schema version stored in app data, e.g. 1.0.0 (optionally with a suffix). */
export const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/

/** Full-backup envelope version. Only v2 backups are importable. */
export const BACKUP_VERSION_RE = /^\d+(?:\.\d+){0,2}$/

/** Bounds applied to imported/persisted collections so a backup cannot exhaust storage. */
export const IMPORT_LIMITS = {
  worldClocks: 24,
  countdowns: 100,
  notes: 2000,
  noteFolders: 100,
  /** Global Read Later item cap across ungrouped + every group, not per group. */
  readLaterItems: 800,
  readLaterGroups: 200,
  readLaterUrl: 1000,
  quickLinks: 300,
  calendarNotes: 2000,
  groups: 50,
  groupItems: 100,
  workspaces: 20,
  seenReminders: 500,
  /** Uploaded icons are stored as data URLs; cap them at 500 KB of characters. */
  uploadIcon: 500_000,
  label: 100,
  name: 200,
  title: 300,
  text: 2000,
  calendarText: 1000,
  url: 2000,
  id: 200,
  timezone: 100,
} as const

const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g

/** Strip control characters that can be used to bypass scheme checks. */
export function cleanString(value: unknown, maxLength: number = IMPORT_LIMITS.url): string | null {
  if (typeof value !== 'string') return null
  return value.replace(CONTROL_CHARS_RE, '').trim().slice(0, maxLength)
}

/** Accept only absolute http(s) URLs. Returns the cleaned URL or null. */
export function normalizeHttpUrl(value: unknown, maxLength: number = IMPORT_LIMITS.url): string | null {
  const cleaned = cleanString(value, maxLength)
  if (!cleaned || !/^https?:\/\//i.test(cleaned)) return null
  try {
    const parsed = new URL(cleaned)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) return null
    return cleaned
  } catch {
    return null
  }
}

/**
 * URL normalizer for nav items / quick links. Keeps the same-origin relative
 * paths and local files the app already supports, but rejects script/data URLs.
 */
export function normalizeNavItemUrl(value: unknown, maxLength: number = IMPORT_LIMITS.url): string {
  const http = normalizeHttpUrl(value, maxLength)
  if (http) return http
  const cleaned = cleanString(value, maxLength)
  if (!cleaned) return ''
  if ((cleaned.startsWith('/') && !cleaned.startsWith('//')) || cleaned.startsWith('#')) return cleaned
  if (/^file:\/\/\//i.test(cleaned)) return cleaned
  return ''
}

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

/**
 * Validate a favicon domain override. Accepts a bare hostname or an http(s)
 * URL and returns only the hostname — never a raw/potentially injected string.
 */
export function normalizeFaviconDomain(value: unknown): string | undefined {
  const cleaned = cleanString(value, 300)
  if (!cleaned) return undefined
  let hostname: string
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned)
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) return undefined
      // A domain override is a host, not a URL with a path/query/fragment.
      if (parsed.pathname !== '/' || parsed.search || parsed.hash) return undefined
      hostname = parsed.hostname.replace(/^\[|\]$/g, '')
    } catch {
      return undefined
    }
  } else {
    if (/[\/?#@:]/.test(cleaned)) return undefined
    hostname = cleaned
  }
  return DOMAIN_RE.test(hostname) ? hostname.toLowerCase() : undefined
}

/** Return a valid schema version or the caller's current version. */
export function normalizeVersion(value: unknown, fallback: string): string {
  return typeof value === 'string' && SEMVER_RE.test(value) ? value : fallback
}
