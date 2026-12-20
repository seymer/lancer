import '../../styles/remixicon.css'
import { loadData, saveData, subscribeDataStorage, getPresetGroups, genId, getWorkspaces, saveWorkspaces, getCurrentWorkspaceId, setCurrentWorkspaceId, loadWorkspaceData, saveWorkspaceData, deleteWorkspaceData, migrateToWorkspaces, isFirstRun, markFirstRunComplete, getCalendarNotes, subscribeCalendarNotes, getSeenReminders, saveSeenReminders } from '../../store/storage'
import { upcomingReminderNotes } from '../../utils/reminders'
import { escAttr, escHtml } from '../../utils/escHtml'
import { initLocale, t, getLocale, resolveLocale } from '../../i18n'
import { formatCalendarMini } from '../../utils/time'
import { closeExtraNewTabs, findNewTabs } from '../../utils/tabCleanup'
import { openLinkByMode } from '../../utils/openLink'
import { setConfirmPolicy } from '../../utils/confirmPolicy'
import { showUndoToast } from '../../utils/toast'
import { filterNavItems } from '../../components/SearchBar'
import { createGroupBlock, destroyGroupSortables, refreshGroupBlock } from '../../components/GroupBlock'
import { createNavCard, closeActiveMenu } from '../../components/NavCard'
import { AddCardModal } from '../../components/AddCardModal'
import { ConfirmModal } from '../../components/ConfirmModal'
import { GroupModal } from '../../components/GroupModal'
import { ImportModeModal } from '../../components/ImportModeModal'
import { SettingsPanel } from '../../components/SettingsPanel'
import { WorkspaceSelector } from '../../components/WorkspaceSelector'
import { WorkspaceModal } from '../../components/WorkspaceModal'
import { renderQuickLinks } from '../../components/QuickLinks'
import { WorkspaceSwipeGesture } from '../../components/WorkspaceSwipeGesture'
import { initSidebar, mountSidebarWidgets, refreshMountedWidgets, refreshSidebarLocale, remountAllWidgets } from './sidebar'
import { CalendarPopover } from '../../components/CalendarPopover'
import { enableRoleKeyboardActivation } from '../../utils/keyboardActivation'
import { exportData, importData } from './data-io'
import type { AppData, AppSettings, NavItem, NavGroup, Workspace } from '../../types'
import Sortable from 'sortablejs'
import { createThemeScheduler, resolveTheme } from '../../utils/theme'

let appData: AppData
let workspaces: Workspace[] = []
let currentWorkspaceId: string = ''
let modal: AddCardModal
let confirmModal: ConfirmModal
let groupModal: GroupModal
let importModeModal: ImportModeModal
let settingsPanel: SettingsPanel
let workspaceSelector: WorkspaceSelector | null = null
let swipeGesture: WorkspaceSwipeGesture | null = null
let isInitializing = true
let sidePanelOpen = false
let dateTimer: ReturnType<typeof setTimeout> | null = null
let lastBadgeDay = new Date().toDateString()
let dupeCheckTimer: ReturnType<typeof setTimeout> | null = null
let applyingRemoteData = false

function updateSidePanelBtnIcon(open: boolean): void {
  sidePanelOpen = open
  const icon = document.querySelector('#sidePanelBtn i')
  if (!icon) return
  const style = appData?.settings.iconStyle === 'fill' ? 'fill' : 'line'
  icon.className = open ? `ri-sidebar-unfold-${style}` : `ri-sidebar-fold-${style}`
}

/**
 * Persist global settings without writing the active workspace's groups into
 * the legacy global record. storage.ts serializes the write and suppresses our
 * own change event.
 */
async function writeGlobalData(settings: AppData['settings'], base?: AppData): Promise<void> {
  const fresh = base ?? await loadData()
  // Mutate the freshly loaded object instead of spreading it: storage.ts marks
  // the merge origin as non-enumerable, and a spread would drop it.
  fresh.settings = settings
  await saveData(fresh)
}

/** Keep the mini calendar aligned to wall-clock minutes instead of boot time. */
function scheduleDateUpdate(): void {
  if (dateTimer !== null) clearTimeout(dateTimer)
  updateDateMini()
  // Relative labels in widgets (notes "Today"/"Yesterday", read-later times)
  // roll over with this tick instead of staying stale in a long-lived tab.
  document.dispatchEvent(new CustomEvent('lancer:date-tick'))
  const day = new Date().toDateString()
  if (day !== lastBadgeDay) {
    lastBadgeDay = day
    updateCalendarBadge()
  }
  const now = new Date()
  const delay = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 20
  dateTimer = setTimeout(() => {
    dateTimer = null
    scheduleDateUpdate()
  }, delay)
}

function scheduleDupeCheck(): void {
  if (dupeCheckTimer !== null) clearTimeout(dupeCheckTimer)
  dupeCheckTimer = setTimeout(() => {
    dupeCheckTimer = null
    void checkNewTabDupes()
  }, 200)
}

// ── Boot ──────────────────────────────────────────────────────────

