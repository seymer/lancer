import type { AppData, AppSettings, NavItem, FaviconSource, CardSize, RemixIconStyle, LanguageSetting, OpenLinkIn, ClockFormat, SidebarWidgetId, NavGroup, Workspace, WorkspaceData, NoteItem, QuickLink, QuickLinksMode, CalendarNote, ReadLaterData, ReadLaterGroup } from '../../types'
import {
  genId,
  getWorkspaces, saveWorkspaces, getCurrentWorkspaceId, setCurrentWorkspaceId,
  loadWorkspaceData, saveWorkspaceData,
  loadNotes, saveNotes,
  getReadLaterData, saveReadLaterData,
  getCalendarNotes, saveCalendarNotes,
  getQuickLinks, saveQuickLinks, getQuickLinksMode, saveQuickLinksMode,
} from '../../store/storage'
import { t } from '../../i18n'
import { ImportModeModal } from '../../components/ImportModeModal'

const VALID_FAVICON_SOURCES: FaviconSource[] = ['iconhorse', 'google_s2', 'google_www', 'favicon_is', 'favicon_im']
const VALID_CARD_SIZES: CardSize[] = ['s', 'm', 'l']
const VALID_ICON_STYLES: RemixIconStyle[] = ['line', 'fill']
const VALID_LANGUAGES: LanguageSetting[] = ['auto', 'zh-CN', 'zh-TW', 'en', 'ja']
const VALID_OPEN_LINK: OpenLinkIn[] = ['newTab', 'currentTab']
const VALID_CLOCK_FORMATS: ClockFormat[] = ['auto', '12h', '24h']
const VALID_THEMES = ['dark', 'light', 'auto'] as const
const VALID_WIDGET_IDS: SidebarWidgetId[] = ['clock', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater', 'worldClock', 'countdown']

/** Allowlist of known safe search engine URL prefixes */
const VALID_SEARCH_ENGINES = [
  'https://www.google.com/search?q=',
  'https://www.bing.com/search?q=',
  'https://duckduckgo.com/?q=',
  'https://kagi.com/search?q=',
  'https://yandex.com/search/?text=',
  'https://www.baidu.com/s?wd=',
]

function sanitizeSettings(raw: Partial<AppSettings>, defaults: AppSettings): AppSettings {
  return {
    searchEngine: typeof raw.searchEngine === 'string' && VALID_SEARCH_ENGINES.includes(raw.searchEngine) ? raw.searchEngine : defaults.searchEngine,
    theme: VALID_THEMES.includes(raw.theme as 'dark' | 'light' | 'auto') ? raw.theme as 'dark' | 'light' | 'auto' : defaults.theme,
    gridBg: typeof raw.gridBg === 'boolean' ? raw.gridBg : defaults.gridBg,
    cardSize: VALID_CARD_SIZES.includes(raw.cardSize as CardSize) ? raw.cardSize as CardSize : defaults.cardSize,
    iconStyle: VALID_ICON_STYLES.includes(raw.iconStyle as RemixIconStyle) ? raw.iconStyle as RemixIconStyle : defaults.iconStyle,
    language: VALID_LANGUAGES.includes(raw.language as LanguageSetting) ? raw.language as LanguageSetting : defaults.language,
    openLinkIn: VALID_OPEN_LINK.includes(raw.openLinkIn as OpenLinkIn) ? raw.openLinkIn as OpenLinkIn : defaults.openLinkIn,
    syncEnabled: typeof raw.syncEnabled === 'boolean' ? raw.syncEnabled : defaults.syncEnabled,
    notificationsEnabled: typeof raw.notificationsEnabled === 'boolean' ? raw.notificationsEnabled : defaults.notificationsEnabled,
    clockVisible: typeof raw.clockVisible === 'boolean' ? raw.clockVisible : defaults.clockVisible,
    clockFormat: VALID_CLOCK_FORMATS.includes(raw.clockFormat as ClockFormat) ? raw.clockFormat as ClockFormat : defaults.clockFormat,
    sidebarOrder: Array.isArray(raw.sidebarOrder) ? raw.sidebarOrder.filter((id): id is SidebarWidgetId => VALID_WIDGET_IDS.includes(id as SidebarWidgetId)) : defaults.sidebarOrder,
    sidebarHidden: Array.isArray(raw.sidebarHidden) ? raw.sidebarHidden.filter((id): id is SidebarWidgetId => VALID_WIDGET_IDS.includes(id as SidebarWidgetId)) : defaults.sidebarHidden,
    worldClocks: Array.isArray(raw.worldClocks) ? raw.worldClocks.filter(c => c && typeof c === 'object' && typeof c.id === 'string' && typeof c.label === 'string' && typeof c.timezone === 'string') : defaults.worldClocks,
    worldClockViewMode: raw.worldClockViewMode === 'list' || raw.worldClockViewMode === 'grid' ? raw.worldClockViewMode : defaults.worldClockViewMode,
    countdowns: Array.isArray(raw.countdowns) ? raw.countdowns.filter(c => c && typeof c === 'object' && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.date === 'string') : defaults.countdowns,
    countdownViewMode: raw.countdownViewMode === 'list' || raw.countdownViewMode === 'grid' ? raw.countdownViewMode : defaults.countdownViewMode,
    countdownSortMode: raw.countdownSortMode === 'manual' || raw.countdownSortMode === 'date' ? raw.countdownSortMode : defaults.countdownSortMode,
  }
}

const SAFE_UPLOAD_PREFIX = ['data:image/', 'blob:']

const SAFE_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/
const SAFE_REMIX_RE = /^ri-[a-z0-9-]+$/

function sanitizeIcon(raw: unknown): NavItem['icon'] {
  const fallback = { type: 'remix' as const, value: 'ri-link-line', color: '#4f9cf9' }
  if (!raw || typeof raw !== 'object') return fallback
  const obj = raw as Record<string, unknown>
  const type = obj.type as string
  const value = typeof obj.value === 'string' ? obj.value : ''
  const color = typeof obj.color === 'string' && SAFE_COLOR_RE.test(obj.color as string) ? obj.color as string : '#4f9cf9'

  if (type === 'upload') {
    if (!SAFE_UPLOAD_PREFIX.some(p => value.startsWith(p))) return fallback
    // Reject SVG (can contain embedded JavaScript)
    if (value.toLowerCase().includes('svg')) return fallback
    // Enforce 500KB max to prevent storage exhaustion
    if (value.length > 500_000) return fallback
    return { type: 'upload', value, color }
  }
  if (type === 'remix') {
    const safeValue = SAFE_REMIX_RE.test(value) ? value : fallback.value
    return { type: 'remix', value: safeValue, color }
  }
  if (type === 'auto' || type === 'text') {
    return { type, value: value.slice(0, 4), color }
  }
  return fallback
}

function sanitizeItem(raw: Partial<NavItem>): NavItem {
  return {
    id: raw.id && typeof raw.id === 'string' ? raw.id : genId(),
    name: typeof raw.name === 'string' ? raw.name : '',
    url: typeof raw.url === 'string' ? raw.url : '',
    desc: typeof raw.desc === 'string' ? raw.desc : '',
    icon: sanitizeIcon(raw.icon),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    faviconSource: VALID_FAVICON_SOURCES.includes(raw.faviconSource as FaviconSource) ? raw.faviconSource as FaviconSource : undefined,
    faviconDomain: typeof raw.faviconDomain === 'string' && raw.faviconDomain.trim() ? raw.faviconDomain.trim() : undefined,
  }
}

export interface DataIODeps {
  getAppData: () => AppData
  setAppData: (data: AppData) => void
  importModeModal: ImportModeModal
  showToast: (msg: string) => void
  onDataChanged: () => void
  saveCurrentWorkspace: () => Promise<void>
}

/** Full backup format (version 2). Version 1 was appData only. */
interface BackupV2 {
  version: 2
  appData: AppData
  workspaces: Workspace[]
  currentWorkspaceId: string | null
  workspaceData: Record<string, WorkspaceData>
  notes: NoteItem[]
  readLater: ReadLaterData
  calendarNotes: CalendarNote[]
  quickLinks: QuickLink[]
  quickLinksMode: QuickLinksMode
}

function sanitizeGroup(g: Partial<NavGroup>, index: number): NavGroup {
  return {
    id: typeof g.id === 'string' && g.id ? g.id : `g_${Date.now()}_${index}`,
    name: typeof g.name === 'string' ? g.name : '',
    collapsed: typeof g.collapsed === 'boolean' ? g.collapsed : false,
    order: typeof g.order === 'number' ? g.order : index,
    items: Array.isArray(g.items) ? g.items.map(sanitizeItem) : [],
  }
}

function sanitizeNotes(raw: unknown): NoteItem[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(n => n && typeof n === 'object' && typeof n.id === 'string' && typeof n.text === 'string')
    .map(n => ({
      id: n.id,
      text: n.text.slice(0, 2000),
      done: n.done === true,
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
    }))
}

function sanitizeReadLater(raw: unknown): ReadLaterData {
  const empty: ReadLaterData = { ungrouped: [], groups: [] }
  if (!raw || typeof raw !== 'object') return empty
  const o = raw as Partial<ReadLaterData>
  const ungrouped = Array.isArray(o.ungrouped)
    ? o.ungrouped.filter(x => x && typeof x.id === 'string' && typeof x.url === 'string' && typeof x.title === 'string')
      .map(x => ({ id: x.id, url: x.url, title: x.title, addedAt: typeof x.addedAt === 'number' ? x.addedAt : 0 }))
    : []
  const groups = Array.isArray(o.groups)
    ? o.groups.filter(g => g && typeof g.id === 'string' && Array.isArray(g.items)).map(g => ({
      id: g.id,
      name: typeof g.name === 'string' ? g.name : undefined,
      addedAt: typeof g.addedAt === 'number' ? g.addedAt : 0,
      items: g.items
        .filter(it => it && typeof it.id === 'string' && typeof it.url === 'string' && typeof it.title === 'string')
        .map(it => ({ id: it.id, url: it.url, title: it.title })),
    }))
    : []
  return { ungrouped, groups }
}

function sanitizeCalendarNotes(raw: unknown): CalendarNote[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(n => n && typeof n === 'object' && typeof n.id === 'string'
      && typeof n.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.date) && typeof n.text === 'string')
    .map(n => ({
      id: n.id,
      date: n.date,
      text: n.text.slice(0, 500),
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
      ...(Array.isArray(n.remindDays)
        ? { remindDays: (n.remindDays as unknown[]).filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 365).slice(0, 8) }
        : {}),
      ...(n.recurring === 'weekly' || n.recurring === 'monthly' || n.recurring === 'yearly'
        ? { recurring: n.recurring as CalendarNote['recurring'] } : {}),
    }))
}

