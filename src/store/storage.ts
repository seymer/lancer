import type { AppData, NavGroup, NoteItem, QuickLink, QuickLinksMode, ReadLaterData, SidebarWidgetId } from '../types'
import type { LocaleCode } from '../i18n'
import { detectBrowserLocale } from '../i18n'

const DATA_KEY = 'lancer_data'
const NOTES_KEY = 'lancer_notes'
const QUICK_LINKS_KEY = 'lancer_quick_links'
const READ_LATER_KEY = 'lancer_read_later'

const DEFAULT_SETTINGS = {
  searchEngine: 'https://www.google.com/search?q=',
  faviconSource: 'google_s2' as const,
  theme: 'dark' as const,
  gridBg: true,
  cardSize: 'm' as const,
  iconStyle: 'line' as const,
  language: 'auto' as const,
  openLinkIn: 'newTab' as const,
  clockVisible: true,
  clockFormat: 'auto' as const,
  sidebarOrder: ['clock', 'readLater', 'note', 'countdown', 'bookmarkPick', 'worldClock', 'dailyWisdom'] as SidebarWidgetId[],
  sidebarHidden: ['worldClock', 'dailyWisdom'] as SidebarWidgetId[],
  worldClocks: [
    { id: 'london', label: 'London', timezone: 'Europe/London' },
    { id: 'tokyo', label: 'Tokyo', timezone: 'Asia/Tokyo' },
    { id: 'newyork', label: 'New York', timezone: 'America/New_York' },
    { id: 'paris', label: 'Paris', timezone: 'Europe/Paris' },
  ],
  worldClockViewMode: 'grid' as const,
  countdowns: [],
  countdownViewMode: 'grid' as const,
}

