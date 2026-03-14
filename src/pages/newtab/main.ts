import { loadData, saveData, loadNotes } from '../../store/storage'
import { initLocale, t, getLocale } from '../../i18n'
import { formatCalendarMini } from '../../utils/time'
import { ClockWidget } from '../../components/ClockWidget'
import { BookmarkPickWidget } from '../../components/BookmarkPickWidget'
import { DailyWisdomWidget } from '../../components/DailyWisdomWidget'
import { NoteWidget } from '../../components/NoteWidget'
import { ReadLaterWidget } from '../../components/ReadLaterWidget'
import { filterNavItems } from '../../components/SearchBar'
import { createGroupBlock } from '../../components/GroupBlock'
import { createNavCard } from '../../components/NavCard'
import { AddCardModal } from '../../components/AddCardModal'
import { ConfirmModal } from '../../components/ConfirmModal'
import { GroupModal } from '../../components/GroupModal'
import { ImportModeModal } from '../../components/ImportModeModal'
import { SettingsPanel } from '../../components/SettingsPanel'
import { QuotesModal } from '../../components/QuotesModal'
import { renderQuickLinks } from '../../components/QuickLinks'
import { getQuotes, saveQuotes, DEFAULT_QUOTES } from '../../data/dailyWisdom'
import type { AppData, NavItem, NavGroup } from '../../types'

let appData: AppData
let modal: AddCardModal
let confirmModal: ConfirmModal
let groupModal: GroupModal
let importModeModal: ImportModeModal
let settingsPanel: SettingsPanel
let quotesModal: QuotesModal

async function init(): Promise<void> {
  const [loadedData, notes] = await Promise.all([loadData(), loadNotes()])
  appData = loadedData
  initLocale(appData.settings.language ?? 'auto')
  updateUILocale()
  updateDateMini()
  setInterval(updateDateMini, 60000)

  // Quick Links
  renderQuickLinks(document.getElementById('quickLinks')!, { openLinkIn: appData.settings.openLinkIn, settings: appData.settings })

  // Modals (create before widgets so DailyWisdom can open Quotes modal)
  modal = new AddCardModal(() => appData.settings)
  confirmModal = new ConfirmModal()
  groupModal = new GroupModal()
  importModeModal = new ImportModeModal()
  quotesModal = new QuotesModal({
    onSave: (quotes) => {
      saveQuotes(quotes)
      mountSidebarWidgets()
    },
    getDefaultQuotes: () => [...DEFAULT_QUOTES],
    confirm: (opts) => confirmModal.open(opts),
  })

  // Sidebar widgets
  const sidebar = document.getElementById('sidebar')!
  function mountSidebarWidgets(): void {
    sidebar.innerHTML = ''
    new ClockWidget(() => appData.settings).mount(sidebar)
    new NoteWidget(notes).mount(sidebar)
    new BookmarkPickWidget().mount(sidebar)
    new DailyWisdomWidget({ onManage: () => quotesModal.open(getQuotes()) }).mount(sidebar)
    new ReadLaterWidget({
      getOpenLinkIn: () => appData.settings.openLinkIn,
      confirm: (opts) => confirmModal.open(opts),
      onToast: showToast,
    }).mount(sidebar)
  }
  mountSidebarWidgets()

  // Settings panel
  settingsPanel = new SettingsPanel(appData.settings, {
    onExport: exportData,
    onImport: importData,
    onRefreshQuickLinks: () => {
      const el = document.getElementById('quickLinks')
      if (el) renderQuickLinks(el, { openLinkIn: appData.settings.openLinkIn, settings: appData.settings })
    },
    onSettingsChange: async (settings) => {
      const langChanged = settings.language !== appData.settings.language
      const prev = appData.settings
      appData.settings = { ...settings }
      await saveData(appData)
      if (langChanged) {
        initLocale(settings.language ?? 'auto')
        try { sessionStorage.setItem('lancerReopenSettings', '1') } catch { /* ignore */ }
        location.reload()
        return
      }
      const appearanceChanged = prev.theme !== settings.theme || prev.gridBg !== settings.gridBg ||
        prev.cardSize !== settings.cardSize || prev.iconStyle !== settings.iconStyle
      if (appearanceChanged) {
        applyTheme()
        renderGroups()
      }
      if (prev.openLinkIn !== settings.openLinkIn) {
        const quickLinksEl = document.getElementById('quickLinks')
        if (quickLinksEl) renderQuickLinks(quickLinksEl, { openLinkIn: settings.openLinkIn, settings })
      }
    }
  })

  // Search bar (debounced to avoid re-render on every keystroke)
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  let searchDebounce: ReturnType<typeof setTimeout> | null = null
  const SEARCH_DEBOUNCE_MS = 150
  function onSearchInput(): void {
    const q = searchInput.value.trim()
    if (searchDebounce) clearTimeout(searchDebounce)
    searchDebounce = setTimeout(() => {
      searchDebounce = null
      q ? renderSearchResults(q) : renderGroups()
    }, SEARCH_DEBOUNCE_MS)
  }
  searchInput.addEventListener('input', onSearchInput)
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && searchInput.value.trim()) {
      const q = encodeURIComponent(searchInput.value.trim())
      window.location.href = appData.settings.searchEngine + q
    }
    if (e.key === 'Escape') {
      searchInput.value = ''
      if (searchDebounce) clearTimeout(searchDebounce)
      searchDebounce = null
      renderGroups()
    }
  })

  // Global keyboard shortcuts
  document.addEventListener('keydown', e => {
    const tag = (document.activeElement as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
      e.preventDefault()
      searchInput.focus()
    }
  })

  // Allow Enter/Space to activate role="button" elements
  document.addEventListener('keydown', e => {
    const el = e.target as HTMLElement
    if (el.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      el.click()
    }
  })

  // Focus trap for open modal overlays
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return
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
  })

  // Settings btn
  document.getElementById('settingsBtn')!.addEventListener('click', () => {
    settingsPanel.toggle()
  })

  // New group btn
  document.getElementById('addGroupBtn')!.addEventListener('click', () => addGroup())

  applyTheme()
  renderGroups()

  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('lancerReopenSettings')) {
    try { sessionStorage.removeItem('lancerReopenSettings') } catch { /* ignore */ }
    settingsPanel.toggle()
  }
}

