import type { AppData, AppSettings, CalendarNote, ConfirmPolicy, CountdownItem, NavGroup, NavItem, NoteFolder, NoteItem, OpenLinkIn, QuickLink, QuickLinksMode, ReadLaterGroup, ReadLaterItem, ReadLaterData, SidebarWidgetId, TimezoneConfig, Workspace, WorkspaceData } from '../types'
import type { LocaleCode } from '../i18n'
import { detectBrowserLocale } from '../i18n'
import { ISO_DATE_RE, IMPORT_LIMITS, VALID_CONFIRM_POLICY, VALID_OPEN_LINK, VALID_SEARCH_ENGINES, VALID_WIDGET_IDS, cleanString, normalizeFaviconDomain, normalizeNavIcon, normalizeNavItemUrl, safeIconName } from '../validation'
import { assertStorageBudget } from '../utils/storageBudget'
import { pruneExpiredTrash } from '../utils/notes'
import { normalizeThemeTime } from '../utils/theme'

const DATA_KEY = 'lancer_data'
const NOTES_KEY = 'lancer_notes'
const NOTE_FOLDERS_KEY = 'lancer_note_folders'
const QUICK_LINKS_KEY = 'lancer_quick_links'
const READ_LATER_KEY = 'lancer_read_later'
const CALENDAR_NOTES_KEY = 'lancer_calendar_notes'
const CAL_BADGE_SEEN_KEY = 'lancer_cal_badge_seen'
const WORKSPACES_KEY = 'lancer_workspaces'
const CURRENT_WORKSPACE_KEY = 'lancer_current_workspace'
const WORKSPACE_DATA_PREFIX = 'lancer_workspace_'

const DEFAULT_SETTINGS = {
  searchEngine: 'https://www.google.com/search?q=',
  theme: 'dark' as const,
  themeDarkStart: '19:00',
  themeDarkEnd: '07:00',
  gridBg: true,
  cardSize: 's' as const,
  iconStyle: 'line' as const,
  language: 'auto' as const,
  openLinkIn: 'newTab' as const,
  confirmPolicy: 'essential' as const,
  syncEnabled: false as const,
  notificationsEnabled: false as const,
  clockVisible: true,
  clockFormat: 'auto' as const,
  // Simplified default: only clock and notes visible
  sidebarOrder: ['clock', 'note', 'readLater', 'worldClock', 'bookmarkPick', 'countdown', 'dailyWisdom'] as SidebarWidgetId[],
  sidebarHidden: ['worldClock', 'bookmarkPick', 'countdown', 'dailyWisdom'] as SidebarWidgetId[],
  worldClocks: [
    { id: 'new_york', label: 'New York', timezone: 'America/New_York' },
    { id: 'london', label: 'London', timezone: 'Europe/London' },
    { id: 'paris', label: 'Paris', timezone: 'Europe/Paris' },
    { id: 'beijing', label: 'Beijing', timezone: 'Asia/Shanghai' },
    { id: 'tokyo', label: 'Tokyo', timezone: 'Asia/Tokyo' },
  ],
  worldClockViewMode: 'grid' as const,
  countdowns: [],
  countdownViewMode: 'grid' as const,
  countdownSortMode: 'date' as const,
}

export function genId(prefix = 'i'): string {
  const arr = new Uint8Array(8)
  crypto.getRandomValues(arr)
  return prefix + '_' + Array.from(arr, b => b.toString(36).padStart(2, '0')).join('').slice(0, 10)
}

type ItemTemplate = { name: string; url: string; desc: string; icon: string; color: string }
type GroupTemplate = { name: string; items: ItemTemplate[] }

const ts = () => Date.now()

function buildGroup(id: string, order: number, t: GroupTemplate): NavGroup {
  return {
    id,
    name: t.name,
    collapsed: false,
    order,
    items: t.items.map((it, i) => ({
      id: genId(),
      name: it.name,
      url: it.url,
      desc: it.desc,
      icon: { type: 'remix' as const, value: it.icon, color: it.color },
      createdAt: ts() + i,
    })),
  }
}

const DEFAULT_GROUPS_BY_LOCALE: Record<LocaleCode, GroupTemplate[]> = {
  'zh-CN': [
    {
      name: 'AI 对话',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI 对话', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic 对话', icon: 'ri-claude-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-gemini-line', color: '#4285f4' },
      ],
    },
    {
      name: '开发工具',
      items: [
        { name: 'GitHub', url: 'https://github.com', desc: '代码仓库', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'GitLab', url: 'https://gitlab.com', desc: '私有仓库', icon: 'ri-gitlab-line', color: '#f56565' },
        { name: 'Notion', url: 'https://notion.so', desc: '团队文档', icon: 'ri-notion-line', color: '#0052cc' },
        { name: 'Node.js', url: 'https://nodejs.org', desc: '运行时', icon: 'ri-nodejs-line', color: '#339933' },
        { name: 'Vue', url: 'https://vuejs.org', desc: '前端框架', icon: 'ri-html5-line', color: '#42b883' },
      ],
    },
    {
      name: '社交 / 娱乐',
      items: [
        { name: '哔哩哔哩', url: 'https://www.bilibili.com', desc: '视频', icon: 'ri-bilibili-line', color: '#00a1d6' },
        { name: '微博', url: 'https://weibo.com', desc: '社交', icon: 'ri-weibo-line', color: '#e6162d' },
        { name: 'Twitter', url: 'https://twitter.com', desc: '社交', icon: 'ri-twitter-x-line', color: '#0f1419' },
        { name: 'Telegram', url: 'https://t.me', desc: '即时通讯', icon: 'ri-telegram-line', color: '#0088cc' },
        { name: 'Spotify', url: 'https://open.spotify.com', desc: '音乐', icon: 'ri-spotify-line', color: '#1db954' },
      ],
    },
  ],
  'zh-TW': [
    {
      name: 'AI 對話',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI 對話', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic 對話', icon: 'ri-claude-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-gemini-line', color: '#4285f4' },
      ],
    },
    {
      name: '開發工具',
      items: [
        { name: 'GitHub', url: 'https://github.com', desc: '程式碼庫', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'GitLab', url: 'https://gitlab.com', desc: '私有倉庫', icon: 'ri-gitlab-line', color: '#f56565' },
        { name: 'Notion', url: 'https://notion.so', desc: '團隊文件', icon: 'ri-notion-line', color: '#0052cc' },
        { name: 'Node.js', url: 'https://nodejs.org', desc: '執行環境', icon: 'ri-nodejs-line', color: '#339933' },
        { name: 'Vue', url: 'https://vuejs.org', desc: '前端框架', icon: 'ri-html5-line', color: '#42b883' },
      ],
    },
    {
      name: '社交 / 娛樂',
      items: [
        { name: 'Twitter', url: 'https://twitter.com', desc: '社群', icon: 'ri-twitter-x-line', color: '#0f1419' },
        { name: 'Telegram', url: 'https://t.me', desc: '即時通訊', icon: 'ri-telegram-line', color: '#0088cc' },
        { name: 'Spotify', url: 'https://open.spotify.com', desc: '音樂', icon: 'ri-spotify-line', color: '#1db954' },
      ],
    },
  ],
  'en': [
    {
      name: 'AI Chat',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI chat', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic chat', icon: 'ri-claude-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-gemini-line', color: '#4285f4' },
      ],
    },
    {
      name: 'Development',
      items: [
        { name: 'GitHub', url: 'https://github.com', desc: 'Repositories', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'GitLab', url: 'https://gitlab.com', desc: 'CI / repos', icon: 'ri-gitlab-line', color: '#f56565' },
        { name: 'MDN', url: 'https://developer.mozilla.org', desc: 'Web docs', icon: 'ri-markdown-line', color: '#3ecf8e' },
        { name: 'Node.js', url: 'https://nodejs.org', desc: 'Runtime', icon: 'ri-nodejs-line', color: '#339933' },
        { name: 'npm', url: 'https://www.npmjs.com', desc: 'Packages', icon: 'ri-npmjs-line', color: '#cb3837' },
      ],
    },
    {
      name: 'Social & Media',
      items: [
        { name: 'Reddit', url: 'https://www.reddit.com', desc: 'Community', icon: 'ri-reddit-line', color: '#ff4500' },
        { name: 'Twitter', url: 'https://twitter.com', desc: 'Social', icon: 'ri-twitter-x-line', color: '#0f1419' },
        { name: 'YouTube', url: 'https://www.youtube.com', desc: 'Video', icon: 'ri-youtube-line', color: '#f56565' },
        { name: 'Spotify', url: 'https://open.spotify.com', desc: 'Music', icon: 'ri-spotify-line', color: '#1db954' },
      ],
    },
  ],
  'ja': [
    {
      name: 'AI チャット',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI チャット', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic チャット', icon: 'ri-claude-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-gemini-line', color: '#4285f4' },
      ],
    },
    {
      name: '開発',
      items: [
        { name: 'GitHub', url: 'https://github.com', desc: 'リポジトリ', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'GitLab', url: 'https://gitlab.com', desc: 'CI / リポジトリ', icon: 'ri-gitlab-line', color: '#f56565' },
        { name: 'Node.js', url: 'https://nodejs.org', desc: 'ランタイム', icon: 'ri-nodejs-line', color: '#339933' },
        { name: 'Vue', url: 'https://vuejs.org', desc: 'フロントエンド', icon: 'ri-html5-line', color: '#42b883' },
      ],
    },
    {
      name: 'SNS・メディア',
      items: [
        { name: 'Twitter', url: 'https://twitter.com', desc: 'SNS', icon: 'ri-twitter-x-line', color: '#0f1419' },
        { name: 'YouTube', url: 'https://www.youtube.com', desc: '動画', icon: 'ri-youtube-line', color: '#f56565' },
        { name: 'Spotify', url: 'https://open.spotify.com', desc: '音楽', icon: 'ri-spotify-line', color: '#1db954' },
      ],
    },
  ],
}

