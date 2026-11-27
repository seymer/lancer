import type { AppData, AppSettings, CalendarNote, ConfirmPolicy, NavGroup, NavItem, NoteItem, OpenLinkIn, QuickLink, QuickLinksMode, ReadLaterGroup, ReadLaterItem, ReadLaterData, SidebarWidgetId, Workspace, WorkspaceData } from '../types'
import type { LocaleCode } from '../i18n'
import { detectBrowserLocale } from '../i18n'
import { ISO_DATE_RE, VALID_CONFIRM_POLICY, VALID_OPEN_LINK, VALID_SEARCH_ENGINES, VALID_WIDGET_IDS, safeIconName } from '../validation'

const DATA_KEY = 'lancer_data'
const NOTES_KEY = 'lancer_notes'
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

// ── Cross-device sync opt-in ───────────────────────────────────────
let syncListenerRegistered = false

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
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged && !syncListenerRegistered) {
    syncListenerRegistered = true
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes[DATA_KEY]) return
      const change = changes[DATA_KEY] as { oldValue?: unknown; newValue?: unknown }
      const before = readSyncEnabled(typeof change.oldValue === 'string' ? change.oldValue : null)
      const after = readSyncEnabled(typeof change.newValue === 'string' ? change.newValue : null)
      if (before !== after) {
        // Drop cached cloud records so the next read re-fetches with the new setting.
        rlSyncCache = null
        calSyncCache = null
      }
    })
  }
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

function normalizeGroups(value: unknown): NavGroup[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((candidate, index) => {
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || typeof candidate.name !== 'string') return []
    return [{
      id: candidate.id,
      name: candidate.name,
      collapsed: typeof candidate.collapsed === 'boolean' ? candidate.collapsed : false,
      order: typeof candidate.order === 'number' && Number.isFinite(candidate.order) ? candidate.order : index,
      items: Array.isArray(candidate.items) ? candidate.items.filter(isNavItem) : [],
    }]
  })
}

function normalizeSettings(value: unknown): AppSettings {
  const raw = isRecord(value) ? value : {}
  const defaults = DEFAULT_SETTINGS as AppSettings
  const validWidgetIds = (items: unknown): SidebarWidgetId[] => Array.isArray(items)
    ? items.filter((id): id is SidebarWidgetId => VALID_WIDGET_IDS.includes(id as SidebarWidgetId))
    : defaults.sidebarOrder
  const worldClocks = Array.isArray(raw.worldClocks)
    ? raw.worldClocks.filter((city): city is AppSettings['worldClocks'][number] => {
      if (!isRecord(city) || typeof city.id !== 'string' || typeof city.label !== 'string' || typeof city.timezone !== 'string') return false
      try {
        new Intl.DateTimeFormat('en', { timeZone: city.timezone })
        return true
      } catch {
        return false
      }
    })
    : defaults.worldClocks
  const countdowns = Array.isArray(raw.countdowns)
    ? raw.countdowns.filter((item): item is AppSettings['countdowns'][number] => isRecord(item)
      && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
      && Number.isFinite(Date.parse(`${item.date}T00:00:00`)))
    : defaults.countdowns

  return {
    ...defaults,
    searchEngine: typeof raw.searchEngine === 'string' && VALID_SEARCH_ENGINES.includes(raw.searchEngine) ? raw.searchEngine : defaults.searchEngine,
    theme: raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'auto' ? raw.theme : defaults.theme,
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

function normalizeNotes(value: unknown): NoteItem[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is NoteItem => isRecord(item)
    && typeof item.id === 'string' && typeof item.text === 'string'
    && typeof item.done === 'boolean'
    && typeof item.createdAt === 'number' && Number.isFinite(item.createdAt))
}

function normalizeWorkspaces(value: unknown): Workspace[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is Workspace => isRecord(item)
    && typeof item.id === 'string' && typeof item.name === 'string'
    && typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
    && (item.icon === undefined || typeof item.icon === 'string'))
}

