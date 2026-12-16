import type { AppData, AppSettings, NavItem, FaviconSource, NavGroup, Workspace, WorkspaceData, NoteFolder, NoteItem, QuickLink, QuickLinksMode, CalendarNote, ReadLaterData, ReadLaterGroup } from '../../types'
import {
  BACKUP_VERSION_RE,
  IMPORT_LIMITS,
  VALID_FAVICON_SOURCES,
  cleanString,
  normalizeFaviconDomain,
  normalizeHttpUrl,
  normalizeNavItemUrl,
  normalizeVersion,
  safeIconName,
} from '../../validation'
import {
  genId,
  getWorkspaces, saveWorkspaces, getCurrentWorkspaceId, setCurrentWorkspaceId,
  loadWorkspaceData, saveWorkspaceData,
  loadNotes, saveNotes,
  loadNoteFolders, saveNoteFolders,
  getReadLaterData, saveReadLaterData,
  getCalendarNotes, saveCalendarNotes,
  getQuickLinks, saveQuickLinks, getQuickLinksMode, saveQuickLinksMode,
  normalizeAppSettings, normalizeCalendarNotes, normalizeNoteFolders, normalizeNotes,
  normalizeQuickLinks, normalizeReadLaterData,
} from '../../store/storage'
import { t } from '../../i18n'
import { ImportModeModal } from '../../components/ImportModeModal'

/**
 * Settings from a backup are normalized with the same rules as stored data.
 * `syncEnabled` is device-local and is never taken from a backup.
 */
export function sanitizeSettings(raw: Partial<AppSettings>, defaults: AppSettings): AppSettings {
  const normalized = normalizeAppSettings(raw ?? {}, defaults)
  return { ...normalized, syncEnabled: defaults.syncEnabled }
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
    id: cleanString(raw.id, IMPORT_LIMITS.id) || genId(),
    name: cleanString(raw.name, IMPORT_LIMITS.name) ?? '',
    url: normalizeNavItemUrl(raw.url),
    desc: cleanString(raw.desc, IMPORT_LIMITS.text) ?? '',
    icon: sanitizeIcon(raw.icon),
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    faviconSource: VALID_FAVICON_SOURCES.includes(raw.faviconSource as FaviconSource) ? raw.faviconSource as FaviconSource : undefined,
    faviconDomain: normalizeFaviconDomain(raw.faviconDomain),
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
  noteFolders?: NoteFolder[]
  readLater: ReadLaterData
  calendarNotes: CalendarNote[]
  quickLinks: QuickLink[]
  quickLinksMode: QuickLinksMode
}

function sanitizeGroup(g: Partial<NavGroup>, index: number): NavGroup {
  return {
    id: cleanString(g.id, IMPORT_LIMITS.id) || `g_${Date.now()}_${index}`,
    name: cleanString(g.name, IMPORT_LIMITS.name) ?? '',
    collapsed: g.collapsed === true,
    order: typeof g.order === 'number' && Number.isFinite(g.order) ? g.order : index,
    items: Array.isArray(g.items) ? g.items.slice(0, IMPORT_LIMITS.groupItems).map(sanitizeItem) : [],
  }
}

/** Notes are capped in count and length by the shared storage normalizer. */
function sanitizeNotes(raw: unknown): NoteItem[] {
  return normalizeNotes(raw)
}

function sanitizeNoteFolders(raw: unknown): NoteFolder[] {
  return normalizeNoteFolders(raw)
}

/**
 * Imported Read Later links must be absolute http(s) URLs: they can later be
 * handed to the transfer helpers that create nav cards/bookmarks.
 */
export function sanitizeReadLater(raw: unknown): ReadLaterData {
  const normalized = normalizeReadLaterData(raw)
  const ungrouped = normalized.ungrouped
    .map(item => ({ ...item, url: normalizeHttpUrl(item.url) ?? '' }))
    .filter(item => !!item.url)
  const groups = normalized.groups.map(group => ({
    ...group,
    items: group.items
      .map(item => ({ ...item, url: normalizeHttpUrl(item.url) ?? '' }))
      .filter(item => !!item.url),
  }))
  return { ungrouped, groups }
}

function sanitizeCalendarNotes(raw: unknown): CalendarNote[] {
  return normalizeCalendarNotes(raw)
}

function sanitizeQuickLinks(raw: unknown): QuickLink[] {
  return (normalizeQuickLinks(raw) ?? []).map(link => ({
    ...link,
    id: link.id.slice(0, IMPORT_LIMITS.id),
    name: link.name.slice(0, IMPORT_LIMITS.name),
    url: normalizeNavItemUrl(link.url),
    icon: safeIconName(link.icon),
    favorite: link.favorite === true,
  }))
}

function sanitizeWorkspaces(raw: unknown): Workspace[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, IMPORT_LIMITS.workspaces)
    .filter(w => w && typeof w === 'object' && typeof w.id === 'string' && typeof w.name === 'string')
    .map(w => ({
      id: w.id.slice(0, IMPORT_LIMITS.id),
      name: w.name.slice(0, IMPORT_LIMITS.name),
      ...(typeof w.icon === 'string' ? { icon: w.icon.slice(0, IMPORT_LIMITS.label) } : {}),
      createdAt: typeof w.createdAt === 'number' && Number.isFinite(w.createdAt) ? w.createdAt : Date.now(),
    }))
}

export async function exportData(deps: DataIODeps): Promise<void> {
  const appData = deps.getAppData()
  const [workspaces, currentWorkspaceId, notes, noteFolders, readLater, calendarNotes, quickLinks, quickLinksMode] = await Promise.all([
    getWorkspaces(), getCurrentWorkspaceId(), loadNotes(), loadNoteFolders(), getReadLaterData(),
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
    noteFolders,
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

export async function importFullBackup(b: BackupV2, mode: 'overwrite' | 'merge', deps: DataIODeps): Promise<void> {
  if (!b.appData || typeof b.appData !== 'object' || !Array.isArray(b.appData.groups)) throw new Error('Invalid backup')
  const current = deps.getAppData()
  // Reject malformed schema versions rather than persisting them.
  const version = normalizeVersion(b.appData.version, current.version)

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
  const importedNoteFolders = sanitizeNoteFolders(b.noteFolders)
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
    : mergeGroups(current.groups, b.appData.groups.slice(0, IMPORT_LIMITS.groups).map((g, i) => sanitizeGroup(g, i)))

  if (mode === 'overwrite') {
    deps.setAppData({ version, settings, groups: newGroups })
    await saveWorkspaces(workspaces)
    if (currentWorkspaceId) await setCurrentWorkspaceId(currentWorkspaceId)
    for (const ws of workspaces) await saveWorkspaceData(ws.id, workspaceData[ws.id])
    await saveNotes(importedNotes)
    await saveNoteFolders(importedNoteFolders)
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
    await saveNoteFolders(mergeById(await loadNoteFolders(), importedNoteFolders))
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
      const imported: unknown = JSON.parse(text)
      if (!imported || typeof imported !== 'object') throw new Error('Invalid backup')
      const version = (imported as { version?: unknown }).version
      if (!BACKUP_VERSION_RE.test(String(version)) || Number(version) !== 2) throw new Error('Invalid backup version')
      await importFullBackup(imported as BackupV2, mode, deps)
      deps.onDataChanged()
      deps.showToast(t('toastImported'))
    } catch {
      deps.showToast(t('toastImportFailed'))
    }
  })
  input.click()
}