function sanitizeQuickLinks(raw: unknown): QuickLink[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(l => l && typeof l === 'object' && typeof l.id === 'string' && typeof l.name === 'string' && typeof l.url === 'string')
    .map(l => ({
      id: l.id,
      name: l.name.slice(0, 200),
      url: l.url.slice(0, 2000),
      icon: typeof l.icon === 'string' ? l.icon : 'link-line',
      favorite: l.favorite === true,
    }))
}

function sanitizeWorkspaces(raw: unknown): Workspace[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(w => w && typeof w === 'object' && typeof w.id === 'string' && typeof w.name === 'string')
    .map(w => ({
      id: w.id,
      name: w.name.slice(0, 100),
      ...(typeof w.icon === 'string' ? { icon: w.icon.slice(0, 100) } : {}),
      createdAt: typeof w.createdAt === 'number' ? w.createdAt : Date.now(),
    }))
}

export async function exportData(deps: DataIODeps): Promise<void> {
  const appData = deps.getAppData()
  const [workspaces, currentWorkspaceId, notes, readLater, calendarNotes, quickLinks, quickLinksMode] = await Promise.all([
    getWorkspaces(), getCurrentWorkspaceId(), loadNotes(), getReadLaterData(),
    getCalendarNotes(), getQuickLinks(), getQuickLinksMode(),
  ])
  const workspaceData: Record<string, WorkspaceData> = {}
  for (const ws of workspaces) workspaceData[ws.id] = await loadWorkspaceData(ws.id)

  const backup: BackupV2 = {
    version: 2,
    appData,
    workspaces,
    currentWorkspaceId,
    workspaceData,
    notes,
    readLater,
    calendarNotes,
    quickLinks,
    quickLinksMode,
  }
  const json = JSON.stringify(backup, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `lancer-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  deps.showToast(t('toastExported'))
}

async function importFullBackup(b: BackupV2, mode: 'overwrite' | 'merge', deps: DataIODeps): Promise<void> {
  if (!b.appData || typeof b.appData !== 'object' || !Array.isArray(b.appData.groups)) throw new Error('Invalid backup')
  const current = deps.getAppData()

  // Settings: overwrite with imported (sanitized), merge keeps current.
  const settings = mode === 'overwrite'
    ? sanitizeSettings(b.appData.settings ?? {}, current.settings)
    : current.settings

  const workspaces = sanitizeWorkspaces(b.workspaces)
  const wsDataRaw = b.workspaceData && typeof b.workspaceData === 'object' ? b.workspaceData : {}
  const workspaceData: Record<string, WorkspaceData> = {}
  for (const ws of workspaces) {
    const raw = wsDataRaw[ws.id]
    const groups = raw && Array.isArray(raw.groups) ? raw.groups.map((g, i) => sanitizeGroup(g, i)) : []
    workspaceData[ws.id] = { groups: mode === 'overwrite' ? groups : mergeGroups([], groups) }
  }

  const currentWorkspaceId = mode === 'overwrite'
    ? (typeof b.currentWorkspaceId === 'string' && workspaces.some(w => w.id === b.currentWorkspaceId)
      ? b.currentWorkspaceId
      : (workspaces[0]?.id ?? null))
    : (await getCurrentWorkspaceId())

  const importedNotes = sanitizeNotes(b.notes)
  const importedReadLater = sanitizeReadLater(b.readLater)
  const importedCalendarNotes = sanitizeCalendarNotes(b.calendarNotes)
  const importedQuickLinks = sanitizeQuickLinks(b.quickLinks)
  const importedQuickLinksMode: QuickLinksMode = b.quickLinksMode === 'favorites' || b.quickLinksMode === 'hidden'
    ? b.quickLinksMode : 'more'

  // Current workspace groups: for overwrite use that workspace's data; for
  // merge combine into current groups.
  const currentGroups = workspaceData[currentWorkspaceId ?? '']?.groups ?? []
  const newGroups = mode === 'overwrite'
    ? currentGroups
    : mergeGroups(current.groups, b.appData.groups.map((g, i) => sanitizeGroup(g, i)))

  if (mode === 'overwrite') {
    deps.setAppData({ version: b.appData.version ?? current.version, settings, groups: newGroups })
    await saveWorkspaces(workspaces)
    if (currentWorkspaceId) await setCurrentWorkspaceId(currentWorkspaceId)
    for (const ws of workspaces) await saveWorkspaceData(ws.id, workspaceData[ws.id])
    await saveNotes(importedNotes)
    await saveReadLaterData(importedReadLater)
    await saveCalendarNotes(importedCalendarNotes)
    await saveQuickLinks(importedQuickLinks)
    await saveQuickLinksMode(importedQuickLinksMode)
    await deps.saveCurrentWorkspace()
  } else {
    deps.setAppData({ ...current, groups: newGroups })
    // Merge other workspaces by id.
    const existingWs = await getWorkspaces()
    const byId = new Map(existingWs.map(w => [w.id, w]))
    for (const ws of workspaces) if (!byId.has(ws.id)) byId.set(ws.id, ws)
    await saveWorkspaces([...byId.values()])
    for (const ws of workspaces) {
      // The current workspace is written by saveCurrentWorkspace() below using
      // appData.groups (which holds the merged result) — avoid writing it twice
      // with a different value.
      if (ws.id === currentWorkspaceId) continue
      const base = await loadWorkspaceData(ws.id)
      await saveWorkspaceData(ws.id, { groups: mergeGroups(base.groups, workspaceData[ws.id].groups) })
    }
    await saveNotes(mergeById(await loadNotes(), importedNotes))
    const rl = await getReadLaterData()
    await saveReadLaterData({
      ungrouped: mergeById(rl.ungrouped, importedReadLater.ungrouped),
      groups: mergeGroupsByName(rl.groups, importedReadLater.groups),
    })
    await saveCalendarNotes(mergeById(await getCalendarNotes(), importedCalendarNotes))
    await saveQuickLinks(mergeById(await getQuickLinks(), importedQuickLinks))
    await deps.saveCurrentWorkspace()
  }
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const result = [...current]
  const ids = new Set(result.map(x => x.id))
  for (const item of incoming) {
    if (!ids.has(item.id)) { result.push(item); ids.add(item.id) }
  }
  return result
}

function mergeGroups(current: NavGroup[], incoming: NavGroup[]): NavGroup[] {
  const result = current.map(g => ({ ...g, items: [...g.items] }))
  for (const g of incoming) {
    const existing = result.find(x => x.name === g.name)
    if (existing) {
      const ids = new Set(existing.items.map(x => x.id))
      for (const it of g.items) if (!ids.has(it.id)) { existing.items.push(it); ids.add(it.id) }
    } else {
      result.push({ ...g, items: [...g.items] })
    }
  }
  return result
}

function mergeGroupsByName(current: ReadLaterGroup[], incoming: ReadLaterGroup[]): ReadLaterGroup[] {
  const result = current.map(g => ({ ...g, items: [...g.items] }))
  for (const g of incoming) {
    const existing = result.find(x => (x.name ?? '') === (g.name ?? ''))
    if (existing) {
      const ids = new Set(existing.items.map(x => x.id))
      for (const it of g.items) if (!ids.has(it.id)) { existing.items.push(it); ids.add(it.id) }
    } else {
      result.push({ ...g, items: [...g.items] })
    }
  }
  return result
}

/** Legacy v1 backup: appData only (current workspace groups + settings). */
async function importLegacyBackup(imported: Partial<AppData>, mode: 'overwrite' | 'merge', deps: DataIODeps): Promise<void> {
  if (!Array.isArray(imported.groups)) throw new Error('Invalid format')
  const appData = deps.getAppData()
  let newData: AppData
  if (mode === 'overwrite') {
    newData = {
      version: imported.version ?? appData.version,
      settings: sanitizeSettings(imported.settings ?? {}, appData.settings),
      groups: imported.groups.map((g, i) => sanitizeGroup(g, i)),
    }
  } else {
    newData = { ...appData, groups: mergeGroups(appData.groups, imported.groups.map((g, i) => sanitizeGroup(g, i))) }
  }
  deps.setAppData(newData)
  await deps.saveCurrentWorkspace()
}

export async function importData(deps: DataIODeps): Promise<void> {
  const mode = await deps.importModeModal.open()
  if (mode === null) return

  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    const text = await file.text()
    // Guard against oversized imports (20MB limit — full backups include all workspaces)
    if (text.length > 20_000_000) {
      deps.showToast(t('toastImportFailed'))
      return
    }
    try {
      const imported = JSON.parse(text)
      if (!imported || typeof imported !== 'object') throw new Error('Invalid format')
      if (imported.version === 2) {
        await importFullBackup(imported as BackupV2, mode, deps)
      } else {
        await importLegacyBackup(imported as Partial<AppData>, mode, deps)
      }
      deps.onDataChanged()
      deps.showToast(t('toastImported'))
    } catch {
      deps.showToast(t('toastImportFailed'))
    }
  })
  input.click()
}
