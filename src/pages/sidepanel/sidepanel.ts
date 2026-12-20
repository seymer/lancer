import '../../styles/remixicon.css'
import '../newtab/style.css'
import Sortable from 'sortablejs'
import { loadData, saveData, loadNotes, subscribeDataStorage, subscribeNotesStorage } from '../../store/storage'
import { initLocale, t } from '../../i18n'
import { ClockWidget } from '../../components/ClockWidget'
import { NoteWidget } from '../../components/NoteWidget'
import { BookmarkPickWidget } from '../../components/BookmarkPickWidget'
import { DailyWisdomWidget } from '../../components/DailyWisdomWidget'
import { ReadLaterWidget } from '../../components/ReadLaterWidget'
import { WorldClockWidget } from '../../components/WorldClockWidget'
import { CountdownWidget } from '../../components/CountdownWidget'
import { CityPickerModal } from '../../components/CityPickerModal'
import { WorldClockModal } from '../../components/WorldClockModal'
import { CountdownModal } from '../../components/CountdownModal'
import { ConfirmModal } from '../../components/ConfirmModal'
import { enableRoleKeyboardActivation } from '../../utils/keyboardActivation'
import { showUndoToast } from '../../utils/toast'
import { restoreCountdownItem, splitExpiredCountdowns } from '../../utils/countdown'
import { setConfirmPolicy } from '../../utils/confirmPolicy'
import type { AppData, SidebarWidgetId, NoteItem, TimezoneConfig } from '../../types'
import { createThemeScheduler, resolveTheme } from '../../utils/theme'

// Connect to service worker so it can detect when side panel closes
chrome.runtime.connect({ name: 'sidepanel' })

const ALL_IDS: SidebarWidgetId[] = ['clock', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater', 'worldClock', 'countdown']

let appData: AppData
let notes: NoteItem[]
let confirmModal: ConfirmModal
let cityPickerModal: CityPickerModal
let worldClockModal: WorldClockModal
let countdownModal: CountdownModal
let toastTimer: ReturnType<typeof setTimeout> | null = null
const widgetsEl = document.getElementById('widgets')!

/** Simple status feedback (note restored, save failed) without an Undo action. */
function showPlainToast(message: string): void {
  const toast = document.getElementById('toastEl')
  if (!toast) return
  toast.textContent = message
  toast.classList.remove('has-action')
  toast.classList.add('show')
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2200)
}

interface Destroyable { mount(parent: HTMLElement): void; destroy?(): void }

/** storage.ts serializes writes and suppresses our own change events. */
async function selfSave(data: AppData): Promise<void> {
  await saveData(data)
}

function getVisibleIds(): SidebarWidgetId[] {
  const saved = appData.settings.sidebarOrder ?? ALL_IDS
  const inOrder = saved.filter(id => ALL_IDS.includes(id))
  const missing = ALL_IDS.filter(id => !inOrder.includes(id))
  const hidden = new Set<SidebarWidgetId>(appData.settings.sidebarHidden ?? [])
  if (!appData.settings.clockVisible) hidden.add('clock')
  return [...inOrder, ...missing].filter(id => !hidden.has(id))
}