function updateUILocale(): void {
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  if (searchInput) searchInput.placeholder = t('searchPlaceholder')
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
  const lang = getLocale()
  const str = formatCalendarMini(now, lang)
  textEl.textContent = str
  wrap.setAttribute('title', str)
}

// ── Render ──────────────────────────────────────────────────────

function renderGroups(): void {
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''
  const fragment = document.createDocumentFragment()
  appData.groups.forEach(group => {
    const block = createGroupBlock(group, appData.settings, {
      onAddCard: (groupId) => openAddCardModal(groupId),
      onToggleCollapse: (groupId) => toggleGroupCollapse(groupId),
      onRenameGroup: (groupId) => renameGroup(groupId),
      onDeleteGroup: (groupId) => deleteGroup(groupId),
      onCardDrop: (fromGroupId, itemId, toGroupId, toIndex) => handleCardDrop(fromGroupId, itemId, toGroupId, toIndex),
      onEdit: (item) => openEditCardModal(item),
      onDelete: async (item) => {
        const ok = await confirmModal.open({
          title: t('delete'),
          message: t('deleteCardConfirm', { name: item.name }),
          confirmText: t('delete'),
          cancelText: t('cancel'),
          danger: true,
        })
        if (!ok) return
        appData.groups.forEach(g => {
          g.items = g.items.filter(x => x.id !== item.id)
        })
        await saveData(appData)
        renderGroups()
        showToast(t('toastDeleted', { name: item.name }))
      },
    })
    fragment.appendChild(block)
  })
  area.appendChild(fragment)
}

/** Toggle one group's collapse in-place (no full re-render). */
function toggleGroupCollapse(groupId: string): void {
  const g = appData.groups.find(x => x.id === groupId)
  if (!g) return
  g.collapsed = !g.collapsed
  saveData(appData)
  const block = document.querySelector(`[data-group-id="${groupId}"]`)
  if (!block) return
  const collapseBtn = block.querySelector('.group-collapse-btn')
  const grid = block.querySelector('.cards-grid')
  if (collapseBtn) collapseBtn.classList.toggle('collapsed', g.collapsed)
  if (grid) grid.classList.toggle('collapsed', g.collapsed)
}

