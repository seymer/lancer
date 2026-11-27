import '../../styles/remixicon.css'
import '../newtab/style.css'
import Sortable from 'sortablejs'
import { loadData, saveData, loadNotes } from '../../store/storage'
import { initLocale } from '../../i18n'
import { ClockWidget } from '../../components/ClockWidget'
import { NoteWidget } from '../../components/NoteWidget'
import { BookmarkPickWidget } from '../../components/BookmarkPickWidget'
import { DailyWisdomWidget } from '../../components/DailyWisdomWidget'
import { ReadLaterWidget } from '../../components/ReadLaterWidget'
import { WorldClockWidget } from '../../components/WorldClockWidget'
import { CountdownWidget } from '../../components/CountdownWidget'
import { ConfirmModal } from '../../components/ConfirmModal'
import { enableRoleKeyboardActivation } from '../../utils/keyboardActivation'
import { setConfirmPolicy } from '../../utils/confirmPolicy'
import type { AppData, SidebarWidgetId, NoteItem } from '../../types'

// Connect to service worker so it can detect when side panel closes
chrome.runtime.connect({ name: 'sidepanel' })

const ALL_IDS: SidebarWidgetId[] = ['clock', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater', 'worldClock', 'countdown']

let appData: AppData
let notes: NoteItem[]
let confirmModal: ConfirmModal
const widgetsEl = document.getElementById('widgets')!

interface Destroyable { mount(parent: HTMLElement): void; destroy?(): void }

/** Track if the next storage change was triggered by us, so we skip the re-render */
let selfSaving = false
async function selfSave(data: AppData): Promise<void> {
  selfSaving = true
  try {
    await saveData(data)
  } finally {
    // Reset on next microtask so the storage event handler sees the flag
    setTimeout(() => { selfSaving = false }, 0)
  }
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
    case 'note': return new NoteWidget(notes)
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
      onDelete: async (id) => {
        appData.settings.worldClocks = appData.settings.worldClocks.filter(c => c.id !== id)
        await selfSave(appData)
        remountAll()
      },
      onReorder: (clocks) => {
        appData.settings.worldClocks = clocks
        selfSave(appData).catch(() => {})
      },
      onViewModeChange: (mode) => {
        appData.settings.worldClockViewMode = mode
        selfSave(appData).catch(() => {})
      },
    })
    case 'countdown': return new CountdownWidget({
      countdowns: appData.settings.countdowns,
      viewMode: appData.settings.countdownViewMode || 'grid',
      sortMode: appData.settings.countdownSortMode || 'date',
      onDelete: async (id) => {
        appData.settings.countdowns = appData.settings.countdowns.filter(c => c.id !== id)
        await selfSave(appData)
        remountAll()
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

/** Force destroy + remount of every widget (used when something fundamental like locale changed) */
function remountAll() {
  for (const [, entry] of widgetMap) {
    entry.widget.destroy?.()
    entry.wrap.remove()
  }
  widgetMap.clear()
  currentVisibleIds = []
  syncWidgets()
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
    filter: 'input, textarea, button, a, select, [contenteditable], .toggle, .note-checkbox, .note-item, .note-del, .read-later-list, [role="button"]',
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

function applyTheme(theme: 'dark' | 'light' | 'auto') {
  if (theme === 'auto') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light')
  } else {
    document.documentElement.setAttribute('data-theme', theme)
  }
}

async function init() {
  enableRoleKeyboardActivation()
  appData = await loadData()
  setConfirmPolicy(appData.settings.confirmPolicy)
  await initLocale(appData.settings.language)
  notes = await loadNotes()
  confirmModal = new ConfirmModal()
  applyTheme(appData.settings.theme)
  syncWidgets()

  // Respond to system theme change when in auto mode
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (appData.settings.theme === 'auto') applyTheme('auto')
  })

  // Sync widget visibility when settings change from elsewhere
  chrome.storage.onChanged.addListener(async (changes) => {
    if (changes['lancer_data'] && !selfSaving) {
      appData = await loadData()
      setConfirmPolicy(appData.settings.confirmPolicy)
      applyTheme(appData.settings.theme)
      syncWidgets()
    }
    // Note widget owns its own subscription via saveNotes; we don't reload on lancer_notes.
  })
}

init()