function createWidget(id: SidebarWidgetId): Destroyable {
  switch (id) {
    case 'clock': return new ClockWidget(() => appData.settings)
    case 'note': return new NoteWidget(notes, {
      confirm: (opts) => confirmModal.open(opts),
      onToast: showPlainToast,
    })
    case 'bookmarkPick': return new BookmarkPickWidget()
    case 'dailyWisdom': return new DailyWisdomWidget()
    case 'readLater': return new ReadLaterWidget({
      getOpenLinkIn: () => appData.settings.openLinkIn,
      confirm: (opts) => confirmModal.open(opts),
      onToast: () => {},
    })
    case 'worldClock': return new WorldClockWidget({
      clocks: appData.settings.worldClocks,
      viewMode: appData.settings.worldClockViewMode || 'grid',
      getIconStyle: () => appData.settings.iconStyle,
      onAdd: () => cityPickerModal.open(),
      onManage: () => worldClockModal.open(),
      onViewModeChange: (mode) => {
        appData.settings.worldClockViewMode = mode
        selfSave(appData).catch(() => {})
      },
    })
    case 'countdown': return new CountdownWidget({
      countdowns: appData.settings.countdowns,
      viewMode: appData.settings.countdownViewMode || 'grid',
      sortMode: appData.settings.countdownSortMode || 'date',
      onAdd: () => countdownModal.open(),
      onEdit: (item) => countdownModal.open(item),
      onDelete: async (id) => {
        const index = appData.settings.countdowns.findIndex(c => c.id === id)
        if (index < 0) return
        const deleted = appData.settings.countdowns[index]
        appData.settings.countdowns = appData.settings.countdowns.filter(c => c.id !== id)
        await selfSave(appData)
        refreshCountdownWidget()
        showUndoToast(`${deleted.name} ✓`, async () => {
          appData.settings.countdowns = restoreCountdownItem(appData.settings.countdowns, deleted, index)
          await selfSave(appData)
          refreshCountdownWidget()
        })
      },
      onClearExpired: async () => {
        const { active, expired } = splitExpiredCountdowns(appData.settings.countdowns)
        if (expired.length === 0) return
        const ok = await confirmModal.open({
          title: t('countdownClearExpired'),
          message: t(
            expired.length === 1 ? 'countdownClearExpiredConfirmOne' : 'countdownClearExpiredConfirm',
            { count: expired.length },
          ),
          danger: true,
          essential: true,
        })
        if (!ok) return
        const snapshot = [...appData.settings.countdowns]
        appData.settings.countdowns = active
        await selfSave(appData)
        refreshCountdownWidget()
        const message = t('countdownClearExpired') + ` ✓`
        showUndoToast(message, async () => {
          let restored = appData.settings.countdowns
          for (const item of [...expired].reverse()) {
            restored = restoreCountdownItem(restored, item, snapshot.findIndex(c => c.id === item.id))
          }
          appData.settings.countdowns = restored
          await selfSave(appData)
          refreshCountdownWidget()
        })
      },
      onViewModeChange: (mode) => {
        appData.settings.countdownViewMode = mode
        selfSave(appData).catch(() => {})
      },
      onSortModeChange: (mode) => {
        appData.settings.countdownSortMode = mode
        selfSave(appData).catch(() => {})
      },
      onReorder: (countdowns) => {
        appData.settings.countdowns = countdowns
        selfSave(appData).catch(() => {})
      },
    })
  }
}

let currentVisibleIds: SidebarWidgetId[] = []
const widgetMap = new Map<SidebarWidgetId, { wrap: HTMLElement; widget: Destroyable }>()
let sortable: Sortable | null = null

/** Redraw a single widget in place so the panel keeps its scroll position. */
function refreshWorldClockWidget(): void {
  const widget = widgetMap.get('worldClock')?.widget
  if (widget instanceof WorldClockWidget) {
    widget.refresh(appData.settings.worldClocks, appData.settings.worldClockViewMode)
  }
}

function refreshCountdownWidget(): void {
  const widget = widgetMap.get('countdown')?.widget
  if (widget instanceof CountdownWidget) {
    widget.refresh(
      appData.settings.countdowns,
      appData.settings.countdownViewMode,
      appData.settings.countdownSortMode,
    )
  }
}

function refreshMountedWidgets(): void {
  refreshCountdownWidget()
  refreshWorldClockWidget()
}

/** Diff-based render: only mount/unmount widgets that changed visibility, reorder DOM */
function syncWidgets() {
  const nextIds = getVisibleIds()
  const prevSet = new Set(currentVisibleIds)
  const nextSet = new Set(nextIds)

  // Remove widgets no longer visible
  for (const id of currentVisibleIds) {
    if (!nextSet.has(id)) {
      const entry = widgetMap.get(id)
      if (entry) {
        entry.widget.destroy?.()
        entry.wrap.remove()
        widgetMap.delete(id)
      }
    }
  }

  // Add new widgets
  for (const id of nextIds) {
    if (!prevSet.has(id)) {
      const wrap = document.createElement('div')
      wrap.className = 'sidebar-widget-wrap'
      wrap.dataset.widgetId = id
      const widget = createWidget(id)
      widget.mount(wrap)
      widgetMap.set(id, { wrap, widget })
    }
  }

  // Reorder DOM to match nextIds
  for (const id of nextIds) {
    const entry = widgetMap.get(id)
    if (entry) widgetsEl.appendChild(entry.wrap)
  }

  currentVisibleIds = nextIds

  // Recreate sortable
  if (sortable) { sortable.destroy(); sortable = null }
  sortable = Sortable.create(widgetsEl, {
    draggable: '.sidebar-widget-wrap',
    forceFallback: true,
    fallbackTolerance: 6,
    animation: 200,
    filter: 'input, textarea, button, a, select, [contenteditable], .toggle, .note-item, .note-del, .read-later-list, [role="button"]',
    preventOnFilter: false,
    ghostClass: 'sidebar-sortable-ghost',
    chosenClass: 'sidebar-sortable-chosen',
    dragClass: 'sidebar-sortable-drag',
    onEnd() {
      const wraps = widgetsEl.querySelectorAll<HTMLElement>('.sidebar-widget-wrap')
      const visibleOrder = Array.from(wraps).map(el => el.dataset.widgetId as SidebarWidgetId)
      const hidden = appData.settings.sidebarOrder.filter(id => !visibleOrder.includes(id))
      appData.settings.sidebarOrder = [...visibleOrder, ...hidden]
      currentVisibleIds = visibleOrder
      selfSave(appData).catch(() => {})
    },
  })
}

