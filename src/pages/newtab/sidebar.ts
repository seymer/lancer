import type { AppData, SidebarWidgetId } from '../../types'
import { saveData, loadNotes } from '../../store/storage'
import { ClockWidget } from '../../components/ClockWidget'
import { NoteWidget } from '../../components/NoteWidget'
import { BookmarkPickWidget } from '../../components/BookmarkPickWidget'
import { DailyWisdomWidget } from '../../components/DailyWisdomWidget'
import { ReadLaterWidget } from '../../components/ReadLaterWidget'
import { WorldClockWidget } from '../../components/WorldClockWidget'
import { WorldClockModal } from '../../components/WorldClockModal'
import { ConfirmModal } from '../../components/ConfirmModal'
import { QuotesModal } from '../../components/QuotesModal'
import { getLocale } from '../../i18n'
import { getQuotesForEditing, getDefaultQuotesByLocale, saveQuotes } from '../../data/dailyWisdom'
import Sortable from 'sortablejs'

const ALL_IDS: SidebarWidgetId[] = ['clock', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater', 'worldClock']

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
let worldClockModal: WorldClockModal
let notes: import('../../types').NoteItem[]
let activeWidgets: Destroyable[] = []

export function getHiddenWidgetIds(appData: AppData): SidebarWidgetId[] {
  const hidden = new Set<SidebarWidgetId>(appData.settings.sidebarHidden ?? [])
  if (!appData.settings.clockVisible) hidden.add('clock')
  return ALL_IDS.filter(id => hidden.has(id))
}

function createWidget(id: SidebarWidgetId): { mount(parent: HTMLElement): void; destroy?(): void } {
  switch (id) {
    case 'clock': return new ClockWidget(() => deps.getAppData().settings)
    case 'note': return new NoteWidget(notes)
    case 'bookmarkPick': return new BookmarkPickWidget()
    case 'dailyWisdom': return new DailyWisdomWidget({ onManage: () => quotesModal.open(getQuotesForEditing(getLocale())) })
    case 'readLater': return new ReadLaterWidget({
      getOpenLinkIn: () => deps.getAppData().settings.openLinkIn,
      confirm: (opts) => deps.confirmModal.open(opts),
      onToast: deps.showToast,
    })
    case 'worldClock': return new WorldClockWidget({
      clocks: deps.getAppData().settings.worldClocks,
      onManage: () => worldClockModal.open(deps.getAppData().settings.worldClocks),
      onReorder: (clocks) => {
        const appData = deps.getAppData()
        appData.settings.worldClocks = clocks
        saveData(appData).catch(() => { })
      }
    })
  }
}

export async function mountSidebarWidgets(): Promise<void> {
  notes = await loadNotes()
  const appData = deps.getAppData()
  for (const w of activeWidgets) w.destroy?.()
  activeWidgets = []
  if (sidebarSortable) { sidebarSortable.destroy(); sidebarSortable = null }
  sidebarEl.innerHTML = ''

  const saved = appData.settings.sidebarOrder ?? ALL_IDS
  const inOrder = saved.filter(id => ALL_IDS.includes(id))
  const missing = ALL_IDS.filter(id => !inOrder.includes(id))
  const hidden = new Set<SidebarWidgetId>(getHiddenWidgetIds(appData))
  const normalized = [...inOrder, ...missing].filter(id => !hidden.has(id))

  const mainEl = document.querySelector('.main')
  if (mainEl) mainEl.classList.toggle('sidebar-empty', normalized.length === 0)

  for (const id of normalized) {
    const wrap = document.createElement('div')
    wrap.className = 'sidebar-widget-wrap'
    wrap.dataset.widgetId = id
    const widget = createWidget(id)
    widget.mount(wrap)
    activeWidgets.push(widget)
    sidebarEl.appendChild(wrap)
  }

  sidebarSortable = Sortable.create(sidebarEl, {
    draggable: '.sidebar-widget-wrap',
    group: { name: 'sidebar-widgets', pull: false, put: false },
    forceFallback: true,
    animation: 200,
    filter: 'input, textarea, button, a, select, [contenteditable], .toggle, .note-checkbox, .note-item, .note-del, [role="button"]',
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

  worldClockModal = new WorldClockModal({
    onSave: (clocks) => {
      const appData = deps.getAppData()
      appData.settings.worldClocks = clocks
      saveData(appData).then(() => mountSidebarWidgets())
    },
    confirm: (opts) => deps.confirmModal.open(opts),
  })

  mountSidebarWidgets()
  return quotesModal
}