/** Schema version of persisted app data, independent of the extension release version. */
const DATA_SCHEMA_VERSION = '1.0.0'

function getDefaultData(locale: LocaleCode): AppData {
  const templates = DEFAULT_GROUPS_BY_LOCALE[locale] ?? DEFAULT_GROUPS_BY_LOCALE['en']
  const groups: NavGroup[] = templates.map((t, i) => buildGroup('g_' + i, i, t))
  return {
    version: DATA_SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    groups,
  }
}

/** Preset (read-only): default nav groups for a locale. Used for first-load and "restore from preset". */
export function getPresetGroups(locale: LocaleCode): NavGroup[] {
  return getDefaultData(locale).groups
}

// Chrome storage wrapper. App data stays local; Read Later is mirrored to
// storage.sync one record per key to stay under the 8KB-per-item sync limit.
const FIRST_RUN_KEY = 'lancer_first_run'

function chromeGet(key: string): Promise<string | null> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise(resolve => {
      chrome.storage.local.get(key, result => {
        const val = result[key]
        resolve(typeof val === 'string' ? val : null)
      })
    })
  }
  return Promise.resolve(localStorage.getItem(key))
}

function chromeSet(key: string, value: string): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise(resolve => {
      chrome.storage.local.set({ [key]: value }, resolve)
    })
  }
  localStorage.setItem(key, value)
  return Promise.resolve()
}

/**
 * Like chromeSet, but rejects when the write did not land (quota exceeded,
 * invalidated extension context). chrome.storage reports callback failures
 * through runtime.lastError instead of throwing, so read it inside the
 * callback to surface a real error to callers that can retry or notify.
 */
function chromeSetChecked(key: string, value: string): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.set({ [key]: value }, () => {
          const err = chrome.runtime?.lastError
          if (err) reject(new Error(err.message || 'storage write failed'))
          else resolve()
        })
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }
  try {
    localStorage.setItem(key, value)
    return Promise.resolve()
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)))
  }
}

// ── Serialized whole-object writes ─────────────────────────────────
// A load -> modify -> save cycle can span extension contexts (new tab, side
// panel, popup). Writes for one key are serialized inside this context, and
// save functions carry the exact raw value their data came from. If another
// context changed the stored value meanwhile, the two changes are merged
// before writing instead of the later save blindly replacing the earlier one.

const STORAGE_ORIGIN = Symbol('lancer.storage.origin')
interface StorageOrigin { key: string; raw: string | null }

function attachOrigin<T extends object>(value: T, key: string, raw: string): T {
  Object.defineProperty(value, STORAGE_ORIGIN, {
    value: { key, raw }, enumerable: false, configurable: true, writable: true,
  })
  return value
}

function readOrigin(value: unknown): StorageOrigin | undefined {
  if (!value || typeof value !== 'object') return undefined
  const candidate = (value as Record<PropertyKey, unknown>)[STORAGE_ORIGIN]
  if (!candidate || typeof candidate !== 'object') return undefined
  const origin = candidate as Partial<StorageOrigin>
  return typeof origin.key === 'string' && typeof origin.raw === 'string' ? origin as StorageOrigin : undefined
}

function tryParse(raw: string | null): unknown {
  if (raw === null) return undefined
  try { return JSON.parse(raw) as unknown } catch { return undefined }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== typeof b || typeof a !== 'object') return false
  const aArray = Array.isArray(a)
  if (aArray !== Array.isArray(b)) return false
  if (aArray && Array.isArray(b)) {
    if (a.length !== b.length) return false
    return a.every((item, i) => deepEqual(item, b[i]))
  }
  const aKeys = Object.keys(a as object)
  const bKeys = Object.keys(b as object)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(key => Object.prototype.hasOwnProperty.call(b, key)
    && deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}

function recordKey(value: unknown): string | null {
  return isRecord(value) && typeof value.id === 'string' ? value.id : null
}

/** Three-way merge. Conflicting non-record values prefer the local (ours) change. */
function mergeValues(base: unknown, ours: unknown, theirs: unknown): unknown {
  if (deepEqual(ours, base)) return theirs
  if (deepEqual(theirs, base)) return ours
  if (Array.isArray(base) && Array.isArray(ours) && Array.isArray(theirs)) {
    const baseById = new Map<string, unknown>()
    const oursById = new Map<string, unknown>()
    const theirsById = new Map<string, unknown>()
    for (const item of base) { const id = recordKey(item); if (id) baseById.set(id, item) }
    for (const item of ours) { const id = recordKey(item); if (id) oursById.set(id, item) }
    for (const item of theirs) { const id = recordKey(item); if (id) theirsById.set(id, item) }
    if (!baseById.size && !oursById.size && !theirsById.size) return ours
    const result: unknown[] = []
    for (const item of ours) {
      const id = recordKey(item)
      if (!id) { result.push(item); continue }
      const remote = theirsById.get(id)
      if (!remote) {
        // Added locally, or deleted remotely.
        if (!baseById.has(id)) result.push(item)
        continue
      }
      result.push(mergeValues(baseById.get(id), item, remote))
    }
    for (const item of theirs) {
      const id = recordKey(item)
      if (id && !baseById.has(id) && !oursById.has(id)) result.push(item)
    }
    return result
  }
  if (isRecord(base) && isRecord(ours) && isRecord(theirs)) {
    const result: Record<string, unknown> = { ...theirs }
    for (const key of Object.keys(ours)) {
      result[key] = Object.prototype.hasOwnProperty.call(theirs, key)
        ? mergeValues(base[key], ours[key], theirs[key])
        : ours[key]
    }
    return result
  }
  return ours
}

/** Keep the caller's object in sync with what was finally persisted. */
function applyMerged(target: object, merged: unknown): void {
  if (!merged || typeof merged !== 'object') return
  if (Array.isArray(target) && Array.isArray(merged)) {
    target.length = 0
    target.push(...merged)
    return
  }
  if (Array.isArray(target) || Array.isArray(merged)) return
  for (const [key, value] of Object.entries(merged as Record<string, unknown>)) {
    const current = (target as Record<string, unknown>)[key]
    if (current && merged && typeof current === 'object' && typeof value === 'object'
      && !Array.isArray(current) && !Array.isArray(value)) {
      applyMerged(current, value)
    } else {
      (target as Record<string, unknown>)[key] = value
    }
  }
}

const writeQueues = new Map<string, Promise<void>>()

/** Serialize async work per storage key inside this module instance. */
function withStorageWrite<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(key) ?? Promise.resolve()
  const next = previous.then(task, task)
  const settled = next.then(() => undefined, () => undefined)
  writeQueues.set(key, settled)
  void settled.then(() => { if (writeQueues.get(key) === settled) writeQueues.delete(key) })
  return next
}

