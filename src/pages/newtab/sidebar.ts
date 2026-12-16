import type { AppData, SidebarWidgetId } from '../../types'
import { saveData, loadNotes } from '../../store/storage'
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
import { QuotesModal } from '../../components/QuotesModal'
import { t, getLocale } from '../../i18n'
import { getQuotesForEditing, getDefaultQuotesByLocale, saveQuotes } from '../../data/dailyWisdom'
import Sortable from 'sortablejs'
import { showUndoToast } from '../../utils/toast'
import { restoreCountdownItem, splitExpiredCountdowns } from '../../utils/countdown'

const ALL_IDS: SidebarWidgetId[] = ['clock', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater', 'worldClock', 'countdown']

export interface SidebarDeps {
  getAppData: () => AppData
  confirmModal: ConfirmModal
  showToast: (msg: string) => void
}

interface Destroyable { destroy?(): void }

let sidebarSortable: Sortable | null = null
let sidebarEl: HTMLElement
let deps: SidebarDeps
let quotesModal: QuotesModal
let cityPickerModal: CityPickerModal
let worldClockModal: WorldClockModal
let countdownModal: CountdownModal
let notes: import('../../types').NoteItem[]

export function getHiddenWidgetIds(appData: AppData): SidebarWidgetId[] {
  const hidden = new Set<SidebarWidgetId>(appData.settings.sidebarHidden ?? [])
  if (!appData.settings.clockVisible) hidden.add('clock')
  return ALL_IDS.filter(id => hidden.has(id))
}

function createWidget(id: SidebarWidgetId): { mount(parent: HTMLElement): void; destroy?(): void } {
  switch (id) {
    case 'clock': return new ClockWidget(() => deps.getAppData().settings)
    case 'note': return new NoteWidget(notes, {
      confirm: (opts) => deps.confirmModal.open(opts),
      onToast: deps.showToast,
    })
    case 'bookmarkPick': return new BookmarkPickWidget()
    case 'dailyWisdom': return new DailyWisdomWidget({ onManage: () => quotesModal.open(getQuotesForEditing(getLocale())) })
    case 'readLater': return new ReadLaterWidget({
      getOpenLinkIn: () => deps.getAppData().settings.openLinkIn,
      confirm: (opts) => deps.confirmModal.open(opts),
      onToast: deps.showToast,
    })
    case 'worldClock': return new WorldClockWidget({
      clocks: deps.getAppData().settings.worldClocks,
      viewMode: deps.getAppData().settings.worldClockViewMode || 'grid',
      getIconStyle: () => deps.getAppData().settings.iconStyle,
      onAdd: () => cityPickerModal.open(),
      onManage: () => worldClockModal.open(),
      onViewModeChange: (mode) => {
        const appData = deps.getAppData()
        appData.settings.worldClockViewMode = mode
        saveData(appData).catch(() => { })
      }
    })
    case 'countdown': return new CountdownWidget({
      countdowns: deps.getAppData().settings.countdowns,
      viewMode: deps.getAppData().settings.countdownViewMode || 'grid',
      sortMode: deps.getAppData().settings.countdownSortMode || 'date',
      onAdd: () => countdownModal.open(),
      onEdit: (item) => countdownModal.open(item),
      onDelete: async (id) => {
        const appData = deps.getAppData()
        const index = appData.settings.countdowns.findIndex(c => c.id === id)
        if (index < 0) return
        const deleted = appData.settings.countdowns[index]
        appData.settings.countdowns = appData.settings.countdowns.filter(c => c.id !== id)
        await saveData(appData)
        refreshCountdownWidget()
        showUndoToast(`${deleted.name} ✓`, async () => {
          const current = deps.getAppData()
          current.settings.countdowns = restoreCountdownItem(current.settings.countdowns, deleted, index)
          await saveData(current)
          refreshCountdownWidget()
        })
      },
      onClearExpired: async () => {
        const appData = deps.getAppData()
        const { active, expired } = splitExpiredCountdowns(appData.settings.countdowns)
        if (expired.length === 0) return

        const ok = await deps.confirmModal.open({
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
        await saveData(appData)
        refreshCountdownWidget()
        const message = t('countdownClearExpired') + ` ✓`
        deps.showToast(message)
        showUndoToast(message, async () => {
          const current = deps.getAppData()
          let restored = current.settings.countdowns
          // Reverse order keeps the original positions when several items are reinserted.
          for (const item of [...expired].reverse()) {
            restored = restoreCountdownItem(restored, item, snapshot.findIndex(c => c.id === item.id))
          }
          current.settings.countdowns = restored
          await saveData(current)
          refreshCountdownWidget()
        })
      },
      onViewModeChange: (mode) => {
        const appData = deps.getAppData()
        appData.settings.countdownViewMode = mode
        saveData(appData).catch(() => { })
      },
      onSortModeChange: (mode) => {
        const appData = deps.getAppData()
        appData.settings.countdownSortMode = mode
        saveData(appData).catch(() => { })
      },
      onReorder: (countdowns) => {
        const appData = deps.getAppData()
        appData.settings.countdowns = countdowns
        saveData(appData).catch(() => { })
      }
    })
  }
}

/** Track current visible widget IDs for diff */
let currentVisibleIds: SidebarWidgetId[] = []
/** Map widget ID → { wrapper element, widget instance } */
let widgetMap = new Map<SidebarWidgetId, { wrap: HTMLElement; widget: Destroyable }>()

/** Redraw only the countdown widget after its shared data changes. */
function refreshCountdownWidget(): void {
  const widget = widgetMap.get('countdown')?.widget
  if (widget instanceof CountdownWidget) {
    const settings = deps.getAppData().settings
    widget.refresh(settings.countdowns, settings.countdownViewMode, settings.countdownSortMode)
  }
}

/** Redraw only the world-clock widget after its shared data changes. */
function refreshWorldClockWidget(): void {
  const widget = widgetMap.get('worldClock')?.widget
  if (widget instanceof WorldClockWidget) {
    const settings = deps.getAppData().settings
    widget.refresh(settings.worldClocks, settings.worldClockViewMode)
  }
}

/** Sync all mounted data-bearing widgets after a storage change from another page. */
export function refreshMountedWidgets(): void {
  refreshCountdownWidget()
  refreshWorldClockWidget()
}

/** Destroy all widgets and remount (used for locale change) */
export async function remountAllWidgets(): Promise<void> {
  // Removing every widget briefly collapses the page, which otherwise clamps
  // the scroll position back to the top. Remember it and put it back afterwards.
  const scrollX = window.scrollX
  const scrollY = window.scrollY
  for (const [, entry] of widgetMap) {
    entry.widget.destroy?.()
    entry.wrap.remove()
  }
  widgetMap.clear()
  currentVisibleIds = []
  await mountSidebarWidgets()
  window.scrollTo(scrollX, scrollY)
}

export async function mountSidebarWidgets(): Promise<void> {
  notes = await loadNotes()
  const appData = deps.getAppData()

  const saved = appData.settings.sidebarOrder ?? ALL_IDS
  const inOrder = saved.filter(id => ALL_IDS.includes(id))
  const missing = ALL_IDS.filter(id => !inOrder.includes(id))
  const hidden = new Set<SidebarWidgetId>(getHiddenWidgetIds(appData))
  const nextIds = [...inOrder, ...missing].filter(id => !hidden.has(id))

  const mainEl = document.querySelector('.main')
  if (mainEl) mainEl.classList.toggle('sidebar-empty', nextIds.length === 0)

  // Diff: find removed and added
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

  // Add new widgets and reorder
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
    if (entry) sidebarEl.appendChild(entry.wrap)
  }

  currentVisibleIds = nextIds

  // Recreate sortable (lightweight, just event bindings)
  if (sidebarSortable) { sidebarSortable.destroy(); sidebarSortable = null }
  sidebarSortable = Sortable.create(sidebarEl, {
    draggable: '.sidebar-widget-wrap',
    group: { name: 'sidebar-widgets', pull: false, put: false },
    forceFallback: true,
    fallbackTolerance: 6,
    animation: 200,
    filter: 'input, textarea, button, a, select, [contenteditable], .toggle, .note-item, .note-del, .read-later-list, [role="button"]',
    preventOnFilter: false,
    ghostClass: 'sidebar-sortable-ghost',
    chosenClass: 'sidebar-sortable-chosen',
    dragClass: 'sidebar-sortable-drag',
    onStart() { document.documentElement.classList.add('is-dragging') },
    onEnd() {
      document.documentElement.classList.remove('is-dragging')
      const wraps = sidebarEl.querySelectorAll<HTMLElement>('.sidebar-widget-wrap')
      const visibleOrder = Array.from(wraps).map(el => el.dataset.widgetId as SidebarWidgetId)
      const appData = deps.getAppData()
      const hidden = appData.settings.sidebarOrder.filter(id => !visibleOrder.includes(id))
      appData.settings.sidebarOrder = [...visibleOrder, ...hidden]
      currentVisibleIds = visibleOrder
      saveData(appData).catch(() => { /* storage write failed silently */ })
    },
  })
}

export async function initSidebar(el: HTMLElement, d: SidebarDeps): Promise<QuotesModal> {
  sidebarEl = el
  deps = d
  notes = await loadNotes()

  quotesModal = new QuotesModal({
    onSave: (quotes) => {
      saveQuotes(quotes)
      mountSidebarWidgets()
    },
    getDefaultQuotes: () => getDefaultQuotesByLocale(getLocale()),
    confirm: (opts) => deps.confirmModal.open(opts),
  })

  const addWorldClock = async (config: import('../../types').TimezoneConfig) => {
    const appData = deps.getAppData()
    // 检查城市名是否已存在（而不是时区，因为同一时区可能有多个城市）
    if (appData.settings.worldClocks.some(c => c.label === config.label)) return
    appData.settings.worldClocks.push(config)
    await saveData(appData)
    refreshWorldClockWidget()
  }
  const saveWorldClocks = async (clocks: import('../../types').TimezoneConfig[]) => {
    const appData = deps.getAppData()
    appData.settings.worldClocks = clocks
    await saveData(appData)
    refreshWorldClockWidget()
  }

  cityPickerModal = new CityPickerModal({
    onAdd: addWorldClock,
    getClocks: () => deps.getAppData().settings.worldClocks,
  })

  worldClockModal = new WorldClockModal({
    getClocks: () => deps.getAppData().settings.worldClocks,
    onReorder: saveWorldClocks,
    onAdd: addWorldClock,
    onDelete: async (id) => {
      await saveWorldClocks(deps.getAppData().settings.worldClocks.filter(c => c.id !== id))
    },
    onRestore: async (clock, index) => {
      const clocks = [...deps.getAppData().settings.worldClocks]
      clocks.splice(Math.min(index, clocks.length), 0, clock)
      await saveWorldClocks(clocks)
    },
  })

  createCountdownModal()

  mountSidebarWidgets()
  return quotesModal
}

function createCountdownModal(): void {
  countdownModal?.destroy()
  countdownModal = new CountdownModal({
    onSave: async (item) => {
      const appData = deps.getAppData()
      const index = appData.settings.countdowns.findIndex(c => c.id === item.id)
      if (index >= 0) {
        appData.settings.countdowns[index] = item
      } else {
        appData.settings.countdowns.push(item)
      }
      await saveData(appData)
      refreshCountdownWidget()
    },
  })
}

/** Rebuild modal labels baked in at construction time after a locale switch. */
export function refreshSidebarLocale(): void {
  createCountdownModal()
}
