import { loadData, saveData, getPresetGroups, genId } from '../../store/storage'
import { escHtml } from '../../utils/escHtml'
import { initLocale, t, getLocale, resolveLocale } from '../../i18n'
import { formatCalendarMini } from '../../utils/time'
import { filterNavItems } from '../../components/SearchBar'
import { createGroupBlock, destroyGroupSortables, refreshGroupBlock } from '../../components/GroupBlock'
import { createNavCard } from '../../components/NavCard'
import { AddCardModal } from '../../components/AddCardModal'
import { ConfirmModal } from '../../components/ConfirmModal'
import { GroupModal } from '../../components/GroupModal'
import { ImportModeModal } from '../../components/ImportModeModal'
import { SettingsPanel } from '../../components/SettingsPanel'
import { renderQuickLinks } from '../../components/QuickLinks'
import { initSidebar, mountSidebarWidgets } from './sidebar'
import { exportData, importData } from './data-io'
import type { AppData, NavItem, NavGroup } from '../../types'
import Sortable from 'sortablejs'

let appData: AppData
let modal: AddCardModal
let confirmModal: ConfirmModal
let groupModal: GroupModal
let importModeModal: ImportModeModal
let settingsPanel: SettingsPanel

// ── Boot ──────────────────────────────────────────────────────────

async function init(): Promise<void> {
  const loadedData = await loadData()
  appData = loadedData
  initLocale(appData.settings.language ?? 'auto')
  updateUILocale()
  updateDateMini()
  setInterval(updateDateMini, 60000)

  renderQuickLinksBar()

  modal = new AddCardModal(() => appData.settings)
  confirmModal = new ConfirmModal()
  groupModal = new GroupModal()
  importModeModal = new ImportModeModal()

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
  })

  initSearch()
  initKeyboardShortcuts()

  document.getElementById('settingsBtn')!.addEventListener('click', () => {
    settingsPanel.refresh(appData.settings)
    settingsPanel.toggle()
  })
  document.getElementById('addGroupBtn')!.addEventListener('click', () => addGroup())

  applyTheme()
  renderGroups()

  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('lancerReopenSettings')) {
    try { sessionStorage.removeItem('lancerReopenSettings') } catch { /* ignore */ }
    settingsPanel.refresh(appData.settings)
    settingsPanel.toggle()
  }
}

init().catch(console.error)

// ── Settings ──────────────────────────────────────────────────────

async function handleSettingsChange(settings: typeof appData.settings): Promise<void> {
  const langChanged = settings.language !== appData.settings.language
  const prev = appData.settings
  appData.settings = {
    ...settings,
    sidebarOrder: [...(settings.sidebarOrder ?? appData.settings.sidebarOrder)],
    sidebarHidden: [...(settings.sidebarHidden ?? [])],
  }
  await saveData(appData)

  if (langChanged) {
    initLocale(settings.language ?? 'auto')
    try { sessionStorage.setItem('lancerReopenSettings', '1') } catch { /* ignore */ }
    location.reload()
    return
  }

  const appearanceChanged = prev.theme !== settings.theme || prev.gridBg !== settings.gridBg ||
    prev.cardSize !== settings.cardSize || prev.iconStyle !== settings.iconStyle
  if (appearanceChanged) { applyTheme(); renderGroups() }
  if (prev.openLinkIn !== settings.openLinkIn) renderQuickLinksBar()
  if (prev.clockVisible !== settings.clockVisible ||
    (prev.sidebarHidden ?? []).join() !== (settings.sidebarHidden ?? []).join()) {
    mountSidebarWidgets()
  }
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
  })
  if (!ok) return
  appData.groups = presetGroups
  await saveData(appData)
  renderGroups()
  showToast(t('restorePresetToast'))
  settingsPanel.toggle()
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
    if (e.key === 'Escape') {
      searchInput.value = ''
      if (debounce) clearTimeout(debounce)
      debounce = null
      renderGroups()
    }
  })
}

// ── Keyboard ──────────────────────────────────────────────────────

function initKeyboardShortcuts(): void {
  const searchInput = document.getElementById('searchInput') as HTMLInputElement

  document.addEventListener('keydown', e => {
    const tag = (document.activeElement as HTMLElement).tagName
    const el = e.target as HTMLElement

    // Focus search
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
      if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
        e.preventDefault()
        searchInput.focus()
        return
      }
    }

    // Role=button keyboard activation
    if (el.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      el.click()
      return
    }

    // Modal focus trap
    if (e.key === 'Tab') {
      const overlay = document.querySelector('.modal-overlay.visible') as HTMLElement | null
      if (!overlay) return
      const focusable = overlay.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus() }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
  })
}

// ── Render ─────────────────────────────────────────────────────────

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
  const ok = await confirmModal.open({
    title: t('delete'),
    message: t('deleteCardConfirm', { name: item.name }),
    confirmText: t('delete'),
    cancelText: t('cancel'),
    danger: true,
  })
  if (!ok) return
  let affectedGroupId: string | undefined
  appData.groups.forEach(g => {
    if (g.items.some(x => x.id === item.id)) affectedGroupId = g.id
    g.items = g.items.filter(x => x.id !== item.id)
  })
  await saveData(appData)
  if (affectedGroupId) {
    const group = appData.groups.find(g => g.id === affectedGroupId)
    if (!group || !refreshGroupBlock(group, appData.settings, groupBlockCallbacks())) renderGroups()
  } else {
    renderGroups()
  }
  showToast(t('toastDeleted', { name: item.name }))
}