/** Recent values written by this module, used to recognize local onChanged events. */
const selfWrites = new Map<string, string[]>()
function recordSelfWrite(key: string, value: string): void {
  const values = selfWrites.get(key) ?? []
  values.push(value)
  if (values.length > 12) values.shift()
  selfWrites.set(key, values)
}
function isSelfWrite(key: string, value: string | null): boolean {
  if (value === null) return false
  const values = selfWrites.get(key)
  if (!values) return false
  const index = values.indexOf(value)
  if (index === -1) return false
  values.splice(index, 1)
  return true
}

/** Write a JSON value while guarding against lost updates from other contexts. */
function writeJson(key: string, value: object): Promise<void> {
  return withStorageWrite(key, async () => {
    const origin = readOrigin(value)
    let payload = JSON.stringify(value)
    const before = await chromeGet(key)
    if (origin && origin.key === key && before && before !== origin.raw) {
      const base = tryParse(origin.raw)
      const remote = tryParse(before)
      if (base !== undefined && remote !== undefined) {
        payload = JSON.stringify(mergeValues(base, value, remote))
      }
    }
    assertStorageBudget(key, payload)
    recordSelfWrite(key, payload)
    await chromeSetChecked(key, payload)

    // Another context may have written between our read and our set. Re-merge
    // with what is actually stored so neither side's update is discarded.
    const after = await chromeGet(key)
    if (after && after !== payload) {
      const remote = tryParse(after)
      const mine = tryParse(payload)
      const base = origin && origin.key === key ? tryParse(origin.raw) : mine
      if (remote !== undefined && mine !== undefined && base !== undefined) {
        payload = JSON.stringify(mergeValues(base, mine, remote))
        assertStorageBudget(key, payload)
        recordSelfWrite(key, payload)
        await chromeSetChecked(key, payload)
      }
    }
    const persisted = tryParse(payload)
    applyMerged(value, persisted)
    attachOrigin(value, key, payload)
  })
}

// ── Cross-context change subscription ──────────────────────────────

type StorageListener = (key: string, self: boolean) => void
const storageListeners = new Set<StorageListener>()
let listenerChrome: unknown = null

/** One shared onChanged listener per chrome object; re-registers after reloads. */
function ensureStorageListener(): void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged || listenerChrome === chrome) return
  listenerChrome = chrome
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return
    for (const [key, change] of Object.entries(changes)) {
      const raw = typeof (change as { newValue?: unknown })?.newValue === 'string'
        ? (change as { newValue: string }).newValue
        : null
      const self = isSelfWrite(key, raw)
      if (key === DATA_KEY && !self) {
        // Settings (including sync opt-in) changed elsewhere: drop cloud caches
        // immediately instead of waiting for the next async read.
        rlSyncCache = null
        calSyncCache = null
      }
      for (const listener of storageListeners) listener(key, self)
    }
  })
}

/**
 * Subscribe to `lancer_data` changes made in other extension contexts.
 * Writes made through this module are not reported, avoiding feedback loops.
 */
export function subscribeDataStorage(callback: () => void): () => void {
  ensureStorageListener()
  const listener: StorageListener = (key, self) => {
    if (key === DATA_KEY && !self) callback()
  }
  storageListeners.add(listener)
  return () => { storageListeners.delete(listener) }
}

/** Subscribe to quick-link data/mode changes from other contexts. */
export function subscribeQuickLinksStorage(callback: () => void): () => void {
  ensureStorageListener()
  const listener: StorageListener = (key, self) => {
    if (!self && (key === QUICK_LINKS_KEY || key === QUICK_LINKS_MODE_KEY || key === QUICK_LINKS_EDIT_KEY)) callback()
  }
  storageListeners.add(listener)
  return () => { storageListeners.delete(listener) }
}

function readSyncEnabled(raw: string | null): boolean {
  if (!raw) return false
  try {
    return (JSON.parse(raw) as Partial<AppData>).settings?.syncEnabled === true
  } catch {
    return false
  }
}

/**
 * Sync is opt-in and stored in local app settings (not synced itself).
 * Turning it off keeps any cloud copy intact; turning it on re-merges it.
 */
export async function getSyncEnabled(): Promise<boolean> {
  ensureStorageListener()
  return readSyncEnabled(await chromeGet(DATA_KEY))
}

async function hasSync(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.storage?.sync) return false
  return getSyncEnabled()
}

export async function isFirstRun(): Promise<boolean> {
  const raw = await chromeGet(FIRST_RUN_KEY)
  return raw !== 'done'
}

export async function markFirstRunComplete(): Promise<void> {
  await chromeSet(FIRST_RUN_KEY, 'done')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isNavItem(value: unknown): value is NavItem {
  if (!isRecord(value) || !isRecord(value.icon)) return false
  const icon = value.icon
  return typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.url === 'string'
    && typeof value.desc === 'string'
    && typeof value.createdAt === 'number' && Number.isFinite(value.createdAt)
    && ['remix', 'auto', 'upload', 'text'].includes(String(icon.type))
    && typeof icon.value === 'string'
    && typeof icon.color === 'string'
}

export function normalizeNavItems(value: unknown): NavItem[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, IMPORT_LIMITS.groupItems).filter(isNavItem).map(item => ({
    ...item,
    id: item.id.slice(0, IMPORT_LIMITS.id),
    name: item.name.slice(0, IMPORT_LIMITS.name),
    url: normalizeNavItemUrl(item.url),
    desc: item.desc.slice(0, IMPORT_LIMITS.text),
    icon: normalizeNavIcon(item.icon),
    faviconSource: item.faviconSource,
    faviconDomain: normalizeFaviconDomain(item.faviconDomain),
  }))
}

function normalizeGroups(value: unknown): NavGroup[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, IMPORT_LIMITS.groups).flatMap((candidate, index) => {
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || typeof candidate.name !== 'string') return []
    return [{
      id: candidate.id.slice(0, IMPORT_LIMITS.id),
      name: candidate.name.slice(0, IMPORT_LIMITS.name),
      collapsed: typeof candidate.collapsed === 'boolean' ? candidate.collapsed : false,
      order: typeof candidate.order === 'number' && Number.isFinite(candidate.order) ? candidate.order : index,
      items: Array.isArray(candidate.items) ? normalizeNavItems(candidate.items) : [],
    }]
  })
}

/** Validate an IANA timezone before it reaches Intl / rendering code. */
export function normalizeTimeZone(value: unknown): string | null {
  const timezone = cleanString(value, IMPORT_LIMITS.timezone)
  if (!timezone) return null
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone })
    return timezone
  } catch {
    return null
  }
}

