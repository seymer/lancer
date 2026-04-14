import type { AppData, NavGroup, NoteItem, QuickLink, QuickLinksMode, ReadLaterData, SidebarWidgetId, Workspace, WorkspaceData } from '../types'
import type { LocaleCode } from '../i18n'
import { detectBrowserLocale } from '../i18n'

const DATA_KEY = 'lancer_data'
const NOTES_KEY = 'lancer_notes'
const QUICK_LINKS_KEY = 'lancer_quick_links'
const READ_LATER_KEY = 'lancer_read_later'
const WORKSPACES_KEY = 'lancer_workspaces'
const CURRENT_WORKSPACE_KEY = 'lancer_current_workspace'
const WORKSPACE_DATA_PREFIX = 'lancer_workspace_'

const DEFAULT_SETTINGS = {
  searchEngine: 'https://www.google.com/search?q=',
  theme: 'dark' as const,
  gridBg: true,
  cardSize: 'm' as const,
  iconStyle: 'line' as const,
  language: 'auto' as const,
  openLinkIn: 'newTab' as const,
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

function getDefaultData(locale: LocaleCode): AppData {
  const templates = DEFAULT_GROUPS_BY_LOCALE[locale] ?? DEFAULT_GROUPS_BY_LOCALE['en']
  const groups: NavGroup[] = templates.map((t, i) => buildGroup('g_' + i, i, t))
  return {
    version: '1.0.0',
    settings: { ...DEFAULT_SETTINGS },
    groups,
  }
}

/** Preset (read-only): default nav groups for a locale. Used for first-load and "restore from preset". */
export function getPresetGroups(locale: LocaleCode): NavGroup[] {
  return getDefaultData(locale).groups
}

// Chrome storage wrapper - local only (no sync to avoid 100KB limit issues)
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

export async function isFirstRun(): Promise<boolean> {
  const raw = await chromeGet(FIRST_RUN_KEY)
  return raw !== 'done'
}

export async function markFirstRunComplete(): Promise<void> {
  await chromeSet(FIRST_RUN_KEY, 'done')
}

export async function loadData(): Promise<AppData> {
  const raw = await chromeGet(DATA_KEY)
  if (!raw) return getDefaultData(detectBrowserLocale())
  try {
    const parsed = JSON.parse(raw) as Partial<AppData>
    const settings = { ...DEFAULT_SETTINGS, ...parsed.settings }
    
    return {
      version: parsed.version ?? '1.0.0',
      groups: parsed.groups ?? [],
      settings,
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
    return JSON.parse(raw) as NoteItem[]
  } catch {
    return []
  }
}

export async function saveNotes(notes: NoteItem[]): Promise<void> {
  await chromeSet(NOTES_KEY, JSON.stringify(notes))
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
  try { return JSON.parse(raw) } catch { return DEFAULT_QUICK_LINKS }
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

export async function getReadLaterData(): Promise<ReadLaterData> {
  const raw = await chromeGet(READ_LATER_KEY)
  if (!raw) return { ...DEFAULT_READ_LATER, ungrouped: [], groups: [] }
  try {
    const parsed = JSON.parse(raw) as ReadLaterData
    return {
      ungrouped: Array.isArray(parsed.ungrouped) ? parsed.ungrouped : [],
      groups: Array.isArray(parsed.groups) ? parsed.groups : [],
    }
  } catch {
    return { ...DEFAULT_READ_LATER, ungrouped: [], groups: [] }
  }
}

export async function saveReadLaterData(data: ReadLaterData): Promise<void> {
  await chromeSet(READ_LATER_KEY, JSON.stringify(data))
}

/** Subscribe to read-later storage changes (e.g. from popup). Returns unsubscribe function. */
export function subscribeReadLaterStorage(callback: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { }
  const handler = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName === 'local' && (changes as Record<string, unknown>)[READ_LATER_KEY]) callback()
  }
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}

// ============ Workspace Management ============

export async function getWorkspaces(): Promise<Workspace[]> {
  const raw = await chromeGet(WORKSPACES_KEY)
  if (!raw) return []
  try {
    return JSON.parse(raw) as Workspace[]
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
    const parsed = JSON.parse(raw) as WorkspaceData
    return { groups: parsed.groups ?? [] }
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