function renderGroups(): void {
  destroyGroupSortables()
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''
  const fragment = document.createDocumentFragment()
  const cbs = groupBlockCallbacks()
  appData.groups.forEach(group => {
    fragment.appendChild(createGroupBlock(group, appData.settings, cbs))
  })
  area.appendChild(fragment)

  // 分组拖拽排序
  Sortable.create(area, {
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
  saveData(appData).catch(() => { /* storage write failed silently */ })
  const block = document.querySelector(`[data-group-id="${CSS.escape(groupId)}"]`)
  if (!block) return
  block.querySelector('.group-collapse-btn')?.classList.toggle('collapsed', g.collapsed)
  block.querySelector('.cards-grid-wrap')?.classList.toggle('collapsed', g.collapsed)
}

function renderSearchResults(q: string): void {
  destroyGroupSortables()
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''
  const results = filterNavItems(appData, q)

  const head = document.createElement('div')
  head.className = 'section-head'
  head.innerHTML = `
    <span class="section-title">${t('searchResults')}</span>
    <div class="section-line"></div>
    <span class="section-badge">${t('searchResultCount', { count: String(results.length) })}</span>
  `
  area.appendChild(head)

  if (results.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty-state'
    empty.innerHTML = `<p>${t('searchEmpty', { query: escHtml(q) })}</p><p class="empty-hint">${t('searchEmptyHint')}</p>`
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
  await saveData(appData)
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
  await saveData(appData)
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
  await saveData(appData)
  renderGroups()
  showToast(t('toastGroupCreated', { name }))
}

async function renameGroup(groupId: string): Promise<void> {
  const group = appData.groups.find(g => g.id === groupId)
  if (!group) return
  const name = await groupModal.open('rename', group.name)
  if (!name) return
  group.name = name
  await saveData(appData)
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
  const ok = await confirmModal.open({
    title: t('deleteGroup'),
    message: group.items.length > 0
      ? t('deleteGroupConfirm', { name: group.name, count: String(group.items.length) })
      : t('deleteCardConfirmShort', { name: group.name }),
    confirmText: t('delete'),
    cancelText: t('cancel'),
    danger: true,
  })
  if (!ok) return
  appData.groups = appData.groups.filter(g => g.id !== groupId)
  await saveData(appData)
  renderGroups()
  showToast(t('toastGroupDeleted', { name: group.name }))
}

async function handleCardDrop(fromGroupId: string, itemId: string, toGroupId: string, toIndex: number): Promise<void> {
  const fromGroup = appData.groups.find(g => g.id === fromGroupId)
  const toGroup = appData.groups.find(g => g.id === toGroupId)
  if (!fromGroup || !toGroup) return
  const idx = fromGroup.items.findIndex(x => x.id === itemId)
  if (idx === -1) return
  const [item] = fromGroup.items.splice(idx, 1)
  toGroup.items.splice(Math.min(toIndex, toGroup.items.length), 0, item)
  await saveData(appData)
}

async function handleGroupDrop(groupId: string, newIndex: number): Promise<void> {
  const oldIndex = appData.groups.findIndex(g => g.id === groupId)
  if (oldIndex === -1 || oldIndex === newIndex) return
  const [group] = appData.groups.splice(oldIndex, 1)
  appData.groups.splice(newIndex, 0, group)
  appData.groups.forEach((g, i) => { g.order = i })
  await saveData(appData)
}

// ── Utilities ─────────────────────────────────────────────────────

function renderQuickLinksBar(): void {
  const el = document.getElementById('quickLinks')
  if (el) renderQuickLinks(el, { openLinkIn: appData.settings.openLinkIn, settings: appData.settings })
}

function updateUILocale(): void {
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  if (searchInput) {
    searchInput.placeholder = t('searchPlaceholder')
    searchInput.setAttribute('aria-label', t('searchAriaLabel'))
  }
  const addGroupBtn = document.getElementById('addGroupBtn')
  if (addGroupBtn) addGroupBtn.innerHTML = `<i class="ri-add-line" aria-hidden="true"></i> ${t('newGroup')}`
  const settingsBtn = document.getElementById('settingsBtn')
  if (settingsBtn) settingsBtn.setAttribute('title', t('settings'))
}

function updateDateMini(): void {
  const wrap = document.getElementById('dateMini')
  const textEl = document.getElementById('dateMiniText')
  if (!wrap || !textEl) return
  const now = new Date()
  const str = formatCalendarMini(now, getLocale())
  textEl.textContent = str
  wrap.setAttribute('title', str)
}

function resolveTheme(theme: 'dark' | 'light' | 'auto'): 'dark' | 'light' {
  if (theme === 'auto') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return theme
}

function applyTheme(): void {
  document.documentElement.dataset.theme = resolveTheme(appData.settings.theme)
  document.documentElement.dataset.gridBg = String(appData.settings.gridBg)
  document.documentElement.dataset.cardSize = appData.settings.cardSize
}

// Listen for system theme changes (applies when theme is 'auto')
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (appData?.settings.theme === 'auto') applyTheme()
})

let toastTimer: ReturnType<typeof setTimeout>
function showToast(msg: string): void {
  const el = document.getElementById('toastEl')!
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
}

function dataIODeps() {
  return {
    getAppData: () => appData,
    setAppData: (d: AppData) => { appData = d },
    importModeModal,
    showToast,
    onDataChanged: () => { renderGroups(); applyTheme(); settingsPanel.refresh(appData.settings) },
  }
}