async function init(): Promise<void> {
  // Migrate old data to workspace structure
  await migrateToWorkspaces()
  
  // Load workspaces
  workspaces = await getWorkspaces()
  
  // Check URL hash for workspace
  const hash = location.hash.slice(1) // Remove #
  const hashWorkspaceId = hash.startsWith('ws-') ? hash.slice(3) : null
  
  // Determine current workspace
  if (hashWorkspaceId && workspaces.some(w => w.id === hashWorkspaceId)) {
    currentWorkspaceId = hashWorkspaceId
  } else {
    currentWorkspaceId = await getCurrentWorkspaceId() || workspaces[0]?.id || ''
  }
  
  // Load global settings
  const loadedData = await loadData()
  appData = loadedData
  setConfirmPolicy(appData.settings.confirmPolicy)
  
  // Load current workspace data
  if (currentWorkspaceId) {
    const wsData = await loadWorkspaceData(currentWorkspaceId)
    appData.groups = wsData.groups
  }
  
  // Set URL hash to current workspace (simple approach - no history manipulation)
  if (currentWorkspaceId) {
    history.replaceState(null, '', `#ws-${currentWorkspaceId}`)
  }
  
  // Mark initialization complete
  isInitializing = false
  
  await initLocale(appData.settings.language ?? 'auto')
  updateUILocale()
  scheduleDateUpdate()

  renderQuickLinksBar()
  initFixedHeaderOffsets()
  renderWorkspaceSelector()

  modal = new AddCardModal(() => appData.settings)
  confirmModal = new ConfirmModal()
  groupModal = new GroupModal()
  importModeModal = new ImportModeModal()

  const calendarPopover = new CalendarPopover({
    onToast: showToast,
    onOpen: markUpcomingSeen,
  })
  const dateButton = document.getElementById('dateMini') as HTMLButtonElement
  const syncCalendarExpanded = (): void => {
    requestAnimationFrame(() => {
      dateButton.setAttribute('aria-expanded', String(document.querySelector('.calendar-popover.visible') !== null))
    })
  }
  dateButton.addEventListener('click', () => {
    calendarPopover.toggle(dateButton)
    syncCalendarExpanded()
  })
  document.addEventListener('click', syncCalendarExpanded)
  document.addEventListener('keydown', syncCalendarExpanded)
  updateCalendarBadge()
  subscribeCalendarNotes(() => updateCalendarBadge())
  const notifyParams = new URLSearchParams(location.search)
  const notifyDate = notifyParams.get('date')
  if (notifyParams.has('calnote') && notifyDate && /^\d{4}-\d{2}-\d{2}$/.test(notifyDate)) {
    calendarPopover.openAt(notifyDate)
    dateButton.setAttribute('aria-expanded', 'true')
  }

  await initSidebar(document.getElementById('sidebar')!, {
    getAppData: () => appData,
    confirmModal,
    showToast,
  })

  settingsPanel = new SettingsPanel(appData.settings, {
    onExport: () => exportData(dataIODeps()),
    onImport: () => importData(dataIODeps()),
    onRestorePreset: () => restoreFromPreset(),
    onRefreshQuickLinks: renderQuickLinksBar,
    onSettingsChange: handleSettingsChange,
    confirmClearCloud: () => confirmModal.open({
      title: t('cloudClear'),
      message: t('cloudClearConfirm'),
      confirmText: t('cloudClearBtn'),
      cancelText: t('cancel'),
      danger: true,
      essential: true,
    }),
    onToast: showToast,
  })

  initSearch()
  initKeyboardShortcuts()
  initWorkspaceHistory()
  initWorkspaceSwipeGesture()

  document.getElementById('settingsBtn')!.addEventListener('click', () => {
    settingsPanel.refresh(appData.settings)
    requestAnimationFrame(() => settingsPanel.toggle())
  })
  document.getElementById('sidePanelBtn')!.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'toggle-side-panel' }, (res) => {
      updateSidePanelBtnIcon(!!res?.open)
    })
  })
  chrome.runtime.sendMessage({ type: 'get-sidepanel-state' }, (res) => {
    updateSidePanelBtnIcon(!!res?.open)
  })
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'sidepanel-opened') updateSidePanelBtnIcon(true)
    if (msg.type === 'sidepanel-closed') updateSidePanelBtnIcon(false)
  })
  document.getElementById('addGroupBtn')!.addEventListener('click', () => addGroup())

  applyTheme()
  renderGroups()

  // Auto-focus page to enable trackpad gestures immediately
  document.body.focus()

  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('lancerReopenSettings')) {
    try { sessionStorage.removeItem('lancerReopenSettings') } catch { /* ignore */ }
    settingsPanel.refresh(appData.settings)
    settingsPanel.toggle()
  }

  // Show welcome banner for first-time users
  const firstRun = await isFirstRun()
  if (firstRun) {
    showWelcomeBanner()
  }

  document.addEventListener('lancer:link-focused', () => {
    showToast(t('readLaterFocusedExisting'))
  })
  document.addEventListener('lancer:workspace-changed', () => {
    if (isInitializing) return
    loadWorkspaceData(currentWorkspaceId).then((data) => {
      appData.groups = data.groups
      renderGroups()
    }).catch(() => {})
  })

  // Keep settings in sync when sidepanel/popup changes global data.
  subscribeDataStorage(() => { void applyExternalDataChange() })

  // Offer cleanup only when other dashboards are also open (across windows)
  scheduleDupeCheck()
  if (typeof chrome !== 'undefined' && chrome.tabs?.onCreated && chrome.tabs?.onRemoved) {
    chrome.tabs.onCreated.addListener(scheduleDupeCheck)
    chrome.tabs.onRemoved.addListener(scheduleDupeCheck)
  }
  window.addEventListener('pagehide', () => {
    if (dateTimer !== null) clearTimeout(dateTimer)
    if (dupeCheckTimer !== null) clearTimeout(dupeCheckTimer)
  })
}

function settingChanged(previous: AppSettings, next: AppSettings, key: keyof AppSettings): boolean {
  return JSON.stringify(previous[key]) !== JSON.stringify(next[key])
}

/** Update localized group chrome and rebuild only card contents when settings require it. */
function refreshGroupsForSettings(options: { locale?: boolean; cards?: boolean }): void {
  if (!options.locale && !options.cards) return
  if (options.locale) {
    appData.groups.forEach(group => {
      const block = document.querySelector<HTMLElement>(`[data-group-id="${CSS.escape(group.id)}"]`)
      if (!block) return
      const drag = block.querySelector<HTMLElement>('.group-drag-handle')
      if (drag) {
        const label = t('dragToReorder')
        drag.title = label
        drag.setAttribute('aria-label', `${label} (↑/↓)`)
      }
      const collapse = block.querySelector<HTMLButtonElement>('.group-collapse-btn')
      if (collapse) {
        const label = t(group.collapsed ? 'expandGroup' : 'collapseGroup', { name: group.name })
        collapse.setAttribute('aria-label', label)
        collapse.title = label
      }
      const add = block.querySelector<HTMLElement>('.group-add-btn')
      if (add) add.title = t('addNav')
      const rename = block.querySelector<HTMLElement>('.group-menu-btn:not(.group-menu-btn--danger)')
      if (rename) rename.title = t('renameGroup')
      const del = block.querySelector<HTMLElement>('.group-menu-btn--danger')
      if (del) del.title = t('deleteGroup')
    })
  }
  if (options.cards) {
    const cbs = groupBlockCallbacks()
    appData.groups.forEach(group => refreshGroupBlock(group, appData.settings, cbs))
  }
}

/** Apply global settings written by another extension page without losing the active workspace. */
async function applyExternalDataChange(): Promise<void> {
  if (isInitializing || applyingRemoteData) return
  applyingRemoteData = true
  try {
    const fresh = await loadData()
    const previous = appData.settings
    // Keep the storage origin on the freshly loaded object; spreading would
    // discard its non-enumerable metadata and break later saves.
    fresh.groups = appData.groups
    appData = fresh
    setConfirmPolicy(appData.settings.confirmPolicy)

    const changed = (key: keyof AppSettings): boolean => settingChanged(previous, appData.settings, key)
    const languageChanged = changed('language')
    const groupCardsChanged = languageChanged || changed('iconStyle') || changed('openLinkIn')
    const quickLinksChanged = languageChanged || changed('iconStyle') || changed('openLinkIn')
    const sidebarVisibilityChanged = changed('clockVisible') || changed('sidebarOrder') || changed('sidebarHidden')
    const widgetDataChanged = changed('worldClocks') || changed('worldClockViewMode') ||
      changed('countdowns') || changed('countdownViewMode') || changed('countdownSortMode')
    const themeChanged = changed('theme') || changed('gridBg') || changed('cardSize')
    const remindersChanged = changed('notificationsEnabled')

    if (languageChanged) {
      await initLocale(appData.settings.language ?? 'auto')
      refreshSidebarLocale()
      updateUILocale()
      updateDateMini()
      settingsPanel?.rebuildContent()
      refreshGroupsForSettings({ locale: true, cards: true })
      await remountAllWidgets()
    } else {
      settingsPanel?.refresh(appData.settings)
      if (sidebarVisibilityChanged) await mountSidebarWidgets()
      if (widgetDataChanged) refreshMountedWidgets()
    }

    if (themeChanged) applyTheme()
    if (quickLinksChanged) renderQuickLinksBar()
    if (groupCardsChanged && !languageChanged) refreshGroupsForSettings({ cards: true })
    if (remindersChanged) updateCalendarBadge()
  } finally {
    applyingRemoteData = false
  }
}