function normalizeQuickLinks(value: unknown): QuickLink[] | null {
  if (!Array.isArray(value)) return null
  return value.filter((item): item is QuickLink => isRecord(item)
    && typeof item.id === 'string' && typeof item.name === 'string'
    && typeof item.url === 'string' && typeof item.icon === 'string'
    && (item.favorite === undefined || typeof item.favorite === 'boolean'))
    .map(item => ({ ...item, icon: safeIconName(item.icon) }))
}

export async function loadData(): Promise<AppData> {
  const raw = await chromeGet(DATA_KEY)
  if (!raw) return getDefaultData(detectBrowserLocale())
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return getDefaultData(detectBrowserLocale())
    return {
      version: typeof parsed.version === 'string' ? parsed.version : DATA_SCHEMA_VERSION,
      groups: normalizeGroups(parsed.groups),
      settings: normalizeSettings(parsed.settings),
    }
  } catch {
    return getDefaultData(detectBrowserLocale())
  }
}

export async function saveData(data: AppData): Promise<void> {
  await chromeSet(DATA_KEY, JSON.stringify(data))
}

export async function loadNotes(): Promise<NoteItem[]> {
  const raw = await chromeGet(NOTES_KEY)
  if (!raw) return []
  try {
    return normalizeNotes(JSON.parse(raw))
  } catch {
    return []
  }
}

export async function saveNotes(notes: NoteItem[]): Promise<void> {
  await chromeSet(NOTES_KEY, JSON.stringify(notes))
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
  if (!raw) return DEFAULT_QUICK_LINKS
  try {
    return normalizeQuickLinks(JSON.parse(raw)) ?? DEFAULT_QUICK_LINKS
  } catch { return DEFAULT_QUICK_LINKS }
}

export async function saveQuickLinks(links: QuickLink[]): Promise<void> {
  await chromeSet(QUICK_LINKS_KEY, JSON.stringify(links))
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

function parseLocalReadLater(raw: string | null): ReadLaterData {
  if (!raw) return { ...DEFAULT_READ_LATER, ungrouped: [], groups: [] }
  try {
    const parsed = JSON.parse(raw) as ReadLaterData
    const ungrouped = Array.isArray(parsed.ungrouped)
      ? parsed.ungrouped.filter(x => x && typeof x.id === 'string' && typeof x.url === 'string' && typeof x.title === 'string')
      : []
    const groups = Array.isArray(parsed.groups)
      ? parsed.groups.filter(g => g && typeof g.id === 'string' && Array.isArray(g.items)).map(g => ({
        ...g,
        items: g.items.filter((it: unknown) => it && typeof (it as { id?: unknown }).id === 'string'
          && typeof (it as { url?: unknown }).url === 'string' && typeof (it as { title?: unknown }).title === 'string'),
      }))
      : []
    return { ungrouped, groups }
  } catch {
    return { ...DEFAULT_READ_LATER, ungrouped: [], groups: [] }
  }
}

export async function getReadLaterData(): Promise<ReadLaterData> {
  const localData = parseLocalReadLater(await chromeGet(READ_LATER_KEY))
  const cache = await ensureRlSyncCache()
  const firstLoad = cache.size === 0

  const localRecords = rlRecords(localData).map(rec => {
    const cached = cache.get(rec.id)
    return cached && !cached.d && rlSignature(cached) === rlSignature(rec) ? { ...rec, u: cached.u } : rec
  })
  const data = rlDataFromRecords(rlMerge(localRecords, [...cache.values()]))

  if (firstLoad && (data.ungrouped.length > 0 || data.groups.length > 0)) {
    await pushRlRecords(data, cache)
  }
  if (JSON.stringify(data) !== JSON.stringify(localData)) {
    await chromeSet(READ_LATER_KEY, JSON.stringify(data))
  }
  return data
}

export async function saveReadLaterData(data: ReadLaterData): Promise<void> {
  const cache = await ensureRlSyncCache()
  await pushRlRecords(data, cache)
  await chromeSet(READ_LATER_KEY, JSON.stringify(data))
}

/** Subscribe to read-later changes from local pages and from storage.sync. Returns unsubscribe function. */
export function subscribeReadLaterStorage(callback: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }

  const onLocal = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName !== 'local') return
    if (changes[DATA_KEY]) rlSyncCache = null // settings may have toggled sync
    if (changes[READ_LATER_KEY] || changes[DATA_KEY]) callback()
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
    if (JSON.stringify(merged) !== JSON.stringify(localData)) {
      await chromeSet(READ_LATER_KEY, JSON.stringify(merged))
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
  if (r.remindDays !== undefined && (!Array.isArray(r.remindDays) || !r.remindDays.every(d => Number.isInteger(d) && d >= 0))) return false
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

function parseLocalCalendarNotes(raw: string | null): CalendarNote[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as CalendarNote[]
    return Array.isArray(parsed)
      ? parsed
        .filter(n => n && typeof n.id === 'string' && typeof n.date === 'string' && ISO_DATE_RE.test(n.date) && typeof n.text === 'string')
        .map(n => ({
          ...n,
          remindDays: Array.isArray(n.remindDays)
            ? n.remindDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 365).slice(0, 8)
            : undefined,
          recurring: n.recurring === 'weekly' || n.recurring === 'monthly' || n.recurring === 'yearly'
            ? n.recurring
            : undefined,
        }))
      : []
  } catch {
    return []
  }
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
  if (JSON.stringify(data) !== JSON.stringify(local)) await chromeSet(CALENDAR_NOTES_KEY, JSON.stringify(data))
  return data
}