function renderSearchResults(q: string): void {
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
    empty.innerHTML = `<p>${t('searchEmpty', { query: q })}</p><p class="empty-hint">${t('searchEmptyHint')}</p>`
    area.appendChild(empty)
    return
  }

  const grid = document.createElement('div')
  grid.className = 'cards-grid'
  results.forEach(({ item }) => {
    grid.appendChild(createNavCard(item, appData.settings, {
      onEdit: (i: NavItem) => openEditCardModal(i),
      onDelete: async (i: NavItem) => {
        const ok = await confirmModal.open({
          title: t('delete'),
          message: t('deleteCardConfirmShort', { name: i.name }),
          confirmText: t('delete'),
          cancelText: t('cancel'),
          danger: true,
        })
        if (!ok) return
        appData.groups.forEach(g => { g.items = g.items.filter(x => x.id !== i.id) })
        await saveData(appData)
        renderGroups()
      },
    }))
  })
  area.appendChild(grid)
}

// ── Modal helpers ────────────────────────────────────────────────

async function openAddCardModal(groupId: string): Promise<void> {
  const result = await modal.open('add')
  if (!result) return
  const group = appData.groups.find(g => g.id === groupId)
  if (!group) return
  group.items.push({
    id: `i_${Date.now()}`,
    name: result.name,
    url: result.url,
    desc: result.desc,
    icon: result.icon,
    faviconSource: result.faviconSource,
    createdAt: Date.now(),
  })
  await saveData(appData)
  renderGroups()
  showToast(t('toastCardAdded', { name: result.name }))
}

async function openEditCardModal(item: NavItem): Promise<void> {
  const result = await modal.open('edit', item)
  if (!result) return
  appData.groups.forEach(g => {
    const idx = g.items.findIndex(x => x.id === item.id)
    if (idx !== -1) {
      g.items[idx] = { ...g.items[idx], ...result }
    }
  })
  await saveData(appData)
  renderGroups()
  showToast(t('toastCardUpdated', { name: result.name }))
}

// ── Group management ─────────────────────────────────────────────

async function addGroup(): Promise<void> {
  const name = await groupModal.open('add')
  if (!name) return
  const maxOrder = Math.max(0, ...appData.groups.map(g => g.order))
  const newGroup: NavGroup = {
    id: `g_${Date.now()}`,
    name,
    collapsed: false,
    order: maxOrder + 1,
    items: [],
  }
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
  renderGroups()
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
  const insertIdx = Math.min(toIndex, toGroup.items.length)
  toGroup.items.splice(insertIdx, 0, item)
  await saveData(appData)
}

// ── Import / Export ──────────────────────────────────────────────

async function exportData(): Promise<void> {
  const json = JSON.stringify(appData, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `lancer-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  showToast(t('toastExported'))
}

async function importData(): Promise<void> {
  const mode = await importModeModal.open()
  if (mode === null) return

  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    const text = await file.text()
    try {
      const imported = JSON.parse(text) as Partial<AppData>
      if (!imported.groups || !Array.isArray(imported.groups)) throw new Error('Invalid format')

      if (mode === 'overwrite') {
        appData = {
          version: imported.version ?? appData.version,
          settings: { ...appData.settings, ...imported.settings },
          groups: imported.groups.map(g => ({
            id: g.id ?? `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: g.name ?? '',
            collapsed: g.collapsed ?? false,
            order: g.order ?? 0,
            items: Array.isArray(g.items) ? g.items : [],
          })),
        }
      } else {
        // Merge: by group name, merge items (by id dedup)
        const mergedGroups = [...appData.groups]
        for (const g of imported.groups) {
          const name = g.name ?? ''
          const existing = mergedGroups.find(x => x.name === name)
          const items = Array.isArray(g.items) ? g.items : []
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
        appData = { ...appData, groups: mergedGroups, settings: { ...appData.settings, ...imported.settings } }
      }
      await saveData(appData)
      renderGroups()
      applyTheme()
      showToast(t('toastImported'))
    } catch {
      showToast(t('toastImportFailed'))
    }
  })
  input.click()
}

// ── Theme ────────────────────────────────────────────────────────

function applyTheme(): void {
  document.documentElement.dataset.theme = appData.settings.theme
  document.documentElement.dataset.gridBg = String(appData.settings.gridBg)
  document.documentElement.dataset.cardSize = appData.settings.cardSize
}

// ── Toast ────────────────────────────────────────────────────────

let toastTimer: ReturnType<typeof setTimeout>
function showToast(msg: string): void {
  const el = document.getElementById('toastEl')!
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
}

// ── Boot ─────────────────────────────────────────────────────────
init().catch(console.error)