let dupeBanner: HTMLElement | null = null

async function checkNewTabDupes(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.tabs) return
  const newTabs = findNewTabs(await chrome.tabs.query({}))
  const message = t('newtabDupeMessage', { count: String(newTabs.length) })

  if (newTabs.length <= 1) {
    dupeBanner?.remove()
    dupeBanner = null
    return
  }
  if (dupeBanner) {
    const messageEl = dupeBanner.querySelector<HTMLElement>('[data-message]')
    if (messageEl) messageEl.textContent = message
    return
  }

  const banner = document.createElement('div')
  banner.className = 'welcome-banner newtab-dupe-banner'
  banner.innerHTML = `
    <div class="welcome-banner-content">
      <i class="ri-file-copy-line" aria-hidden="true"></i>
      <span data-message></span>
    </div>
    <button type="button" class="newtab-dupe-close">${t('newtabDupeClose')}</button>
  `
  banner.querySelector<HTMLElement>('[data-message]')!.textContent = message
  banner.querySelector('.newtab-dupe-close')!.addEventListener('click', async () => {
    const closed = await closeExtraNewTabs()
    banner.classList.add('hiding')
    setTimeout(() => banner.remove(), 200)
    dupeBanner = null
    if (closed.length > 0) showToast(t('newtabDupeClosed', { count: String(closed.length) }))
  })
  document.body.appendChild(banner)
  requestAnimationFrame(() => banner.classList.add('visible'))
  dupeBanner = banner
}

function showWelcomeBanner(): void {
  const banner = document.createElement('div')
  banner.className = 'welcome-banner'
  banner.innerHTML = `
    <div class="welcome-banner-content">
      <i class="ri-information-line" aria-hidden="true"></i>
      <span>${t('welcomeBannerText')}</span>
    </div>
    <button type="button" class="welcome-banner-close" aria-label="${t('close')}">
      <i class="ri-close-line" aria-hidden="true"></i>
    </button>
  `
  banner.querySelector('.welcome-banner-close')!.addEventListener('click', () => {
    banner.classList.add('hiding')
    setTimeout(() => banner.remove(), 200)
    markFirstRunComplete()
  })
  document.body.appendChild(banner)
  requestAnimationFrame(() => banner.classList.add('visible'))
}

init().catch(console.error)

// ── Workspace ─────────────────────────────────────────────────────

function renderWorkspaceSelector(): void {
  const container = document.getElementById('workspaceContainer')
  if (!container) return
  
  if (workspaceSelector) {
    workspaceSelector.update(workspaces, currentWorkspaceId)
  } else {
    workspaceSelector = new WorkspaceSelector({
      workspaces,
      currentId: currentWorkspaceId,
      onSwitch: switchWorkspace,
      onCreate: createWorkspace,
      onManage: manageWorkspaces,
    })
    container.appendChild(workspaceSelector.getElement())
  }
  
  renderWorkspaceIndicator()
}

function renderWorkspaceIndicator(): void {
  const indicator = document.getElementById('workspaceIndicator')
  if (!indicator) return

  if (workspaces.length <= 1) {
    indicator.hidden = true
    indicator.innerHTML = ''
    return
  }

  indicator.hidden = false
  indicator.innerHTML = workspaces.map(ws => {
    const isActive = ws.id === currentWorkspaceId
    const rawIcon = ws.icon || 'folder'
    const iconDisplay = rawIcon.startsWith('ri-') ? rawIcon.replace('ri-', '').replace('-line', '').replace('-fill', '') : rawIcon
    return `<button class="ws-dot ${isActive ? 'active' : ''}" data-id="${escAttr(ws.id)}" title="${escAttr(iconDisplay)} - ${escAttr(ws.name)}" aria-label="${escAttr(t('workspaceAriaLabel', { name: ws.name }))}"></button>`
  }).join('')
  
  indicator.querySelectorAll('.ws-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      const id = (dot as HTMLElement).dataset.id!
      switchWorkspace(id)
    })
  })
}

let workspaceSwitchChain: Promise<void> = Promise.resolve()
let workspaceSwitchGeneration = 0

function switchWorkspace(id: string, fromHistory = false): Promise<void> {
  if (!workspaces.some(w => w.id === id) || id === currentWorkspaceId) return Promise.resolve()
  const run = workspaceSwitchChain.then(() => performWorkspaceSwitch(id, fromHistory))
  workspaceSwitchChain = run.catch(() => { /* keep the queue alive after a failed switch */ })
  return run
}

async function performWorkspaceSwitch(id: string, fromHistory: boolean): Promise<void> {
  if (id === currentWorkspaceId) return
  const generation = ++workspaceSwitchGeneration
  const previousId = currentWorkspaceId
  const groupsArea = document.getElementById('groupsArea')
  if (groupsArea) {
    groupsArea.style.opacity = '0'
    groupsArea.style.transform = 'translateX(-20px)'
  }

  try {
    if (previousId) await saveWorkspaceData(previousId, { groups: appData.groups })
    if (generation !== workspaceSwitchGeneration) return

    currentWorkspaceId = id
    await setCurrentWorkspaceId(id)
    const wsData = await loadWorkspaceData(id)
    if (generation !== workspaceSwitchGeneration) return
    appData.groups = wsData.groups

    if (!fromHistory) history.pushState(null, '', `#ws-${id}`)
    renderGroups()
    renderWorkspaceSelector()
  } finally {
    if (generation === workspaceSwitchGeneration && groupsArea) {
      requestAnimationFrame(() => {
        groupsArea.style.opacity = '1'
        groupsArea.style.transform = 'translateX(0)'
      })
    }
  }
}

function createWorkspace(): void {
  const modal = new WorkspaceModal({
    mode: 'create',
    workspaces,
    currentId: currentWorkspaceId,
    getIconStyle: () => appData.settings.iconStyle,
    onSave: async (workspace) => {
      workspaces.push(workspace)
      await saveWorkspaces(workspaces)
      await saveWorkspaceData(workspace.id, { groups: [] })
      await switchWorkspace(workspace.id)
    }
  })
  modal.show()
}

