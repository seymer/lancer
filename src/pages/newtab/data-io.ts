import type { AppData, AppSettings, NavItem, FaviconSource, CardSize, RemixIconStyle, LanguageSetting, OpenLinkIn, ClockFormat, SidebarWidgetId } from '../../types'
import { genId } from '../../store/storage'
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

export async function exportData(deps: DataIODeps): Promise<void> {
  const json = JSON.stringify(deps.getAppData(), null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `lancer-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  deps.showToast(t('toastExported'))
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
    // Guard against oversized imports (5MB limit)
    if (text.length > 5_000_000) {
      deps.showToast(t('toastImportFailed'))
      return
    }
    try {
      const imported = JSON.parse(text) as Partial<AppData>
      if (!imported.groups || !Array.isArray(imported.groups)) throw new Error('Invalid format')
      const appData = deps.getAppData()

      let newData: AppData
      if (mode === 'overwrite') {
        newData = {
          version: imported.version ?? appData.version,
          settings: sanitizeSettings(imported.settings ?? {}, appData.settings),
          groups: imported.groups.map(g => ({
            id: g.id ?? `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: g.name ?? '',
            collapsed: g.collapsed ?? false,
            order: g.order ?? 0,
            items: Array.isArray(g.items) ? g.items.map(sanitizeItem) : [],
          })),
        }
      } else {
        const mergedGroups = [...appData.groups]
        for (const g of imported.groups) {
          const name = g.name ?? ''
          const existing = mergedGroups.find(x => x.name === name)
          const items = Array.isArray(g.items) ? g.items.map(sanitizeItem) : []
          if (existing) {
            const existingIds = new Set(existing.items.map(x => x.id))
            for (const it of items) {
              if (!existingIds.has(it.id)) {
                existing.items.push(it)
                existingIds.add(it.id)
              }
            }
          } else {
            mergedGroups.push({
              id: g.id ?? `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name,
              collapsed: g.collapsed ?? false,
              order: g.order ?? mergedGroups.length,
              items: [...items],
            })
          }
        }
        newData = { ...appData, groups: mergedGroups }
      }

      deps.setAppData(newData)
      await deps.saveCurrentWorkspace()
      deps.onDataChanged()
      deps.showToast(t('toastImported'))
    } catch {
      deps.showToast(t('toastImportFailed'))
    }
  })
  input.click()
}