const themeScheduler = createThemeScheduler(() => {
  if (appData?.settings.theme === 'schedule') applyTheme()
})

function applyTheme() {
  const settings = appData.settings
  const resolved = resolveTheme(settings.theme, {
    systemDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
    darkStart: settings.themeDarkStart,
    darkEnd: settings.themeDarkEnd,
  })
  document.documentElement.setAttribute('data-theme', resolved)
  try { localStorage.setItem('lancer:theme', resolved) } catch { /* private mode */ }
  themeScheduler.update(settings.theme, settings.themeDarkStart, settings.themeDarkEnd)
}

function createCountdownModal(): void {
  countdownModal?.destroy()
  countdownModal = new CountdownModal({
    onSave: async (item) => {
      const index = appData.settings.countdowns.findIndex(c => c.id === item.id)
      if (index >= 0) appData.settings.countdowns[index] = item
      else appData.settings.countdowns.push(item)
      await selfSave(appData)
      refreshCountdownWidget()
    },
  })
}

/** Widget headers bake translated text in at build time, so remount on language change. */
function remountWidgetsForLocale(): void {
  const scrollY = window.scrollY
  for (const [id, entry] of widgetMap) {
    entry.widget.destroy?.()
    entry.wrap.remove()
    widgetMap.delete(id)
  }
  currentVisibleIds = []
  syncWidgets()
  window.scrollTo(0, scrollY)
}

async function init() {
  enableRoleKeyboardActivation()
  appData = await loadData()
  setConfirmPolicy(appData.settings.confirmPolicy)
  await initLocale(appData.settings.language)
  notes = await loadNotes()
  confirmModal = new ConfirmModal()

  const toast = document.createElement('div')
  toast.id = 'toastEl'
  toast.className = 'toast'
  toast.setAttribute('role', 'status')
  toast.setAttribute('aria-live', 'polite')
  document.body.appendChild(toast)
  document.addEventListener('lancer:undo-toast', (event) => {
    const { message, undo } = (event as CustomEvent<{ message: string; undo: () => void | Promise<void> }>).detail
    const text = document.createElement('span')
    text.textContent = message
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'toast-undo'
    button.textContent = t('undo')
    button.addEventListener('click', () => {
      toast.classList.remove('show')
      void undo()
    })
    toast.replaceChildren(text, button)
    toast.classList.add('show', 'has-action')
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.classList.remove('show'), 5000)
  })

  const addWorldClock = async (config: TimezoneConfig) => {
    if (appData.settings.worldClocks.some(c => c.label === config.label)) return
    appData.settings.worldClocks.push(config)
    await selfSave(appData)
    refreshWorldClockWidget()
  }
  const saveWorldClocks = async (clocks: TimezoneConfig[]) => {
    appData.settings.worldClocks = clocks
    await selfSave(appData)
    refreshWorldClockWidget()
  }

  cityPickerModal = new CityPickerModal({
    onAdd: addWorldClock,
    getClocks: () => appData.settings.worldClocks,
  })

  worldClockModal = new WorldClockModal({
    getClocks: () => appData.settings.worldClocks,
    onReorder: saveWorldClocks,
    onAdd: addWorldClock,
    onDelete: async (id) => {
      await saveWorldClocks(appData.settings.worldClocks.filter(c => c.id !== id))
    },
    onRestore: async (clock, index) => {
      const clocks = [...appData.settings.worldClocks]
      clocks.splice(Math.min(index, clocks.length), 0, clock)
      await saveWorldClocks(clocks)
    },
  })

  createCountdownModal()

  applyTheme()
  syncWidgets()

  // Respond to system theme change when in auto mode
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (appData.settings.theme === 'auto') applyTheme()
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && appData.settings.theme === 'schedule') applyTheme()
  })

  // Sync widget visibility when settings change from elsewhere
  // storage.ts filters out our own writes; only react to changes from other pages.
  subscribeDataStorage(() => {
    void loadData().then(async data => {
      const langChanged = appData.settings.language !== data.settings.language
      appData = data
      setConfirmPolicy(appData.settings.confirmPolicy)
      applyTheme()
      if (langChanged) {
        await initLocale(appData.settings.language)
        createCountdownModal()
        remountWidgetsForLocale()
        return
      }
      syncWidgets()
      refreshMountedWidgets()
    })
  })
  // Keep the snapshot fresh while the note widget is hidden, so showing it
  // later does not mount stale data. The mounted widget has its own subscription.
  subscribeNotesStorage(() => { void loadNotes().then(data => { notes = data }) })
}

init()