/** Validate a `YYYY-MM-DD` calendar date without JS's day-overflow coercion. */
export function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = value.trim()
  if (!ISO_DATE_RE.test(date)) return null
  const parsed = new Date(`${date}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null
}

export function normalizeWorldClocks(
  value: unknown,
  fallback: TimezoneConfig[] = DEFAULT_SETTINGS.worldClocks,
): TimezoneConfig[] {
  if (!Array.isArray(value)) return fallback.map(city => ({ ...city }))
  const clocks: TimezoneConfig[] = []
  for (const city of value.slice(0, IMPORT_LIMITS.worldClocks)) {
    if (!isRecord(city)) continue
    const timezone = normalizeTimeZone(city.timezone)
    const id = cleanString(city.id, IMPORT_LIMITS.id)
    const label = cleanString(city.label, IMPORT_LIMITS.label)
    if (!timezone || !id || !label) continue
    clocks.push({ id, label, timezone })
  }
  return clocks
}

export function normalizeCountdowns(
  value: unknown,
  fallback: CountdownItem[] = DEFAULT_SETTINGS.countdowns,
): CountdownItem[] {
  if (!Array.isArray(value)) return fallback.map(item => ({ ...item }))
  const countdowns: CountdownItem[] = []
  for (const item of value.slice(0, IMPORT_LIMITS.countdowns)) {
    if (!isRecord(item)) continue
    const date = normalizeIsoDate(item.date)
    const id = cleanString(item.id, IMPORT_LIMITS.id)
    const name = cleanString(item.name, IMPORT_LIMITS.name)
    if (!date || !id || !name) continue
    countdowns.push({
      id,
      name,
      date,
      ...(item.recurring === 'yearly' ? { recurring: 'yearly' as const } : {}),
    })
  }
  return countdowns
}

export function normalizeSettings(
  value: unknown,
  fallback: AppSettings = DEFAULT_SETTINGS as AppSettings,
): AppSettings {
  const raw = isRecord(value) ? value : {}
  const defaults = fallback
  const validWidgetIds = (items: unknown): SidebarWidgetId[] => Array.isArray(items)
    ? items.slice(0, VALID_WIDGET_IDS.length).filter((id): id is SidebarWidgetId => VALID_WIDGET_IDS.includes(id as SidebarWidgetId))
    : defaults.sidebarOrder
  const worldClocks = normalizeWorldClocks(raw.worldClocks, defaults.worldClocks)
  const countdowns = normalizeCountdowns(raw.countdowns, defaults.countdowns)

  return {
    ...defaults,
    searchEngine: typeof raw.searchEngine === 'string' && VALID_SEARCH_ENGINES.includes(raw.searchEngine) ? raw.searchEngine : defaults.searchEngine,
    theme: raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'auto' || raw.theme === 'schedule'
      ? raw.theme : defaults.theme,
    themeDarkStart: normalizeThemeTime(raw.themeDarkStart, defaults.themeDarkStart),
    themeDarkEnd: normalizeThemeTime(raw.themeDarkEnd, defaults.themeDarkEnd),
    gridBg: typeof raw.gridBg === 'boolean' ? raw.gridBg : defaults.gridBg,
    cardSize: raw.cardSize === 's' || raw.cardSize === 'm' || raw.cardSize === 'l' ? raw.cardSize : defaults.cardSize,
    iconStyle: raw.iconStyle === 'line' || raw.iconStyle === 'fill' ? raw.iconStyle : defaults.iconStyle,
    language: raw.language === 'auto' || raw.language === 'zh-CN' || raw.language === 'zh-TW' || raw.language === 'en' || raw.language === 'ja' ? raw.language : defaults.language,
    openLinkIn: VALID_OPEN_LINK.includes(raw.openLinkIn as OpenLinkIn) ? raw.openLinkIn as OpenLinkIn : defaults.openLinkIn,
    confirmPolicy: VALID_CONFIRM_POLICY.includes(raw.confirmPolicy as ConfirmPolicy) ? raw.confirmPolicy as ConfirmPolicy : defaults.confirmPolicy,
    syncEnabled: typeof raw.syncEnabled === 'boolean' ? raw.syncEnabled : defaults.syncEnabled,
    notificationsEnabled: typeof raw.notificationsEnabled === 'boolean' ? raw.notificationsEnabled : defaults.notificationsEnabled,
    clockVisible: typeof raw.clockVisible === 'boolean' ? raw.clockVisible : defaults.clockVisible,
    clockFormat: raw.clockFormat === 'auto' || raw.clockFormat === '12h' || raw.clockFormat === '24h' ? raw.clockFormat : defaults.clockFormat,
    sidebarOrder: validWidgetIds(raw.sidebarOrder),
    sidebarHidden: Array.isArray(raw.sidebarHidden)
      ? raw.sidebarHidden.filter((id): id is SidebarWidgetId => VALID_WIDGET_IDS.includes(id as SidebarWidgetId))
      : defaults.sidebarHidden,
    worldClocks,
    worldClockViewMode: raw.worldClockViewMode === 'list' || raw.worldClockViewMode === 'grid' ? raw.worldClockViewMode : defaults.worldClockViewMode,
    countdowns,
    countdownViewMode: raw.countdownViewMode === 'list' || raw.countdownViewMode === 'grid' ? raw.countdownViewMode : defaults.countdownViewMode,
    countdownSortMode: raw.countdownSortMode === 'manual' || raw.countdownSortMode === 'date' ? raw.countdownSortMode : defaults.countdownSortMode,
  }
}

/** Shared normalizer for settings from storage and from imported backups. */
export function normalizeAppSettings(
  value: unknown,
  fallback: AppSettings = DEFAULT_SETTINGS as AppSettings,
): AppSettings {
  return normalizeSettings(value, fallback)
}

export function normalizeNavGroups(value: unknown): NavGroup[] {
  return normalizeGroups(value)
}

export function normalizeNotes(value: unknown): NoteItem[] {
  if (!Array.isArray(value)) return []
  // Completion flags from older versions are intentionally ignored: notes are
  // plain editable text now, and their order is the only state they carry.
  const notes = value.slice(0, IMPORT_LIMITS.notes)
    .filter((item): item is NoteItem => isRecord(item)
      && typeof item.id === 'string' && typeof item.text === 'string'
      && typeof item.createdAt === 'number' && Number.isFinite(item.createdAt))
    .map(item => {
      const note: NoteItem = {
        id: item.id.slice(0, IMPORT_LIMITS.id),
        text: item.text.slice(0, IMPORT_LIMITS.text),
        createdAt: item.createdAt,
      }
      if (typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)) note.updatedAt = item.updatedAt
      if (typeof item.folderId === 'string' && item.folderId) note.folderId = item.folderId.slice(0, IMPORT_LIMITS.id)
      if (item.pinned === true) note.pinned = true
      if (typeof item.deletedAt === 'number' && Number.isFinite(item.deletedAt)) note.deletedAt = item.deletedAt
      return note
    })
  return pruneExpiredTrash(notes)
}

export function normalizeNoteFolders(value: unknown): NoteFolder[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const folders: NoteFolder[] = []
  for (const item of value.slice(0, IMPORT_LIMITS.noteFolders)) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string') continue
    const id = item.id.slice(0, IMPORT_LIMITS.id)
    const name = cleanString(item.name, IMPORT_LIMITS.label)
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    folders.push({
      id,
      name,
      createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0,
    })
  }
  return folders
}

export async function loadNoteFolders(): Promise<NoteFolder[]> {
  const raw = await chromeGet(NOTE_FOLDERS_KEY)
  if (!raw) return []
  try {
    return attachOrigin(normalizeNoteFolders(JSON.parse(raw)), NOTE_FOLDERS_KEY, raw)
  } catch {
    return []
  }
}

export async function saveNoteFolders(folders: NoteFolder[]): Promise<void> {
  await writeJson(NOTE_FOLDERS_KEY, folders)
}

/** Subscribe to note folder changes made in other pages (newtab <-> side panel). */
export function subscribeNoteFoldersStorage(callback: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }
  const handler = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName === 'local' && changes[NOTE_FOLDERS_KEY]) callback()
  }
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}

function normalizeWorkspaces(value: unknown): Workspace[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is Workspace => isRecord(item)
    && typeof item.id === 'string' && typeof item.name === 'string'
    && typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
    && (item.icon === undefined || typeof item.icon === 'string'))
}

export function normalizeQuickLinks(value: unknown): QuickLink[] | null {
  if (!Array.isArray(value)) return null
  return value.slice(0, IMPORT_LIMITS.quickLinks)
    .filter((item): item is QuickLink => isRecord(item)
      && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.url === 'string' && typeof item.icon === 'string'
      && (item.favorite === undefined || typeof item.favorite === 'boolean'))
    .map(item => ({
      ...item,
      id: item.id.slice(0, IMPORT_LIMITS.id),
      name: item.name.slice(0, IMPORT_LIMITS.name),
      url: normalizeNavItemUrl(item.url),
      icon: safeIconName(item.icon),
    }))
}

/** Groups now live only in `lancer_workspace_<id>`; lancer_data keeps settings. */
function stripGlobalGroups(data: AppData): AppData {
  return { version: data.version, settings: data.settings, groups: [] }
}

function stripMergedGroups(merged: unknown): unknown {
  return isRecord(merged) ? { ...merged, groups: [] } : merged
}

function applyGlobalPersisted(data: AppData, persisted: unknown): void {
  if (!isRecord(persisted)) return
  if (typeof persisted.version === 'string') data.version = persisted.version
  if (isRecord(persisted.settings)) applyMerged(data.settings, persisted.settings)
}

/** Write settings + version, merging concurrent edits without restoring duplicate groups. */
async function writeGlobalData(data: AppData): Promise<void> {
  await withStorageWrite(DATA_KEY, async () => {
    const origin = readOrigin(data)
    const value = stripGlobalGroups(data)
    let payload = JSON.stringify(value)
    const before = await chromeGet(DATA_KEY)
    if (origin && origin.key === DATA_KEY && before && before !== origin.raw) {
      const base = tryParse(origin.raw)
      const remote = tryParse(before)
      if (base !== undefined && remote !== undefined) {
        payload = JSON.stringify(stripMergedGroups(mergeValues(base, value, remote)))
      }
    }
    assertStorageBudget(DATA_KEY, payload)
    recordSelfWrite(DATA_KEY, payload)
    await chromeSetChecked(DATA_KEY, payload)

    const after = await chromeGet(DATA_KEY)
    if (after && after !== payload) {
      const base = origin?.key === DATA_KEY ? tryParse(origin.raw) : tryParse(payload)
      const mine = tryParse(payload)
      const remote = tryParse(after)
      if (base !== undefined && mine !== undefined && remote !== undefined) {
        payload = JSON.stringify(stripMergedGroups(mergeValues(base, mine, remote)))
        assertStorageBudget(DATA_KEY, payload)
        recordSelfWrite(DATA_KEY, payload)
        await chromeSetChecked(DATA_KEY, payload)
      }
    }
    applyGlobalPersisted(data, tryParse(payload))
    attachOrigin(data, DATA_KEY, payload)
  })
}

/** Persist a default record so every caller shares the same merge baseline. */
async function seedDefaultData(): Promise<AppData> {
  const data = getDefaultData(detectBrowserLocale())
  const raw = JSON.stringify(stripGlobalGroups(data))
  await withStorageWrite(DATA_KEY, async () => {
    recordSelfWrite(DATA_KEY, raw)
    await chromeSet(DATA_KEY, raw)
  })
  return attachOrigin(data, DATA_KEY, raw)
}

/**
 * Load settings from lancer_data and groups from the active workspace.
 * Existing installs that have not been migrated yet still read their legacy
 * lancer_data.groups as a fallback.
 */
export async function loadData(): Promise<AppData> {
  const raw = await chromeGet(DATA_KEY)
  if (!raw) return seedDefaultData()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return seedDefaultData()
    const legacyGroups = normalizeGroups(parsed.groups).slice(0, IMPORT_LIMITS.groups)
    const workspaceId = await chromeGet(CURRENT_WORKSPACE_KEY)
    const workspaceRaw = workspaceId ? await chromeGet(WORKSPACE_DATA_PREFIX + workspaceId) : null
    // Fall back to legacy groups only when the referenced workspace record is
    // missing; an existing (even empty) workspace is the source of truth.
    const hasWorkspace = workspaceId !== null && workspaceRaw !== null
    const groups = hasWorkspace ? (await loadWorkspaceData(workspaceId!)).groups : legacyGroups
    const data = attachOrigin({
      version: typeof parsed.version === 'string' ? parsed.version : DATA_SCHEMA_VERSION,
      groups,
      settings: normalizeSettings(parsed.settings),
    }, DATA_KEY, raw)
    if (hasWorkspace && JSON.stringify(legacyGroups) !== '[]') {
      // One-time cleanup: the duplicate groups are no longer needed in
      // lancer_data once the workspace record owns them.
      try { await writeGlobalData(data) } catch { /* keep serving the clean copy */ }
    }
    return data
  } catch {
    return seedDefaultData()
  }
}

export async function saveData(data: AppData): Promise<void> {
  await writeGlobalData(data)
}

export async function loadNotes(): Promise<NoteItem[]> {
  const raw = await chromeGet(NOTES_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    const notes = normalizeNotes(parsed)
    const data = attachOrigin(notes, NOTES_KEY, raw)
    if (JSON.stringify(data) !== JSON.stringify(parsed)) {
      // Pruned trash stays pruned across contexts; failures leave the in-memory
      // copy clean and the next successful save retries the cleanup.
      try { await writeJson(NOTES_KEY, data) } catch { /* keep the clean copy */ }
    }
    return data
  } catch {
    return []
  }
}

export async function saveNotes(notes: NoteItem[]): Promise<void> {
  await writeJson(NOTES_KEY, notes)
}

/** Subscribe to note changes made in other pages (e.g. newtab <-> side panel). */
export function subscribeNotesStorage(callback: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }
  const handler = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName === 'local' && changes[NOTES_KEY]) callback()
  }
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}

const QUICK_LINKS_MODE_KEY = 'lancer_quick_links_mode'
const QUICK_LINKS_EDIT_KEY = 'lancer_quick_links_edit'
const BOOKMARK_FOLDER_KEY = 'lancer_bookmark_folder_id'

const DEFAULT_QUICK_LINKS: QuickLink[] = [
  { id: '1', name: 'GitHub', url: 'https://github.com', icon: 'github-fill', favorite: true },
  { id: '2', name: 'Gmail', url: 'https://mail.google.com', icon: 'mail-line', favorite: true },
  { id: '3', name: 'Calendar', url: 'https://calendar.google.com', icon: 'calendar-line', favorite: false },
  { id: '4', name: 'Drive', url: 'https://drive.google.com', icon: 'drive-line', favorite: false },
]

export async function getQuickLinks(): Promise<QuickLink[]> {
  const raw = await chromeGet(QUICK_LINKS_KEY)
  if (!raw) return DEFAULT_QUICK_LINKS.map(link => ({ ...link }))
  try {
    return attachOrigin(normalizeQuickLinks(JSON.parse(raw)) ?? DEFAULT_QUICK_LINKS.map(link => ({ ...link })), QUICK_LINKS_KEY, raw)
  } catch { return DEFAULT_QUICK_LINKS.map(link => ({ ...link })) }
}

export async function saveQuickLinks(links: QuickLink[]): Promise<void> {
  await writeJson(QUICK_LINKS_KEY, links)
}

export async function getQuickLinksMode(): Promise<QuickLinksMode> {
  const raw = await chromeGet(QUICK_LINKS_MODE_KEY)
  if (raw === 'favorites' || raw === 'hidden') return raw
  return 'more'
}

export async function saveQuickLinksMode(mode: QuickLinksMode): Promise<void> {
  await chromeSet(QUICK_LINKS_MODE_KEY, mode)
}

export async function getQuickLinksEditMode(): Promise<boolean> {
  const raw = await chromeGet(QUICK_LINKS_EDIT_KEY)
  return raw === '1'
}

export async function saveQuickLinksEditMode(editing: boolean): Promise<void> {
  await chromeSet(QUICK_LINKS_EDIT_KEY, editing ? '1' : '0')
}

export async function getBookmarkFolderId(): Promise<string | null> {
  return await chromeGet(BOOKMARK_FOLDER_KEY)
}

export async function saveBookmarkFolderId(id: string | null): Promise<void> {
  if (id) {
    await chromeSet(BOOKMARK_FOLDER_KEY, id)
  } else if (typeof chrome !== 'undefined' && chrome.storage) {
    await new Promise<void>(r => chrome.storage.local.remove(BOOKMARK_FOLDER_KEY, r))
  } else {
    localStorage.removeItem(BOOKMARK_FOLDER_KEY)
  }
}

const DEFAULT_READ_LATER: ReadLaterData = { ungrouped: [], groups: [] }
const RL_SYNC_PREFIX = 'rl_sync_'

/**
 * One sync key per record. `u` is the last-modified timestamp used to resolve
 * conflicts; `d` marks a tombstone so deletions propagate to other devices.
 */
interface ReadLaterSyncRecord {
  id: string
  u: number
  d?: boolean
  k: 'i' | 'g' | 'gi'
  url?: string
  title?: string
  addedAt?: number
  groupId?: string
  name?: string
}

/** Validate a cloud record before it can reach rendering code. */
function isValidRlRecord(rec: unknown): rec is ReadLaterSyncRecord {
  if (!rec || typeof rec !== 'object') return false
  const r = rec as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id || typeof r.u !== 'number' || !Number.isFinite(r.u)) return false
  if (r.d !== undefined && typeof r.d !== 'boolean') return false
  if (r.k !== 'i' && r.k !== 'g' && r.k !== 'gi') return false
  if (r.url !== undefined && typeof r.url !== 'string') return false
  if (r.title !== undefined && typeof r.title !== 'string') return false
  if (r.name !== undefined && typeof r.name !== 'string') return false
  if (r.groupId !== undefined && typeof r.groupId !== 'string') return false
  if (r.addedAt !== undefined && (typeof r.addedAt !== 'number' || !Number.isFinite(r.addedAt))) return false
  return true
}

let rlSyncCache: Map<string, ReadLaterSyncRecord> | null = null

/**
 * Drop the in-memory sync cache so a long-lived context (the service worker)
 * re-reads storage.sync before merging, instead of trusting a stale snapshot.
 */
export function resetReadLaterSyncCache(): void {
  rlSyncCache = null
}

function rlSignature(rec: ReadLaterSyncRecord): string {
  const { u: _u, d: _d, ...rest } = rec
  return JSON.stringify(rest)
}

function rlRecords(data: ReadLaterData): ReadLaterSyncRecord[] {
  const records: ReadLaterSyncRecord[] = []
  for (const item of data.ungrouped) {
    records.push({ id: item.id, k: 'i', url: item.url, title: item.title, addedAt: item.addedAt, u: 0 })
  }
  for (const group of data.groups) {
    records.push({ id: group.id, k: 'g', name: group.name, addedAt: group.addedAt, u: 0 })
    for (const item of group.items) {
      records.push({ id: item.id, k: 'gi', groupId: group.id, url: item.url, title: item.title, u: 0 })
    }
  }
  return records
}

function rlDataFromRecords(records: ReadLaterSyncRecord[]): ReadLaterData {
  const active = records.filter(r => !r.d)
  const ungrouped: ReadLaterItem[] = active
    .filter(r => r.k === 'i')
    .map(r => ({ id: r.id, url: r.url ?? '', title: r.title ?? '', addedAt: r.addedAt ?? 0 }))
    .sort((a, b) => a.addedAt - b.addedAt)

  const groups: ReadLaterGroup[] = []
  const groupMap = new Map<string, ReadLaterGroup>()
  for (const r of active.filter(r => r.k === 'g')) {
    const group: ReadLaterGroup = { id: r.id, name: r.name, addedAt: r.addedAt ?? 0, items: [] }
    groupMap.set(r.id, group)
    groups.push(group)
  }
  for (const r of active.filter(r => r.k === 'gi')) {
    const group = r.groupId ? groupMap.get(r.groupId) : undefined
    if (group) group.items.push({ id: r.id, url: r.url ?? '', title: r.title ?? '' })
  }
  groups.sort((a, b) => a.addedAt - b.addedAt)
  return { ungrouped, groups }
}

function rlMerge(local: ReadLaterSyncRecord[], remote: ReadLaterSyncRecord[]): ReadLaterSyncRecord[] {
  const merged = new Map<string, ReadLaterSyncRecord>()
  for (const rec of [...local, ...remote]) {
    const prev = merged.get(rec.id)
    if (!prev || rec.u > prev.u || (rec.u === prev.u && !!rec.d && !prev.d)) merged.set(rec.id, rec)
  }
  return [...merged.values()]
}

async function ensureRlSyncCache(): Promise<Map<string, ReadLaterSyncRecord>> {
  if (rlSyncCache) return rlSyncCache
  const cache = new Map<string, ReadLaterSyncRecord>()
  if (await hasSync()) {
    try {
      const raw = await chrome.storage.sync.get(null)
      for (const [key, value] of Object.entries(raw)) {
        if (!key.startsWith(RL_SYNC_PREFIX) || typeof value !== 'string') continue
        try {
          const rec: unknown = JSON.parse(value)
          if (isValidRlRecord(rec)) cache.set(rec.id, rec)
        } catch { /* ignore malformed record */ }
      }
    } catch { /* sync unavailable — local-only mode */ }
  }
  rlSyncCache = cache
  return cache
}

/** Mirror the current data into storage.sync, stamping new/changed records. */
async function pushRlRecords(data: ReadLaterData, cache: Map<string, ReadLaterSyncRecord>): Promise<void> {
  const now = Date.now()
  const current = rlRecords(data)
  const currentIds = new Set(current.map(r => r.id))
  const writes: Record<string, string> = {}

  for (const [id, rec] of cache) {
    if (!currentIds.has(id) && !rec.d) writes[RL_SYNC_PREFIX + id] = JSON.stringify({ ...rec, d: true, u: now })
  }
  for (const rec of current) {
    const prev = cache.get(rec.id)
    rec.u = prev && !prev.d && rlSignature(prev) === rlSignature(rec) ? prev.u : now
    writes[RL_SYNC_PREFIX + rec.id] = JSON.stringify(rec)
  }
  for (const value of Object.values(writes)) {
    const rec = JSON.parse(value) as ReadLaterSyncRecord
    cache.set(rec.id, rec)
  }
  if (await hasSync() && Object.keys(writes).length > 0) {
    try {
      await chrome.storage.sync.set(writes)
    } catch { /* quota or rate limit — local data is still saved */ }
  }
}

function capRlEntry<T extends { id: string; url: string; title: string }>(item: T): T {
  return {
    ...item,
    id: item.id.slice(0, IMPORT_LIMITS.id),
    url: item.url.slice(0, IMPORT_LIMITS.readLaterUrl),
    title: item.title.slice(0, IMPORT_LIMITS.title),
  }
}

/**
 * Enforce one global item budget across ungrouped links and every group.
 * The old per-group limit multiplied by the group count and could theoretically
 * store hundreds of thousands of links. Mutates the caller's arrays so write
 * callers keep the exact object carrying its storage merge origin.
 */
export function capReadLaterData(data: ReadLaterData): ReadLaterData {
  let remaining = IMPORT_LIMITS.readLaterItems
  const ungroupedSource = Array.isArray(data.ungrouped) ? data.ungrouped : []
  const groupSource = Array.isArray(data.groups) ? data.groups : []
  const ungrouped: ReadLaterItem[] = ungroupedSource.slice(0, remaining).map(item => ({
    ...capRlEntry(item),
    addedAt: typeof item.addedAt === 'number' && Number.isFinite(item.addedAt) ? item.addedAt : 0,
  }))
  remaining -= ungrouped.length
  const groups: ReadLaterGroup[] = groupSource.slice(0, IMPORT_LIMITS.readLaterGroups).map(group => {
    const items = (Array.isArray(group.items) ? group.items : []).slice(0, remaining).map(capRlEntry)
    remaining -= items.length
    return {
      ...group,
      id: group.id.slice(0, IMPORT_LIMITS.id),
      ...(typeof group.name === 'string' ? { name: group.name.slice(0, IMPORT_LIMITS.name) } : {}),
      addedAt: typeof group.addedAt === 'number' && Number.isFinite(group.addedAt) ? group.addedAt : 0,
      items,
    }
  })
  data.ungrouped.splice(0, data.ungrouped.length, ...ungrouped)
  data.groups.splice(0, data.groups.length, ...groups)
  return data
}

/** Shared normalizer for locally stored and imported Read Later collections. */
export function normalizeReadLaterData(value: unknown): ReadLaterData {
  if (!value || typeof value !== 'object') return { ungrouped: [], groups: [] }
  const parsed = value as Partial<ReadLaterData>
  const ungrouped: ReadLaterItem[] = Array.isArray(parsed.ungrouped)
    ? parsed.ungrouped
      .filter((x): x is ReadLaterItem => !!x && typeof x.id === 'string' && typeof x.url === 'string' && typeof x.title === 'string')
      .map(x => ({
        id: x.id.slice(0, IMPORT_LIMITS.id),
        url: x.url.slice(0, IMPORT_LIMITS.readLaterUrl),
        title: x.title.slice(0, IMPORT_LIMITS.title),
        addedAt: typeof x.addedAt === 'number' && Number.isFinite(x.addedAt) ? x.addedAt : 0,
      }))
    : []
  const groups: ReadLaterGroup[] = Array.isArray(parsed.groups)
    ? parsed.groups
      .filter(g => !!g && typeof g.id === 'string' && Array.isArray(g.items))
      .map(g => ({
        id: g.id.slice(0, IMPORT_LIMITS.id),
        ...(typeof g.name === 'string' ? { name: g.name.slice(0, IMPORT_LIMITS.name) } : {}),
        addedAt: typeof g.addedAt === 'number' && Number.isFinite(g.addedAt) ? g.addedAt : 0,
        items: g.items
          .filter((it: unknown) => !!it
            && typeof (it as { id?: unknown }).id === 'string'
            && typeof (it as { url?: unknown }).url === 'string'
            && typeof (it as { title?: unknown }).title === 'string')
          .map((it: { id: string; url: string; title: string }) => ({
            id: it.id.slice(0, IMPORT_LIMITS.id),
            url: it.url.slice(0, IMPORT_LIMITS.readLaterUrl),
            title: it.title.slice(0, IMPORT_LIMITS.title),
          })),
      }))
    : []
  return capReadLaterData({ ungrouped, groups })
}

function parseLocalReadLater(raw: string | null): ReadLaterData {
  if (!raw) return { ...DEFAULT_READ_LATER, ungrouped: [], groups: [] }
  return normalizeReadLaterData(tryParse(raw))
}

export async function getReadLaterData(): Promise<ReadLaterData> {
  const rawLocal = await chromeGet(READ_LATER_KEY)
  const localData = parseLocalReadLater(rawLocal)
  // Persist one-time normalization (including the global item cap) so an old
  // oversized record stops occupying storage on the very first read.
  const localNeedsCleanup = rawLocal !== null
    && JSON.stringify(localData) !== JSON.stringify(tryParse(rawLocal))
  const cache = await ensureRlSyncCache()
  const firstLoad = cache.size === 0

  const localRecords = rlRecords(localData).map(rec => {
    const cached = cache.get(rec.id)
    return cached && !cached.d && rlSignature(cached) === rlSignature(rec) ? { ...rec, u: cached.u } : rec
  })
  const merged = rlDataFromRecords(rlMerge(localRecords, [...cache.values()]))
  const beforeCap = JSON.stringify(merged)
  const data = capReadLaterData(merged)
  const capped = JSON.stringify(data) !== beforeCap

  if ((firstLoad && (data.ungrouped.length > 0 || data.groups.length > 0)) || capped) {
    await pushRlRecords(data, cache)
  }
  if (localNeedsCleanup || JSON.stringify(data) !== JSON.stringify(localData)) {
    await writeJson(READ_LATER_KEY, data)
  }
  return attachOrigin(data, READ_LATER_KEY, JSON.stringify(data))
}

export async function saveReadLaterData(data: ReadLaterData): Promise<void> {
  capReadLaterData(data)
  const cache = await ensureRlSyncCache()
  await pushRlRecords(data, cache)
  await writeJson(READ_LATER_KEY, data)
}

/** Subscribe to read-later changes from local pages and from storage.sync. Returns unsubscribe function. */
export function subscribeReadLaterStorage(callback: () => void): () => void {
  ensureStorageListener()
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }

  const onLocal = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName !== 'local') return
    // Cloud cache invalidation for remote `lancer_data` writes is handled by
    // the shared listener. Settings-only writes must not rebuild this widget.
    if (changes[READ_LATER_KEY]) callback()
  }

  const onSync = async (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'sync') return
    const cache = await ensureRlSyncCache()
    let touched = false
    for (const [key, change] of Object.entries(changes)) {
      if (!key.startsWith(RL_SYNC_PREFIX)) continue
      touched = true
      if (typeof change.newValue === 'string') {
        try {
          const rec: unknown = JSON.parse(change.newValue)
          if (isValidRlRecord(rec)) cache.set(rec.id, rec)
        } catch { /* ignore malformed record */ }
      } else {
        const id = key.slice(RL_SYNC_PREFIX.length)
        const prev = cache.get(id)
        if (prev) cache.set(id, { ...prev, d: true, u: Date.now() })
      }
    }
    if (!touched) return

    const localData = parseLocalReadLater(await chromeGet(READ_LATER_KEY))
    const localRecords = rlRecords(localData).map(rec => {
      const cached = cache.get(rec.id)
      return cached && !cached.d && rlSignature(cached) === rlSignature(rec) ? { ...rec, u: cached.u } : rec
    })
    const merged = rlDataFromRecords(rlMerge(localRecords, [...cache.values()]))
    capReadLaterData(merged)
    if (JSON.stringify(merged) !== JSON.stringify(localData)) {
      await writeJson(READ_LATER_KEY, merged)
      // The local onChanged listener above notifies the UI.
    }
  }

  chrome.storage.onChanged.addListener(onLocal)
  chrome.storage.onChanged.addListener(onSync)
  return () => {
    chrome.storage.onChanged.removeListener(onLocal)
    chrome.storage.onChanged.removeListener(onSync)
  }
}

// ============ Calendar Notes ============

const CAL_SYNC_PREFIX = 'caln_'

interface CalendarSyncRecord extends CalendarNote {
  u: number
  d?: boolean
}

function isValidCalRecord(rec: unknown): rec is CalendarSyncRecord {
  if (!rec || typeof rec !== 'object') return false
  const r = rec as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id || typeof r.u !== 'number' || !Number.isFinite(r.u)) return false
  if (r.d !== undefined && typeof r.d !== 'boolean') return false
  if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return false
  if (typeof r.text !== 'string') return false
  if (typeof r.createdAt !== 'number' || !Number.isFinite(r.createdAt)) return false
  if (r.remindDays !== undefined && (!Array.isArray(r.remindDays) || r.remindDays.length > 8
    || !r.remindDays.every(d => Number.isInteger(d) && d >= 0 && d <= 365))) return false
  if (r.recurring !== undefined && r.recurring !== 'weekly' && r.recurring !== 'monthly' && r.recurring !== 'yearly') return false
  return true
}

let calSyncCache: Map<string, CalendarSyncRecord> | null = null

function calSignature(rec: CalendarSyncRecord): string {
  const { u: _u, d: _d, ...rest } = rec
  return JSON.stringify(rest)
}

function calLocalRecords(notes: CalendarNote[]): CalendarSyncRecord[] {
  return notes.map(n => ({ ...n, u: 0 }))
}

function calMerge(local: CalendarSyncRecord[], remote: CalendarSyncRecord[]): CalendarSyncRecord[] {
  const merged = new Map<string, CalendarSyncRecord>()
  for (const rec of [...local, ...remote]) {
    const prev = merged.get(rec.id)
    if (!prev || rec.u > prev.u || (rec.u === prev.u && !!rec.d && !prev.d)) merged.set(rec.id, rec)
  }
  return [...merged.values()]
}

function calNotesFromRecords(records: CalendarSyncRecord[]): CalendarNote[] {
  return records
    .filter(r => !r.d)
    .map(r => ({
      id: r.id,
      date: r.date,
      text: r.text,
      createdAt: r.createdAt,
      ...(r.remindDays ? { remindDays: r.remindDays } : {}),
      ...(r.recurring ? { recurring: r.recurring } : {}),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
}

async function ensureCalSyncCache(): Promise<Map<string, CalendarSyncRecord>> {
  if (calSyncCache) return calSyncCache
  const cache = new Map<string, CalendarSyncRecord>()
  if (await hasSync()) {
    try {
      const raw = await chrome.storage.sync.get(null)
      for (const [key, value] of Object.entries(raw)) {
        if (!key.startsWith(CAL_SYNC_PREFIX) || typeof value !== 'string') continue
        try {
          const rec: unknown = JSON.parse(value)
          if (isValidCalRecord(rec)) cache.set(rec.id, rec)
        } catch { /* ignore malformed record */ }
      }
    } catch { /* sync unavailable — local-only mode */ }
  }
  calSyncCache = cache
  return cache
}

async function pushCalRecords(notes: CalendarNote[], cache: Map<string, CalendarSyncRecord>): Promise<void> {
  const now = Date.now()
  const current = calLocalRecords(notes)
  const currentIds = new Set(current.map(r => r.id))
  const writes: Record<string, string> = {}
  for (const [id, rec] of cache) {
    if (!currentIds.has(id) && !rec.d) writes[CAL_SYNC_PREFIX + id] = JSON.stringify({ ...rec, d: true, u: now })
  }
  for (const rec of current) {
    const prev = cache.get(rec.id)
    rec.u = prev && !prev.d && calSignature(prev) === calSignature(rec) ? prev.u : now
    writes[CAL_SYNC_PREFIX + rec.id] = JSON.stringify(rec)
  }
  for (const value of Object.values(writes)) {
    const rec = JSON.parse(value) as CalendarSyncRecord
    cache.set(rec.id, rec)
  }
  if (await hasSync() && Object.keys(writes).length > 0) {
    try { await chrome.storage.sync.set(writes) } catch { /* quota — local data is still saved */ }
  }
}

/** Shared normalizer for locally stored and imported calendar notes. */
export function normalizeCalendarNotes(value: unknown): CalendarNote[] {
  if (!Array.isArray(value)) return []
  const notes: CalendarNote[] = []
  for (const raw of value.slice(0, IMPORT_LIMITS.calendarNotes)) {
    if (!isRecord(raw)) continue
    const date = normalizeIsoDate(raw.date)
    if (!date || typeof raw.id !== 'string' || typeof raw.text !== 'string') continue
    notes.push({
      ...raw,
      id: raw.id.slice(0, IMPORT_LIMITS.id),
      date,
      text: raw.text.slice(0, IMPORT_LIMITS.calendarText),
      createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
      remindDays: Array.isArray(raw.remindDays)
        ? raw.remindDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 365).slice(0, 8)
        : undefined,
      recurring: raw.recurring === 'weekly' || raw.recurring === 'monthly' || raw.recurring === 'yearly'
        ? raw.recurring
        : undefined,
    } as CalendarNote)
  }
  return notes
}

function parseLocalCalendarNotes(raw: string | null): CalendarNote[] {
  return normalizeCalendarNotes(raw ? tryParse(raw) : [])
}

export async function getCalendarNotes(): Promise<CalendarNote[]> {
  const local = parseLocalCalendarNotes(await chromeGet(CALENDAR_NOTES_KEY))
  const cache = await ensureCalSyncCache()
  const firstLoad = cache.size === 0
  const localRecords = calLocalRecords(local).map(rec => {
    const cached = cache.get(rec.id)
    return cached && !cached.d && calSignature(cached) === calSignature(rec) ? { ...rec, u: cached.u } : rec
  })
  const data = calNotesFromRecords(calMerge(localRecords, [...cache.values()]))
  if (firstLoad && data.length > 0 && await hasSync()) await pushCalRecords(data, cache)
  if (JSON.stringify(data) !== JSON.stringify(local)) await writeJson(CALENDAR_NOTES_KEY, data)
  return attachOrigin(data, CALENDAR_NOTES_KEY, JSON.stringify(data))
}

export function requestReminderReschedule(): void {
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    void chrome.runtime.sendMessage({ type: 'reschedule-reminders' }).catch(() => { })
  }
}

export async function saveCalendarNotes(notes: CalendarNote[]): Promise<void> {
  const cache = await ensureCalSyncCache()
  const sorted = [...notes].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  // Carry the caller's merge baseline onto the sorted copy, then copy the
  // persisted result back so live arrays stay in sync with other pages.
  const origin = readOrigin(notes)
  if (origin?.key === CALENDAR_NOTES_KEY && typeof origin.raw === 'string') {
    attachOrigin(sorted, CALENDAR_NOTES_KEY, origin.raw)
  }
  await pushCalRecords(sorted, cache)
  await writeJson(CALENDAR_NOTES_KEY, sorted)
  notes.splice(0, notes.length, ...sorted)
  const persistedOrigin = readOrigin(sorted)
  if (persistedOrigin && typeof persistedOrigin.raw === 'string') {
    attachOrigin(notes, CALENDAR_NOTES_KEY, persistedOrigin.raw)
  }
  requestReminderReschedule()
}

/**
 * Delete only the cloud copies of Read Later and calendar notes from
 * chrome.storage.sync. Local data is untouched. Caches are reset so a later
 * re-enable starts from an empty cloud and re-uploads the local data.
 */
export async function clearSyncedCloudData(): Promise<void> {
  rlSyncCache = null
  calSyncCache = null
  if (typeof chrome === 'undefined' || !chrome.storage?.sync) return
  try {
    const raw = await chrome.storage.sync.get(null)
    const keys = Object.keys(raw).filter(k => k.startsWith(RL_SYNC_PREFIX) || k.startsWith(CAL_SYNC_PREFIX))
    if (keys.length > 0) await chrome.storage.sync.remove(keys)
  } catch { /* sync unavailable — nothing to clear */ }
}

/**
 * Keys of reminder occurrences the user has already seen (`id:occurrence`).
 * Only current-window keys are kept, so the list never grows unbounded.
 */
function capSeenReminders(keys: string[]): string[] {
  return keys.slice(-IMPORT_LIMITS.seenReminders)
}

export async function getSeenReminders(): Promise<string[]> {
  const raw = await chromeGet(CAL_BADGE_SEEN_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    const filtered = Array.isArray(parsed)
      ? parsed.filter((k): k is string => typeof k === 'string')
      : []
    const capped = capSeenReminders(filtered)
    const result = attachOrigin(capped, CAL_BADGE_SEEN_KEY, raw)
    if (capped.length !== filtered.length) {
      // Persist the cleanup so an old oversized record does not stay forever.
      try { await writeJson(CAL_BADGE_SEEN_KEY, result) } catch { /* keep the capped copy in memory */ }
    }
    return result
  } catch {
    return []
  }
}

export async function saveSeenReminders(keys: string[]): Promise<void> {
  const capped = capSeenReminders(keys)
  keys.splice(0, keys.length, ...capped)
  await writeJson(CAL_BADGE_SEEN_KEY, keys)
}

export function subscribeCalendarNotes(callback: () => void): () => void {
  ensureStorageListener()
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }
  const onLocal = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName !== 'local') return
    // Remote `lancer_data` changes invalidate the cloud cache in the shared listener.
    // Settings-only writes must not re-read and re-serialize every calendar note.
    if (changes[CALENDAR_NOTES_KEY]) callback()
  }
  const onSync = async (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'sync' || !(await getSyncEnabled())) return
    const cache = await ensureCalSyncCache()
    let touched = false
    for (const [key, change] of Object.entries(changes)) {
      if (!key.startsWith(CAL_SYNC_PREFIX)) continue
      touched = true
      if (typeof change.newValue === 'string') {
        try {
          const rec: unknown = JSON.parse(change.newValue)
          if (isValidCalRecord(rec)) cache.set(rec.id, rec)
        } catch { /* ignore malformed record */ }
      } else {
        const id = key.slice(CAL_SYNC_PREFIX.length)
        const prev = cache.get(id)
        if (prev) cache.set(id, { ...prev, d: true, u: Date.now() })
      }
    }
    if (!touched) return
    const local = parseLocalCalendarNotes(await chromeGet(CALENDAR_NOTES_KEY))
    const localRecords = calLocalRecords(local).map(rec => {
      const cached = cache.get(rec.id)
      return cached && !cached.d && calSignature(cached) === calSignature(rec) ? { ...rec, u: cached.u } : rec
    })
    const merged = calNotesFromRecords(calMerge(localRecords, [...cache.values()]))
    if (JSON.stringify(merged) !== JSON.stringify(local)) {
      await writeJson(CALENDAR_NOTES_KEY, merged)
      requestReminderReschedule()
    }
  }
  chrome.storage.onChanged.addListener(onLocal)
  chrome.storage.onChanged.addListener(onSync)
  return () => {
    chrome.storage.onChanged.removeListener(onLocal)
    chrome.storage.onChanged.removeListener(onSync)
  }
}

// ============ Workspace Management ============

export async function getWorkspaces(): Promise<Workspace[]> {
  const raw = await chromeGet(WORKSPACES_KEY)
  if (!raw) return []
  try {
    return attachOrigin(normalizeWorkspaces(JSON.parse(raw)), WORKSPACES_KEY, raw)
  } catch {
    return []
  }
}

export async function saveWorkspaces(workspaces: Workspace[]): Promise<void> {
  await writeJson(WORKSPACES_KEY, workspaces)
}

export async function getCurrentWorkspaceId(): Promise<string | null> {
  return await chromeGet(CURRENT_WORKSPACE_KEY)
}

export async function setCurrentWorkspaceId(id: string): Promise<void> {
  await chromeSet(CURRENT_WORKSPACE_KEY, id)
}

export async function loadWorkspaceData(workspaceId: string): Promise<WorkspaceData> {
  const key = WORKSPACE_DATA_PREFIX + workspaceId
  const raw = await chromeGet(key)
  if (!raw) return { groups: [] }
  try {
    const parsed: unknown = JSON.parse(raw)
    return attachOrigin({ groups: isRecord(parsed) ? normalizeGroups(parsed.groups).slice(0, IMPORT_LIMITS.groups) : [] }, key, raw)
  } catch {
    return { groups: [] }
  }
}

export async function saveWorkspaceData(workspaceId: string, data: WorkspaceData): Promise<void> {
  await writeJson(WORKSPACE_DATA_PREFIX + workspaceId, data)
}

export async function deleteWorkspaceData(workspaceId: string): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise(resolve => {
      chrome.storage.local.remove(WORKSPACE_DATA_PREFIX + workspaceId, resolve)
    })
  }
  localStorage.removeItem(WORKSPACE_DATA_PREFIX + workspaceId)
}

/** Migrate existing data to default workspace */
export async function migrateToWorkspaces(): Promise<void> {
  const workspaces = await getWorkspaces()
  if (workspaces.length > 0) return // Already migrated
  
  const oldData = await loadData()
  const defaultWorkspace: Workspace = {
    id: genId('ws'),
    name: 'Default',
    icon: 'ri-home-line',
    createdAt: Date.now()
  }
  
  await saveWorkspaces([defaultWorkspace])
  await setCurrentWorkspaceId(defaultWorkspace.id)
  await saveWorkspaceData(defaultWorkspace.id, { groups: oldData.groups })
  // Drop the legacy copy now that the workspace record owns the groups.
  await saveData(oldData)
}