function manageWorkspaces(): void {
  const modal = new WorkspaceModal({
    mode: 'manage',
    workspaces,
    currentId: currentWorkspaceId,
    getIconStyle: () => appData.settings.iconStyle,
    onCreateClick: () => {
      modal.close()
      createWorkspace()
    },
    onDelete: async (id) => {
      if (workspaces.length === 1) return
      workspaces = workspaces.filter(w => w.id !== id)
      await saveWorkspaces(workspaces)
      await deleteWorkspaceData(id)
      if (id === currentWorkspaceId) {
        await switchWorkspace(workspaces[0].id)
      } else {
        renderWorkspaceSelector()
      }
      // Update modal's workspaces reference
      modal.options.workspaces = workspaces
      modal.refreshManageList()
    },
    onRename: async (id, name, icon) => {
      const ws = workspaces.find(w => w.id === id)
      if (!ws) return
      ws.name = name
      ws.icon = icon
      await saveWorkspaces(workspaces)
      renderWorkspaceSelector()
      modal.refreshManageList()
    }
  })
  modal.show()
}

function switchToPreviousWorkspace(): void {
  if (workspaces.length <= 1) return
  const idx = workspaces.findIndex(w => w.id === currentWorkspaceId)
  if (idx <= 0) return
  switchWorkspace(workspaces[idx - 1].id)
}

function switchToNextWorkspace(): void {
  if (workspaces.length <= 1) return
  const idx = workspaces.findIndex(w => w.id === currentWorkspaceId)
  if (idx === -1 || idx >= workspaces.length - 1) return
  switchWorkspace(workspaces[idx + 1].id)
}

function initWorkspaceHistory(): void {
  window.addEventListener('hashchange', () => {
    if (isInitializing) return
    const hash = location.hash.slice(1)
    if (!hash.startsWith('ws-')) return
    void switchWorkspace(hash.slice(3), true)
  })
}

function initWorkspaceSwipeGesture(): void {
  if (swipeGesture) {
    swipeGesture.destroy()
  }
  
  swipeGesture = new WorkspaceSwipeGesture({
    onSwipeLeft: () => {
      // Swipe left = go to next workspace (reveal content on the right)
      const idx = workspaces.findIndex(w => w.id === currentWorkspaceId)
      if (idx === -1 || idx >= workspaces.length - 1 || workspaces.length <= 1) return false
      switchWorkspace(workspaces[idx + 1].id)
      return true
    },
    onSwipeRight: () => {
      // Swipe right = go to previous workspace (reveal content on the left)
      const idx = workspaces.findIndex(w => w.id === currentWorkspaceId)
      if (idx <= 0 || workspaces.length <= 1) return false
      switchWorkspace(workspaces[idx - 1].id)
      return true
    },
    canSwipeLeft: () => {
      if (workspaces.length <= 1) return false
      const idx = workspaces.findIndex(w => w.id === currentWorkspaceId)
      return idx !== -1 && idx < workspaces.length - 1
    },
    canSwipeRight: () => {
      if (workspaces.length <= 1) return false
      const idx = workspaces.findIndex(w => w.id === currentWorkspaceId)
      return idx > 0
    },
  })
}

// ── Settings ──────────────────────────────────────────────────────

async function handleSettingsChange(settings: typeof appData.settings): Promise<void> {
  const prev = {
    ...appData.settings,
    sidebarOrder: [...(appData.settings.sidebarOrder ?? [])],
    sidebarHidden: [...(appData.settings.sidebarHidden ?? [])],
  }
  // Re-read immediately before writing so a change from sidepanel/popup is not lost.
  const fresh = await loadData()
  appData.settings = {
    ...fresh.settings,
    ...settings,
    sidebarOrder: [...(settings.sidebarOrder ?? fresh.settings.sidebarOrder ?? [])],
    sidebarHidden: [...(settings.sidebarHidden ?? [])],
  }
  const langChanged = prev.language !== appData.settings.language
  await writeGlobalData(appData.settings, fresh)
  setConfirmPolicy(appData.settings.confirmPolicy)

  if (langChanged) {
    await initLocale(settings.language ?? 'auto')
    refreshSidebarLocale()
    // In-place locale update: fade out → update all text → fade in
    const root = document.documentElement
    root.classList.add('locale-swapping')
    await new Promise(r => setTimeout(r, 150))
    updateUILocale()
    updateDateMini()
    refreshGroupsForSettings({ locale: true, cards: true })
    renderQuickLinksBar()
    settingsPanel.rebuildContent()
    await remountAllWidgets()
    root.classList.remove('locale-swapping')
  }

  const themeChanged = prev.theme !== settings.theme || prev.gridBg !== settings.gridBg ||
    prev.cardSize !== settings.cardSize
  if (themeChanged) applyTheme()
  if (prev.iconStyle !== settings.iconStyle) {
    updateSidePanelBtnIcon(sidePanelOpen)
    refreshGroupsForSettings({ cards: true })
  }
  if (prev.openLinkIn !== settings.openLinkIn) {
    renderQuickLinksBar() // quick-link anchors encode the mode in target=
    refreshGroupsForSettings({ cards: true }) // nav cards capture the mode when created
  }
  if (prev.clockVisible !== settings.clockVisible ||
    (prev.sidebarHidden ?? []).join() !== (settings.sidebarHidden ?? []).join()) {
    mountSidebarWidgets()
  }
  if (prev.notificationsEnabled !== settings.notificationsEnabled) updateCalendarBadge()
  settingsPanel.refresh(settings)
}

async function restoreFromPreset(): Promise<void> {
  const locale = resolveLocale(appData.settings.language ?? 'auto')
  const presetGroups = getPresetGroups(locale)
  const previewLines = presetGroups
    .map(g => t('restorePresetGroupLine', { name: g.name, count: String(g.items.length) }))
    .join('\n')
  const message = `${t('restorePresetConfirmIntro')}\n\n${previewLines}\n\n${t('restorePresetConfirmQuestion')}`
  const ok = await confirmModal.open({
    title: t('restorePreset'),
    message,
    confirmText: t('ok'),
    cancelText: t('cancel'),
    danger: true,
    essential: true,
  })
  if (!ok) return
  appData.groups = presetGroups
  await saveCurrentWorkspace()
  renderGroups()
  showToast(t('restorePresetToast'))
  settingsPanel.toggle()
}

async function saveCurrentWorkspace(): Promise<void> {
  await saveWorkspaceData(currentWorkspaceId, { groups: appData.groups })
  // Refresh global settings before writing; groups belong to the active workspace.
  const fresh = await loadData()
  appData.settings = fresh.settings
  await writeGlobalData(fresh.settings, fresh)
}

// ── Search ────────────────────────────────────────────────────────