export function genId(prefix = 'i'): string {
  return prefix + '_' + Math.random().toString(36).slice(2, 10)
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
      name: '我的导航',
      items: [
        { name: 'Google', url: 'https://www.google.com', desc: '搜索', icon: 'ri-google-line', color: '#4f9cf9' },
        { name: '百度', url: 'https://www.baidu.com', desc: '搜索', icon: 'ri-baidu-line', color: '#3385ff' },
        { name: 'GitHub', url: 'https://github.com', desc: '代码托管', icon: 'ri-github-line', color: '#7c6af7' },
        { name: '哔哩哔哩', url: 'https://www.bilibili.com', desc: '视频', icon: 'ri-bilibili-line', color: '#00a1d6' },
        { name: '微博', url: 'https://weibo.com', desc: '社交', icon: 'ri-weibo-line', color: '#e6162d' },
        { name: 'MDN', url: 'https://developer.mozilla.org', desc: 'Web 文档', icon: 'ri-markdown-line', color: '#3ecf8e' },
        { name: 'Notion', url: 'https://www.notion.so', desc: '笔记与协作', icon: 'ri-notion-line', color: '#000' },
      ],
    },
    {
      name: 'AI 对话',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI 对话', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic 对话', icon: 'ri-robot-2-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-google-line', color: '#4285f4' },
        { name: 'Kimi', url: 'https://kimi.moonshot.cn', desc: '月之暗面', icon: 'ri-chat-3-line', color: '#6366f1' },
      ],
    },
    {
      name: 'AI 工具',
      items: [
        { name: 'Cursor', url: 'https://cursor.sh', desc: 'AI 编程', icon: 'ri-code-line', color: '#000' },
        { name: 'Perplexity', url: 'https://www.perplexity.ai', desc: 'AI 搜索', icon: 'ri-search-line', color: '#20808d' },
        { name: 'Midjourney', url: 'https://www.midjourney.com', desc: 'AI 绘画', icon: 'ri-image-line', color: '#000' },
        { name: 'Suno', url: 'https://suno.ai', desc: 'AI 音乐', icon: 'ri-music-line', color: '#ff6b6b' },
      ],
    },
    {
      name: '开发 / 内网',
      items: [
        { name: '内网 Wiki', url: 'http://wiki.local', desc: '团队文档', icon: 'ri-notion-line', color: '#0052cc' },
        { name: 'Jenkins', url: 'http://jenkins.local', desc: 'CI/CD', icon: 'ri-github-line', color: '#e24329' },
        { name: 'GitLab', url: 'https://gitlab.com', desc: '私有仓库', icon: 'ri-gitlab-line', color: '#f56565' },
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
      name: '我的導航',
      items: [
        { name: 'Google', url: 'https://www.google.com', desc: '搜尋', icon: 'ri-google-line', color: '#4f9cf9' },
        { name: 'GitHub', url: 'https://github.com', desc: '程式碼託管', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'YouTube', url: 'https://www.youtube.com', desc: '影片', icon: 'ri-youtube-line', color: '#f56565' },
        { name: 'PTT', url: 'https://www.ptt.cc', desc: '論壇', icon: 'ri-chat-3-line', color: '#333' },
        { name: 'MDN', url: 'https://developer.mozilla.org', desc: 'Web 文件', icon: 'ri-markdown-line', color: '#3ecf8e' },
        { name: 'Notion', url: 'https://www.notion.so', desc: '筆記與協作', icon: 'ri-notion-line', color: '#000' },
      ],
    },
    {
      name: 'AI 對話',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI 對話', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic 對話', icon: 'ri-robot-2-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-google-line', color: '#4285f4' },
        { name: 'Kimi', url: 'https://kimi.moonshot.cn', desc: '月之暗面', icon: 'ri-chat-3-line', color: '#6366f1' },
      ],
    },
    {
      name: 'AI 工具',
      items: [
        { name: 'Cursor', url: 'https://cursor.sh', desc: 'AI 編程', icon: 'ri-code-line', color: '#000' },
        { name: 'Perplexity', url: 'https://www.perplexity.ai', desc: 'AI 搜尋', icon: 'ri-search-line', color: '#20808d' },
        { name: 'Midjourney', url: 'https://www.midjourney.com', desc: 'AI 繪畫', icon: 'ri-image-line', color: '#000' },
        { name: 'Suno', url: 'https://suno.ai', desc: 'AI 音樂', icon: 'ri-music-line', color: '#ff6b6b' },
      ],
    },
    {
      name: '開發 / 內網',
      items: [
        { name: '內網 Wiki', url: 'http://wiki.local', desc: '團隊文件', icon: 'ri-notion-line', color: '#0052cc' },
        { name: 'GitLab', url: 'https://gitlab.com', desc: '私有倉庫', icon: 'ri-gitlab-line', color: '#f56565' },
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
      name: 'My Links',
      items: [
        { name: 'Google', url: 'https://www.google.com', desc: 'Search', icon: 'ri-google-line', color: '#4f9cf9' },
        { name: 'GitHub', url: 'https://github.com', desc: 'Code hosting', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'YouTube', url: 'https://www.youtube.com', desc: 'Video', icon: 'ri-youtube-line', color: '#f56565' },
        { name: 'Reddit', url: 'https://www.reddit.com', desc: 'Community', icon: 'ri-reddit-line', color: '#ff4500' },
        { name: 'Gmail', url: 'https://mail.google.com', desc: 'Email', icon: 'ri-mail-line', color: '#ea4335' },
        { name: 'MDN', url: 'https://developer.mozilla.org', desc: 'Web docs', icon: 'ri-markdown-line', color: '#3ecf8e' },
        { name: 'Stack Overflow', url: 'https://stackoverflow.com', desc: 'Q&A', icon: 'ri-codepen-line', color: '#f5a623' },
        { name: 'Notion', url: 'https://www.notion.so', desc: 'Notes & wiki', icon: 'ri-notion-line', color: '#000' },
      ],
    },
    {
      name: 'AI Chat',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI chat', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic chat', icon: 'ri-robot-2-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-google-line', color: '#4285f4' },
        { name: 'Kimi', url: 'https://kimi.moonshot.cn', desc: 'Moonshot AI', icon: 'ri-chat-3-line', color: '#6366f1' },
      ],
    },
    {
      name: 'AI Tools',
      items: [
        { name: 'Cursor', url: 'https://cursor.sh', desc: 'AI coding', icon: 'ri-code-line', color: '#000' },
        { name: 'Perplexity', url: 'https://www.perplexity.ai', desc: 'AI search', icon: 'ri-search-line', color: '#20808d' },
        { name: 'Midjourney', url: 'https://www.midjourney.com', desc: 'AI art', icon: 'ri-image-line', color: '#000' },
        { name: 'Suno', url: 'https://suno.ai', desc: 'AI music', icon: 'ri-music-line', color: '#ff6b6b' },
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
      name: 'マイリンク',
      items: [
        { name: 'Google', url: 'https://www.google.com', desc: '検索', icon: 'ri-google-line', color: '#4f9cf9' },
        { name: 'Yahoo! JAPAN', url: 'https://www.yahoo.co.jp', desc: '検索・ポータル', icon: 'ri-window-line', color: '#ff0033' },
        { name: 'GitHub', url: 'https://github.com', desc: 'コードホスティング', icon: 'ri-github-line', color: '#7c6af7' },
        { name: 'YouTube', url: 'https://www.youtube.com', desc: '動画', icon: 'ri-youtube-line', color: '#f56565' },
        { name: 'MDN', url: 'https://developer.mozilla.org', desc: 'Web ドキュメント', icon: 'ri-markdown-line', color: '#3ecf8e' },
        { name: 'Notion', url: 'https://www.notion.so', desc: 'ノート・Wiki', icon: 'ri-notion-line', color: '#000' },
      ],
    },
    {
      name: 'AI チャット',
      items: [
        { name: 'ChatGPT', url: 'https://chat.openai.com', desc: 'OpenAI チャット', icon: 'ri-openai-line', color: '#10a37f' },
        { name: 'Claude', url: 'https://claude.ai', desc: 'Anthropic チャット', icon: 'ri-robot-2-line', color: '#d97757' },
        { name: 'Gemini', url: 'https://gemini.google.com', desc: 'Google AI', icon: 'ri-google-line', color: '#4285f4' },
        { name: 'Kimi', url: 'https://kimi.moonshot.cn', desc: 'Moonshot AI', icon: 'ri-chat-3-line', color: '#6366f1' },
      ],
    },
    {
      name: 'AI ツール',
      items: [
        { name: 'Cursor', url: 'https://cursor.sh', desc: 'AI コーディング', icon: 'ri-code-line', color: '#000' },
        { name: 'Perplexity', url: 'https://www.perplexity.ai', desc: 'AI 検索', icon: 'ri-search-line', color: '#20808d' },
        { name: 'Midjourney', url: 'https://www.midjourney.com', desc: 'AI アート', icon: 'ri-image-line', color: '#000' },
        { name: 'Suno', url: 'https://suno.ai', desc: 'AI 音楽', icon: 'ri-music-line', color: '#ff6b6b' },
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

// chrome.storage.local wrapper — falls back to localStorage in dev
function chromeGet(key: string): Promise<string | null> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise(resolve => {
      chrome.storage.local.get(key, result => {
        resolve(result[key] ?? null)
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

export async function loadData(): Promise<AppData> {
  const raw = await chromeGet(DATA_KEY)
  if (!raw) return getDefaultData(detectBrowserLocale())
  try {
    const parsed = JSON.parse(raw) as Partial<AppData>
    const settings = { ...DEFAULT_SETTINGS, ...parsed.settings }
    
    return {
      ...getDefaultData(detectBrowserLocale()),
      ...parsed,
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

const DEFAULT_QUICK_LINKS: QuickLink[] = [
  { id: '1', name: 'GitHub', url: 'https://github.com', icon: 'github-fill', favorite: true },
  { id: '2', name: 'Gmail', url: 'https://mail.google.com', icon: 'mail-line', favorite: true },
  { id: '3', name: 'Calendar', url: 'https://calendar.google.com', icon: 'calendar-line', favorite: false },
  { id: '4', name: 'Drive', url: 'https://drive.google.com', icon: 'drive-line', favorite: false },
]

export function getQuickLinks(): QuickLink[] {
  const raw = localStorage.getItem(QUICK_LINKS_KEY)
  if (!raw) return DEFAULT_QUICK_LINKS
  try {
    return JSON.parse(raw)
  } catch {
    return DEFAULT_QUICK_LINKS
  }
}

export function saveQuickLinks(links: QuickLink[]): void {
  localStorage.setItem(QUICK_LINKS_KEY, JSON.stringify(links))
}

export function getQuickLinksMode(): QuickLinksMode {
  const raw = localStorage.getItem(QUICK_LINKS_MODE_KEY)
  if (raw === 'favorites' || raw === 'hidden') return raw
  return 'more'
}

export function saveQuickLinksMode(mode: QuickLinksMode): void {
  localStorage.setItem(QUICK_LINKS_MODE_KEY, mode)
}

const QUICK_LINKS_EDIT_KEY = 'lancer_quick_links_edit'

export function getQuickLinksEditMode(): boolean {
  return localStorage.getItem(QUICK_LINKS_EDIT_KEY) === '1'
}

export function saveQuickLinksEditMode(editing: boolean): void {
  localStorage.setItem(QUICK_LINKS_EDIT_KEY, editing ? '1' : '0')
}

const BOOKMARK_FOLDER_KEY = 'lancer_bookmark_folder_id'

export function getBookmarkFolderId(): string | null {
  return localStorage.getItem(BOOKMARK_FOLDER_KEY)
}

export function saveBookmarkFolderId(id: string | null): void {
  if (id) localStorage.setItem(BOOKMARK_FOLDER_KEY, id)
  else localStorage.removeItem(BOOKMARK_FOLDER_KEY)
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
