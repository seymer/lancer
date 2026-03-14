import type { AppData, NoteItem, QuickLink, QuickLinksMode, ReadLaterData } from '../types'

const DATA_KEY = 'lancer_data'
const NOTES_KEY = 'lancer_notes'
const QUICK_LINKS_KEY = 'lancer_quick_links'
const READ_LATER_KEY = 'lancer_read_later'

const DEFAULT_SETTINGS = {
  searchEngine: 'https://www.google.com/search?q=',
  faviconProxy: 'https://favicon.im',
  faviconSource: 'google_s2' as const,
  theme: 'dark' as const,
  gridBg: true,
  cardSize: 'm' as const,
  iconStyle: 'line' as const,
  language: 'auto' as const,
  openLinkIn: 'newTab' as const,
  clockVisible: true,
  clockFormat: 'auto' as const,
}

export function genId(): string {
  return 'i_' + Math.random().toString(36).slice(2, 10)
}

const DEFAULT_DATA: AppData = {
  version: '1.0.0',
  settings: DEFAULT_SETTINGS,
  groups: [
    {
      id: 'g_default',
      name: '我的导航',
      collapsed: false,
      order: 0,
      items: [
        { id: genId(), name: 'Google', url: 'https://www.google.com', desc: '搜索', icon: { type: 'remix', value: 'ri-google-line', color: '#4f9cf9' }, createdAt: 1700000000000 },
        { id: genId(), name: 'GitHub', url: 'https://github.com', desc: '代码托管', icon: { type: 'remix', value: 'ri-github-line', color: '#7c6af7' }, createdAt: 1700000001000 },
        { id: genId(), name: 'YouTube', url: 'https://www.youtube.com', desc: '视频', icon: { type: 'remix', value: 'ri-youtube-line', color: '#f56565' }, createdAt: 1700000001100 },
        { id: genId(), name: '百度', url: 'https://www.baidu.com', desc: '搜索', icon: { type: 'remix', value: 'ri-baidu-line', color: '#3385ff' }, createdAt: 1700000001200 },
        { id: genId(), name: 'MDN', url: 'https://developer.mozilla.org', desc: 'Web 文档', icon: { type: 'remix', value: 'ri-markdown-line', color: '#3ecf8e' }, createdAt: 1700000002000 },
        { id: genId(), name: 'Stack Overflow', url: 'https://stackoverflow.com', desc: '技术问答', icon: { type: 'remix', value: 'ri-codepen-line', color: '#f5a623' }, createdAt: 1700000003000 },
        { id: genId(), name: 'Notion', url: 'https://www.notion.so', desc: '笔记与协作', icon: { type: 'remix', value: 'ri-notion-line', color: '#000' }, createdAt: 1700000003100 },
        { id: genId(), name: 'Figma', url: 'https://www.figma.com', desc: '设计', icon: { type: 'remix', value: 'ri-figma-line', color: '#a259ff' }, createdAt: 1700000003200 },
      ],
    },
    {
      id: 'g_dev',
      name: '开发 / 内网',
      collapsed: false,
      order: 1,
      items: [
        { id: genId(), name: '内网 Wiki', url: 'http://wiki.local', desc: '团队文档', icon: { type: 'remix', value: 'ri-notion-line', color: '#0052cc' }, createdAt: 1700000004000 },
        { id: genId(), name: 'Jenkins', url: 'http://jenkins.local', desc: 'CI/CD', icon: { type: 'remix', value: 'ri-github-line', color: '#e24329' }, createdAt: 1700000005000 },
        { id: genId(), name: 'GitLab', url: 'https://gitlab.com', desc: '私有仓库', icon: { type: 'remix', value: 'ri-gitlab-line', color: '#f56565' }, createdAt: 1700000006000 },
        { id: genId(), name: 'Node.js', url: 'https://nodejs.org', desc: '运行时', icon: { type: 'remix', value: 'ri-nodejs-line', color: '#339933' }, createdAt: 1700000006100 },
        { id: genId(), name: 'Vue', url: 'https://vuejs.org', desc: '前端框架', icon: { type: 'remix', value: 'ri-html5-line', color: '#42b883' }, createdAt: 1700000006200 },
      ],
    },
    {
      id: 'g_social',
      name: '社交 / 娱乐',
      collapsed: false,
      order: 2,
      items: [
        { id: genId(), name: '哔哩哔哩', url: 'https://www.bilibili.com', desc: '视频', icon: { type: 'remix', value: 'ri-bilibili-line', color: '#00a1d6' }, createdAt: 1700000007000 },
        { id: genId(), name: '微博', url: 'https://weibo.com', desc: '社交', icon: { type: 'remix', value: 'ri-weibo-line', color: '#e6162d' }, createdAt: 1700000007100 },
        { id: genId(), name: 'Twitter', url: 'https://twitter.com', desc: '社交', icon: { type: 'remix', value: 'ri-twitter-x-line', color: '#0f1419' }, createdAt: 1700000007200 },
        { id: genId(), name: 'Telegram', url: 'https://t.me', desc: '即时通讯', icon: { type: 'remix', value: 'ri-telegram-line', color: '#0088cc' }, createdAt: 1700000007300 },
        { id: genId(), name: 'Spotify', url: 'https://open.spotify.com', desc: '音乐', icon: { type: 'remix', value: 'ri-spotify-line', color: '#1db954' }, createdAt: 1700000007400 },
      ],
    },
  ]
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

/** Return built-in sample data (used when no saved data) */
export function getDefaultData(): AppData {
  return structuredClone(DEFAULT_DATA)
}

export async function loadData(): Promise<AppData> {
  const raw = await chromeGet(DATA_KEY)
  if (!raw) return structuredClone(DEFAULT_DATA)
  try {
    const parsed = JSON.parse(raw) as Partial<AppData>
    // Merge settings with defaults to handle new keys added in future versions
    const settings = { ...DEFAULT_SETTINGS, ...parsed.settings }
    return {
      ...DEFAULT_DATA,
      ...parsed,
      settings,
    }
  } catch {
    return structuredClone(DEFAULT_DATA)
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