function initSearch(): void {
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  let debounce: ReturnType<typeof setTimeout> | null = null

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim()
    if (debounce) clearTimeout(debounce)
    debounce = setTimeout(() => { debounce = null; q ? renderSearchResults(q) : renderGroups() }, 150)
  })

  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && searchInput.value.trim()) {
      const engine = appData.settings.searchEngine
      if (/^https?:\/\//i.test(engine)) {
        window.location.href = engine + encodeURIComponent(searchInput.value.trim())
      }
    }
    if (e.key === 'ArrowDown' && searchInput.value.trim()) {
      // Jump straight from the input to the filtered links instead of tabbing
      // through the whole top bar.
      const first = document.querySelector<HTMLElement>('#groupsArea .nav-card-link, #groupsArea .search-web-btn')
      if (first) {
        e.preventDefault()
        first.focus()
      }
    }
    if (e.key === 'Escape') {
      searchInput.value = ''
      if (debounce) clearTimeout(debounce)
      debounce = null
      renderGroups()
    }
  })
}

// ── Keyboard ──────────────────────────────────────────────────────

function openQuickLinkByIndex(index: number): void {
  const quickLinksEl = document.getElementById('quickLinks')
  if (!quickLinksEl) return
  const links = quickLinksEl.querySelectorAll<HTMLAnchorElement>('.quick-link[href]')
  if (index < links.length) {
    const link = links[index]
    const url = link.getAttribute('href')
    if (url) void openLinkByMode(url, appData.settings.openLinkIn)
  }
}

function openFirstCardInGroup(groupIndex: number): void {
  const groups = document.querySelectorAll('.group-block')
  if (groupIndex < groups.length) {
    const group = groups[groupIndex]
    const firstCard = group.querySelector<HTMLElement>('.nav-card-link, .nav-card')
    if (firstCard) firstCard.click()
  }
}

function initKeyboardShortcuts(): void {
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  enableRoleKeyboardActivation()

  const isOverlayActive = (el: HTMLElement): boolean =>
    el.classList.contains('visible') || el.classList.contains('open') ||
    el.classList.contains('widget-focus-overlay') ||
    (el.style.display !== '' && el.style.display !== 'none')

  const activeOverlay = (): HTMLElement | null => {
    const overlays = Array.from(document.querySelectorAll<HTMLElement>(
      '.modal-overlay, .settings-overlay, .calendar-popover, .read-later-select-overlay, .quick-links-dropdown, .workspace-dropdown, .widget-focus-overlay'
    ))
      .filter(isOverlayActive)
    return overlays[overlays.length - 1] ?? null
  }

  const isTypingTarget = (): boolean => {
    const active = document.activeElement as HTMLElement | null
    if (!active) return false
    const tag = active.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
      active.isContentEditable || !!active.closest('[role="checkbox"], [role="menuitem"], [contenteditable="true"]')
  }

  document.addEventListener('keydown', e => {
    // Trap focus inside the topmost dialog when dialogs are stacked.
    if (e.key === 'Tab') {
      const overlay = activeOverlay()
      if (!overlay) return
      const focusable = Array.from(overlay.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ))
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus() }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first.focus() }
      }
      return
    }

    // Never let global shortcuts steal keys from an open dialog or settings panel.
    if (activeOverlay()) return

    const typing = isTypingTarget()
    if (typing) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        searchInput.focus()
      }
      return
    }

    // Workspace navigation: Alt + Arrow Left/Right
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        switchToPreviousWorkspace()
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        switchToNextWorkspace()
        return
      }
    }

    // Quick links: 1-9 opens quick links
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      openQuickLinkByIndex(parseInt(e.key) - 1)
      return
    }

    // G + number: open first card in group N
    if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      const handleGroupKey = (ev: KeyboardEvent) => {
        document.removeEventListener('keydown', handleGroupKey)
        if (/^[1-9]$/.test(ev.key)) {
          ev.preventDefault()
          openFirstCardInGroup(parseInt(ev.key) - 1)
        }
      }
      document.addEventListener('keydown', handleGroupKey, { once: true })
      setTimeout(() => document.removeEventListener('keydown', handleGroupKey), 1000)
      return
    }

    // N: add new link (focus add button in first group)
    if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      const firstAddBtn = document.querySelector<HTMLButtonElement>('.group-add-btn')
      if (firstAddBtn) firstAddBtn.click()
      return
    }

    // S: toggle settings
    if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      settingsPanel.refresh(appData.settings)
      settingsPanel.toggle()
      return
    }

    // Focus search
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
      e.preventDefault()
      searchInput.focus()
    }
  })
}

// ── Render ─────────────────────────────────────────────────────────

interface GroupsFocusSnapshot {
  id?: string
  dataId?: string
  groupId?: string
  cls?: string
}