export function requestReminderReschedule(): void {
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    void chrome.runtime.sendMessage({ type: 'reschedule-reminders' }).catch(() => { })
  }
}

export async function saveCalendarNotes(notes: CalendarNote[]): Promise<void> {
  const cache = await ensureCalSyncCache()
  const sorted = [...notes].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  await pushCalRecords(sorted, cache)
  await chromeSet(CALENDAR_NOTES_KEY, JSON.stringify(sorted))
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
export async function getSeenReminders(): Promise<string[]> {
  const raw = await chromeGet(CAL_BADGE_SEEN_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export async function saveSeenReminders(keys: string[]): Promise<void> {
  await chromeSet(CAL_BADGE_SEEN_KEY, JSON.stringify(keys))
}

export function subscribeCalendarNotes(callback: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }
  const onLocal = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName !== 'local') return
    if (changes[DATA_KEY]) calSyncCache = null // settings may have toggled sync
    if (changes[CALENDAR_NOTES_KEY] || changes[DATA_KEY]) callback()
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
      await chromeSet(CALENDAR_NOTES_KEY, JSON.stringify(merged))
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
    return normalizeWorkspaces(JSON.parse(raw))
  } catch {
    return []
  }
}

export async function saveWorkspaces(workspaces: Workspace[]): Promise<void> {
  await chromeSet(WORKSPACES_KEY, JSON.stringify(workspaces))
}

export async function getCurrentWorkspaceId(): Promise<string | null> {
  return await chromeGet(CURRENT_WORKSPACE_KEY)
}

export async function setCurrentWorkspaceId(id: string): Promise<void> {
  await chromeSet(CURRENT_WORKSPACE_KEY, id)
}

export async function loadWorkspaceData(workspaceId: string): Promise<WorkspaceData> {
  const raw = await chromeGet(WORKSPACE_DATA_PREFIX + workspaceId)
  if (!raw) return { groups: [] }
  try {
    const parsed: unknown = JSON.parse(raw)
    return { groups: isRecord(parsed) ? normalizeGroups(parsed.groups) : [] }
  } catch {
    return { groups: [] }
  }
}

export async function saveWorkspaceData(workspaceId: string, data: WorkspaceData): Promise<void> {
  await chromeSet(WORKSPACE_DATA_PREFIX + workspaceId, JSON.stringify(data))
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
}