const cssAttrEscape = (value: string): string => value.replace(/["\\]/g, '\\$&')

/** Remember a focused control before a full groups-area rebuild. */
function captureGroupsFocus(): GroupsFocusSnapshot | null {
  const area = document.getElementById('groupsArea')
  const active = document.activeElement as HTMLElement | null
  if (!area || !active || !area.contains(active)) return null
  return {
    id: active.id || undefined,
    dataId: active.dataset.id,
    groupId: active.dataset.groupId,
    cls: Array.from(active.classList)[0],
  }
}

/** Put keyboard focus back on the equivalent control after a rebuild. */
function restoreGroupsFocus(snapshot: GroupsFocusSnapshot | null): void {
  if (!snapshot) return
  const area = document.getElementById('groupsArea')
  let target: HTMLElement | null = null
  if (snapshot.id) {
    target = area?.querySelector<HTMLElement>(`[id="${cssAttrEscape(snapshot.id)}"]`) ?? null
  }
  if (!target && snapshot.dataId && snapshot.cls) {
    target = area?.querySelector<HTMLElement>(
      `.${cssAttrEscape(snapshot.cls)}[data-id="${cssAttrEscape(snapshot.dataId)}"]`,
    ) ?? null
  }
  if (!target && snapshot.groupId) {
    target = area?.querySelector<HTMLElement>(`[data-group-id="${cssAttrEscape(snapshot.groupId)}"]`) ?? null
  }
  if (target && !target.hasAttribute('disabled')) target.focus()
}

/** Shared callbacks passed to every group block */
function groupBlockCallbacks() {
  return {
    onAddCard: (groupId: string) => openAddCardModal(groupId),
    onToggleCollapse: (groupId: string) => toggleGroupCollapse(groupId),
    onRenameGroup: (groupId: string) => renameGroup(groupId),
    onDeleteGroup: (groupId: string) => deleteGroup(groupId),
    onCardDrop: (from: string, itemId: string, to: string, idx: number) => handleCardDrop(from, itemId, to, idx),
    onEdit: (item: NavItem) => openEditCardModal(item),
    onDelete: cardDeleteCallback,
    onGroupDrop: (groupId: string, newIndex: number) => handleGroupDrop(groupId, newIndex),
  }
}

async function cardDeleteCallback(item: NavItem): Promise<void> {
  let affectedGroupId: string | undefined
  let originalIndex = -1
  appData.groups.forEach(g => {
    const index = g.items.findIndex(x => x.id === item.id)
    if (index >= 0) { affectedGroupId = g.id; originalIndex = index }
    g.items = g.items.filter(x => x.id !== item.id)
  })
  await saveCurrentWorkspace()
  if (affectedGroupId) {
    const group = appData.groups.find(g => g.id === affectedGroupId)
    if (!group || !refreshGroupBlock(group, appData.settings, groupBlockCallbacks())) renderGroups()
  } else {
    renderGroups()
  }
  const message = t('toastDeleted', { name: item.name })
  showToast(message)
  showUndoToast(message, async () => {
    const group = affectedGroupId && appData.groups.find(g => g.id === affectedGroupId)
    if (!group) return
    group.items.splice(Math.min(originalIndex, group.items.length), 0, item)
    await saveCurrentWorkspace()
    renderGroups()
  })
}

let groupsAreaSortable: Sortable | null = null

function renderGroups(): void {
  const focusSnapshot = captureGroupsFocus()
  closeActiveMenu()
  destroyGroupSortables()
  if (groupsAreaSortable) {
    try { groupsAreaSortable.destroy() } catch { /* already destroyed */ }
    groupsAreaSortable = null
  }
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''
  const status = document.getElementById('searchStatus')
  if (status) status.textContent = ''

  // An empty dashboard should teach the next step instead of leaving a blank
  // page with only the toolbar button.
  if (appData.groups.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty-state groups-empty'
    empty.innerHTML = `
      <i class="ri-folder-open-line empty-state-icon" aria-hidden="true"></i>
      <p class="empty-state-title">${t('groupsEmptyTitle')}</p>
      <p class="empty-hint">${t('groupsEmptyHint')}</p>
      <div class="empty-state-actions">
        <button type="button" class="btn-primary" id="emptyCreateGroup">${t('newGroup')}</button>
        <button type="button" class="btn-cancel" id="emptyRestorePreset">${t('restorePreset')}</button>
      </div>
    `
    empty.querySelector('#emptyCreateGroup')!.addEventListener('click', () => addGroup())
    empty.querySelector('#emptyRestorePreset')!.addEventListener('click', () => void restoreFromPreset())
    area.appendChild(empty)
    return
  }

  const fragment = document.createDocumentFragment()
  const cbs = groupBlockCallbacks()
  appData.groups.forEach(group => {
    fragment.appendChild(createGroupBlock(group, appData.settings, cbs))
  })
  area.appendChild(fragment)
  restoreGroupsFocus(focusSnapshot)

  // 分组拖拽排序
  groupsAreaSortable = Sortable.create(area, {
    draggable: '.group-block',
    handle: '.group-drag-handle',
    animation: 200,
    ghostClass: 'sortable-ghost',
    chosenClass: 'sortable-chosen',
    dragClass: 'sortable-drag',
    onStart() { document.documentElement.classList.add('is-dragging') },
    onEnd(evt: Sortable.SortableEvent) {
      document.documentElement.classList.remove('is-dragging')
      const groupId = (evt.item as HTMLElement).dataset.groupId
      const newIndex = evt.newIndex ?? 0
      if (groupId !== undefined) {
        handleGroupDrop(groupId, newIndex)
      }
    },
  })
}

function toggleGroupCollapse(groupId: string): void {
  const g = appData.groups.find(x => x.id === groupId)
  if (!g) return
  g.collapsed = !g.collapsed
  saveCurrentWorkspace().catch(() => { /* storage write failed silently */ })
  const block = document.querySelector(`[data-group-id="${CSS.escape(groupId)}"]`)
  if (!block) return
  const collapseLabel = t(g.collapsed ? 'expandGroup' : 'collapseGroup', { name: g.name })
  const collapseButton = block.querySelector<HTMLButtonElement>('.group-collapse-btn')
  collapseButton?.classList.toggle('collapsed', g.collapsed)
  collapseButton?.setAttribute('aria-expanded', String(!g.collapsed))
  collapseButton?.setAttribute('aria-label', collapseLabel)
  if (collapseButton) collapseButton.title = collapseLabel
  block.querySelector('.cards-grid-wrap')?.classList.toggle('collapsed', g.collapsed)
}

function getSearchEngineName(url: string): string {
  if (url.includes('google.com')) return 'Google'
  if (url.includes('duckduckgo.com')) return 'DuckDuckGo'
  if (url.includes('bing.com')) return 'Bing'
  if (url.includes('baidu.com')) return '百度'
  if (url.includes('kagi.com')) return 'Kagi'
  if (url.includes('yandex')) return 'Yandex'
  return t('searchWeb')
}

function renderSearchResults(q: string): void {
  const focusSnapshot = captureGroupsFocus()
  closeActiveMenu()
  destroyGroupSortables()
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''
  const results = filterNavItems(appData, q)

  // Announce the filtered count without moving focus out of the input.
  const status = document.getElementById('searchStatus')
  if (status) status.textContent = t('searchResultCount', { count: String(results.length) })

  const head = document.createElement('div')
  head.className = 'section-head'
  head.innerHTML = `
    <span class="section-title">${t('searchResults')}</span>
    <div class="section-line"></div>
    <span class="section-badge">${t('searchResultCount', { count: String(results.length) })}</span>
  `
  area.appendChild(head)

  // Web search action - always show when searching
  const searchAction = document.createElement('div')
  searchAction.className = 'search-web-action'
  const engineName = getSearchEngineName(appData.settings.searchEngine)
  searchAction.innerHTML = `
    <button type="button" class="search-web-btn">
      <i class="ri-search-line" aria-hidden="true"></i>
      <span>${t('searchWithEngine', { engine: engineName, query: escHtml(q) })}</span>
      <kbd>Enter</kbd>
    </button>
  `
  searchAction.querySelector('.search-web-btn')!.addEventListener('click', () => {
    const engine = appData.settings.searchEngine
    if (/^https?:\/\//i.test(engine)) {
      window.location.href = engine + encodeURIComponent(q)
    }
  })
  area.appendChild(searchAction)

  // Command palette: surface matching app actions alongside nav results.
  const actionDefs: { keys: RegExp; label: string; icon: string; run: () => void }[] = [
    { keys: /settings|设置|設定|설정|設定/i, label: t('settings'), icon: 'ri-settings-3-line', run: () => document.getElementById('settingsBtn')?.click() },
    { keys: /side\s*panel|侧边|側邊|サイド/i, label: t('sidePanel'), icon: 'ri-sidebar-fold-line', run: () => document.getElementById('sidePanelBtn')?.click() },
    { keys: /new\s*group|新建分组|新增群組|グループ/i, label: t('newGroup'), icon: 'ri-folder-add-line', run: () => addGroup() },
  ]
  const actions = actionDefs.filter(a => a.keys.test(q))
  if (actions.length > 0) {
    const palette = document.createElement('div')
    palette.className = 'command-palette-actions'
    for (const action of actions) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'widget-action command-palette-btn'
      btn.innerHTML = `<i class="${action.icon}" aria-hidden="true"></i><span>${escHtml(action.label)}</span><kbd>↵</kbd>`
      btn.addEventListener('click', () => action.run())
      palette.appendChild(btn)
    }
    area.appendChild(palette)
  }

  if (results.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty-state empty-state-compact'
    empty.innerHTML = `<p>${t('searchEmpty', { query: escHtml(q) })}</p>`
    area.appendChild(empty)
    return
  }

  const grid = document.createElement('div')
  grid.className = 'cards-grid'
  results.forEach(({ item }) => {
    grid.appendChild(createNavCard(item, appData.settings, {
      onEdit: (i) => openEditCardModal(i),
      onDelete: cardDeleteCallback,
    }))
  })
  area.appendChild(grid)
  restoreGroupsFocus(focusSnapshot)
}

// ── Card modals ───────────────────────────────────────────────────

async function openAddCardModal(groupId: string): Promise<void> {
  const result = await modal.open('add')
  if (!result) return
  const group = appData.groups.find(g => g.id === groupId)
  if (!group) return
  group.items.push({
    id: genId(),
    name: result.name,
    url: result.url,
    desc: result.desc,
    icon: result.icon,
    faviconSource: result.faviconSource,
    faviconDomain: result.faviconDomain,
    createdAt: Date.now(),
  })
  await saveCurrentWorkspace()
  if (!refreshGroupBlock(group, appData.settings, groupBlockCallbacks())) renderGroups()
  showToast(t('toastCardAdded', { name: result.name }))
}

async function openEditCardModal(item: NavItem): Promise<void> {
  const result = await modal.open('edit', item)
  if (!result) return
  let affectedGroupId: string | undefined
  appData.groups.forEach(g => {
    const idx = g.items.findIndex(x => x.id === item.id)
    if (idx !== -1) { g.items[idx] = { ...g.items[idx], ...result }; affectedGroupId = g.id }
  })
  await saveCurrentWorkspace()
  if (affectedGroupId) {
    const group = appData.groups.find(g => g.id === affectedGroupId)
    if (!group || !refreshGroupBlock(group, appData.settings, groupBlockCallbacks())) renderGroups()
  } else {
    renderGroups()
  }
  showToast(t('toastCardUpdated', { name: result.name }))
}

// ── Group management ──────────────────────────────────────────────

async function addGroup(): Promise<void> {
  const name = await groupModal.open('add')
  if (!name) return
  const maxOrder = Math.max(0, ...appData.groups.map(g => g.order))
  const newGroup: NavGroup = { id: genId('g'), name, collapsed: false, order: maxOrder + 1, items: [] }
  appData.groups.push(newGroup)
  appData.groups.sort((a, b) => a.order - b.order)
  await saveCurrentWorkspace()
  renderGroups()
  showToast(t('toastGroupCreated', { name }))
}

async function renameGroup(groupId: string): Promise<void> {
  const group = appData.groups.find(g => g.id === groupId)
  if (!group) return
  const name = await groupModal.open('rename', group.name)
  if (!name) return
  group.name = name
  await saveCurrentWorkspace()
  // Only update the name text in DOM, no full re-render needed
  const block = document.querySelector(`[data-group-id="${CSS.escape(groupId)}"]`)
  const nameEl = block?.querySelector('.group-name')
  if (nameEl) nameEl.textContent = name
  else renderGroups()
  showToast(t('toastGroupRenamed', { name }))
}

async function deleteGroup(groupId: string): Promise<void> {
  const group = appData.groups.find(g => g.id === groupId)
  if (!group) return
  const originalIndex = appData.groups.indexOf(group)
  appData.groups = appData.groups.filter(g => g.id !== groupId)
  await saveCurrentWorkspace()
  renderGroups()
  const message = t('toastGroupDeleted', { name: group.name })
  showToast(message)
  showUndoToast(message, async () => {
    appData.groups.splice(Math.min(originalIndex, appData.groups.length), 0, group)
    await saveCurrentWorkspace()
    renderGroups()
  })
}

async function handleCardDrop(fromGroupId: string, itemId: string, toGroupId: string, toIndex: number): Promise<void> {
  const fromGroup = appData.groups.find(g => g.id === fromGroupId)
  const toGroup = appData.groups.find(g => g.id === toGroupId)
  if (!fromGroup || !toGroup) return
  const idx = fromGroup.items.findIndex(x => x.id === itemId)
  if (idx === -1) return
  const [item] = fromGroup.items.splice(idx, 1)
  toGroup.items.splice(Math.min(toIndex, toGroup.items.length), 0, item)
  await saveCurrentWorkspace()

  if (fromGroupId === toGroupId) {
    if (!refreshGroupBlock(fromGroup, appData.settings, groupBlockCallbacks())) renderGroups()
    return
  }

  const refreshedFrom = refreshGroupBlock(fromGroup, appData.settings, groupBlockCallbacks())
  const refreshedTo = refreshGroupBlock(toGroup, appData.settings, groupBlockCallbacks())
  if (!refreshedFrom || !refreshedTo) renderGroups()
}

async function handleGroupDrop(groupId: string, newIndex: number): Promise<void> {
  const oldIndex = appData.groups.findIndex(g => g.id === groupId)
  if (oldIndex === -1 || oldIndex === newIndex) return
  const [group] = appData.groups.splice(oldIndex, 1)
  appData.groups.splice(newIndex, 0, group)
  appData.groups.forEach((g, i) => { g.order = i })
  await saveCurrentWorkspace()
}

// ── Utilities ─────────────────────────────────────────────────────

function renderQuickLinksBar(): void {
  const el = document.getElementById('quickLinks')
  if (el) renderQuickLinks(el, { openLinkIn: appData.settings.openLinkIn, settings: appData.settings })
}

/** Keep the fixed quick-links bar from covering the topbar or the content below it. */
function initFixedHeaderOffsets(): void {
  const topbar = document.querySelector<HTMLElement>('.topbar')
  const quickLinks = document.getElementById('quickLinks')
  if (!topbar || !quickLinks) return

  const sync = (): void => {
    const root = document.documentElement
    const topRect = topbar.getBoundingClientRect()
    root.style.setProperty('--topbar-height', `${Math.ceil(topRect.height)}px`)
    root.style.setProperty('--quick-links-top', `${Math.ceil(topRect.bottom)}px`)
    root.style.setProperty('--quick-links-height', `${Math.ceil(quickLinks.getBoundingClientRect().height)}px`)
  }

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(sync)
    observer.observe(topbar)
    observer.observe(quickLinks)
  }
  window.addEventListener('resize', sync)
  sync()
}

function updateUILocale(): void {
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  if (searchInput) {
    searchInput.placeholder = t('searchPlaceholder')
    searchInput.setAttribute('aria-label', t('searchAriaLabel'))
  }
  const skipLink = document.getElementById('skipLink')
  if (skipLink) skipLink.textContent = t('skipToContent')
  const addGroupBtn = document.getElementById('addGroupBtn')
  if (addGroupBtn) addGroupBtn.innerHTML = `<i class="ri-add-line" aria-hidden="true"></i> ${t('newGroup')}`
  const settingsBtn = document.getElementById('settingsBtn')
  if (settingsBtn) {
    settingsBtn.setAttribute('title', t('settings'))
    settingsBtn.setAttribute('aria-label', t('settings'))
  }
  const sidePanelBtn = document.getElementById('sidePanelBtn')
  if (sidePanelBtn) {
    sidePanelBtn.setAttribute('title', t('sidePanel'))
    sidePanelBtn.setAttribute('aria-label', t('sidePanel'))
  }
  const dateButton = document.getElementById('dateMini')
  if (dateButton) dateButton.setAttribute('aria-label', t('openCalendar'))
  const quickLinks = document.getElementById('quickLinks') as HTMLElement | null
  if (quickLinks) quickLinks.setAttribute('aria-label', t('quickLinksAriaLabel'))
  const sidebar = document.getElementById('sidebar') as HTMLElement | null
  if (sidebar) sidebar.setAttribute('aria-label', t('sidebarAriaLabel'))
}

function updateDateMini(): void {
  const wrap = document.getElementById('dateMini')
  if (!wrap) return
  // Icon-only topbar button: the full date lives in the tooltip and calendar.
  wrap.setAttribute('title', formatCalendarMini(new Date(), getLocale()))
}

/** Stable key for a reminder occurrence: same note on a new recurrence is new. */
function reminderKey(noteId: string, date: string): string {
  return `${noteId}:${date}`
}

let badgeCount = 0

/** Scatter a few ash-like specks outward from the badge as it clears. */
function scatterBadgeAsh(badge: HTMLElement): void {
  const rect = badge.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  for (let i = 0; i < 12; i++) {
    const speck = document.createElement('span')
    speck.className = 'cal-badge-ash'
    const angle = (i / 12) * Math.PI * 2 + Math.random() * 0.5
    const dist = 14 + Math.random() * 22
    speck.style.left = `${cx}px`
    speck.style.top = `${cy}px`
    speck.style.setProperty('--ash-x', `${Math.cos(angle) * dist}px`)
    speck.style.setProperty('--ash-y', `${Math.sin(angle) * dist}px`)
    speck.style.setProperty('--ash-delay', `${Math.random() * 90}ms`)
    document.body.appendChild(speck)
    speck.addEventListener('animationend', () => speck.remove())
  }
}

/** Notes whose notification can fire in the next week, for the calendar badge. */
function badgeNotes(notes: Awaited<ReturnType<typeof getCalendarNotes>>) {
  if (!appData?.settings.notificationsEnabled) return []
  return upcomingReminderNotes(notes, 7)
}

/** Count upcoming reminders the user hasn't acknowledged by opening the calendar. */
function updateCalendarBadge(): void {
  const anchor = document.getElementById('dateMini')
  if (!anchor) return
  let badge = anchor.querySelector<HTMLElement>('#calBadge')
  if (!badge) {
    badge = document.createElement('span')
    badge.id = 'calBadge'
    badge.className = 'cal-badge is-hidden'
    anchor.appendChild(badge)
  }
  void Promise.all([getCalendarNotes(), getSeenReminders()]).then(([notes, seen]) => {
    const seenSet = new Set(seen)
    const count = badgeNotes(notes)
      .filter(o => !seenSet.has(reminderKey(o.note.id, o.date))).length
    if (count === 0 && badgeCount > 0) scatterBadgeAsh(badge!)
    badgeCount = count
    badge!.textContent = String(count)
    badge!.classList.toggle('is-hidden', count === 0)
  })
}

/** Called when the calendar popover opens — mark all currently upcoming as seen. */
function markUpcomingSeen(): void {
  void getCalendarNotes().then(async notes => {
    const keys = badgeNotes(notes).map(o => reminderKey(o.note.id, o.date))
    await saveSeenReminders(keys)
    updateCalendarBadge()
  })
}

const themeScheduler = createThemeScheduler(() => {
  if (appData?.settings.theme === 'schedule') applyTheme()
})

function applyTheme(): void {
  const settings = appData.settings
  const resolved = resolveTheme(settings.theme, {
    systemDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
    darkStart: settings.themeDarkStart,
    darkEnd: settings.themeDarkEnd,
  })
  document.documentElement.dataset.theme = resolved
  // Cache for public/theme-init.js so the next open paints the right theme
  // before the async settings load finishes.
  try { localStorage.setItem('lancer:theme', resolved) } catch { /* private mode */ }
  document.documentElement.dataset.gridBg = String(settings.gridBg)
  document.documentElement.dataset.cardSize = settings.cardSize
  themeScheduler.update(settings.theme, settings.themeDarkStart, settings.themeDarkEnd)
}

// Listen for system theme changes (applies when theme is 'auto')
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (appData?.settings.theme === 'auto') applyTheme()
})

// Timers can be suspended while the computer sleeps; re-check on return.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && appData?.settings.theme === 'schedule') applyTheme()
})

let toastTimer: ReturnType<typeof setTimeout>
function showToast(msg: string): void {
  const el = document.getElementById('toastEl')!
  el.classList.remove('has-action')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
}

document.addEventListener('lancer:undo-toast', (event) => {
  const { message, undo } = (event as CustomEvent<{ message: string; undo: () => void | Promise<void> }>).detail
  const el = document.getElementById('toastEl')!
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const text = document.createElement('span')
  text.textContent = message
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'toast-undo'
  button.textContent = t('undo')
  const dismiss = (): void => {
    el.classList.remove('show', 'has-action')
    clearTimeout(toastTimer)
    if (document.activeElement === button && previousFocus?.isConnected) previousFocus.focus()
  }
  button.addEventListener('click', () => {
    dismiss()
    void undo()
  })
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      dismiss()
    }
  })
  el.replaceChildren(text, button)
  el.classList.add('show', 'has-action')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(dismiss, 8000)
  // Make undo reachable for keyboard users without disrupting pointer flow.
  requestAnimationFrame(() => {
    if (el.classList.contains('show')) button.focus({ preventScroll: true })
  })
})

function dataIODeps() {
  return {
    getAppData: () => appData,
    setAppData: (d: AppData) => { appData = d },
    importModeModal,
    showToast,
    onDataChanged: () => { renderGroups(); applyTheme(); settingsPanel.refresh(appData.settings); void mountSidebarWidgets() },
    saveCurrentWorkspace,
  }
}
