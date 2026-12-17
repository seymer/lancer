import '../../styles/remixicon.css'
import type { ReadLaterGroup, ReadLaterItem, ReadLaterData } from '../../types'
import { genId, getReadLaterData, saveReadLaterData, loadData } from '../../store/storage'
import { initLocale, t } from '../../i18n'
import { escHtml, escAttr } from '../../utils/escHtml'
import { closeExtraNewTabs } from '../../utils/tabCleanup'
import { filterOpenableUrls, normalizeLinkForMatch } from '../../utils/openLink'
import { applyGlassIntensity } from '../../utils/appearance'

/* ── DOM refs ── */
const $ = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null

const viewMain = $<HTMLDivElement>('viewMain')
const viewSelect = $<HTMLDivElement>('viewSelect')

const tabCard = $<HTMLDivElement>('tabCard')
const tabFaviconWrap = $<HTMLDivElement>('tabFaviconWrap')
const tabFavicon = $<HTMLImageElement>('tabFavicon')
const tabTitle = $<HTMLDivElement>('tabTitle')
const tabUrl = $<HTMLDivElement>('tabUrl')
const tabCount = $<HTMLSpanElement>('tabCount')

const btnCurrent = $<HTMLButtonElement>('btnCurrent')
const btnSelect = $<HTMLButtonElement>('btnSelect')
const btnAll = $<HTMLButtonElement>('btnAll')
const btnRestore = $<HTMLButtonElement>('btnRestore')
const btnCloseDupes = $<HTMLButtonElement>('btnCloseDupes')
const viewDupes = $<HTMLDivElement>('viewDupes')
const btnDupesBack = $<HTMLButtonElement>('btnDupesBack')
const btnDupesConfirm = $<HTMLButtonElement>('btnDupesConfirm')
const lblDupesTitle = $<HTMLSpanElement>('lblDupesTitle')
const lblDupesConfirm = $<HTMLSpanElement>('lblDupesConfirm')
const dupesList = $<HTMLUListElement>('dupesList')
const toast = $<HTMLDivElement>('toast')

const lblCurrent = $<HTMLSpanElement>('lblCurrent')
const lblCurrentSub = $<HTMLSpanElement>('lblCurrentSub')
const lblSelect = $<HTMLSpanElement>('lblSelect')
const lblSelectSub = $<HTMLSpanElement>('lblSelectSub')
const lblAll = $<HTMLSpanElement>('lblAll')
const lblAllSub = $<HTMLSpanElement>('lblAllSub')
const lblRestore = $<HTMLSpanElement>('lblRestore')
const lblRestoreSub = $<HTMLSpanElement>('lblRestoreSub')
const lblCloseDupes = $<HTMLSpanElement>('lblCloseDupes')
const lblCloseDupesSub = $<HTMLSpanElement>('lblCloseDupesSub')

const btnBack = $<HTMLButtonElement>('btnBack')
const lblSelectTitle = $<HTMLSpanElement>('lblSelectTitle')
const btnSelAll = $<HTMLButtonElement>('btnSelAll')
const btnSelInvert = $<HTMLButtonElement>('btnSelInvert')
const groupSelect = $<HTMLSelectElement>('groupSelect')
const lblGroupSelect = $<HTMLLabelElement>('lblGroupSelect')
const groupNameWrap = $<HTMLDivElement>('groupNameWrap')
const lblGroupName = $<HTMLLabelElement>('lblGroupName')
const groupNameInput = $<HTMLInputElement>('groupNameInput')
const chkDedupe = $<HTMLInputElement>('chkDedupe')
const lblDedupe = $<HTMLSpanElement>('lblDedupe')
const tabSummary = $<HTMLSpanElement>('tabSummary')
const tabList = $<HTMLUListElement>('tabList')
const btnSaveSelected = $<HTMLButtonElement>('btnSaveSelected')
const lblSaveSelected = $<HTMLSpanElement>('lblSaveSelected')

/* ── State ── */
interface TabInfo {
  id: number
  url: string
  title: string
  favIconUrl?: string
  windowId: number
  active: boolean
}
interface TabGroup {
  key: string
  tabs: TabInfo[]
  representative: TabInfo
  count: number
}

let allTabs: TabInfo[] = []
let tabGroups: TabGroup[] = []
let selectedIds = new Set<number>()
let existingUrls = new Set<string>()
let existingGroups: ReadLaterGroup[] = []
let selectViewTrigger: HTMLElement | null = null

const NEW_GROUP_VALUE = '__new__'

function formatGroupLabel(group: ReadLaterGroup, index: number): string {
  if (group.name) return group.name
  const d = new Date(group.addedAt)
  const stamp = Number.isNaN(d.getTime())
    ? String(group.addedAt)
    : d.toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  return stamp || `${t('readLaterUngrouped')} ${index + 1}`
}

function renderGroupOptions(): void {
  if (!groupSelect) return
  groupSelect.innerHTML = ''
  const newOption = document.createElement('option')
  newOption.value = NEW_GROUP_VALUE
  newOption.textContent = t('popupGroupNew')
  groupSelect.appendChild(newOption)
  existingGroups.forEach((group, i) => {
    const option = document.createElement('option')
    option.value = group.id
    option.textContent = formatGroupLabel(group, i)
    groupSelect.appendChild(option)
  })
  groupSelect.value = NEW_GROUP_VALUE
  toggleNewGroupField()
}

function toggleNewGroupField(): void {
  const isNew = groupSelect?.value === NEW_GROUP_VALUE
  groupNameWrap?.classList.toggle('hidden', !isNew)
  if (isNew) groupNameInput?.focus()
}

function setDisabled(button: HTMLButtonElement | null, disabled: boolean): void {
  if (!button) return
  button.disabled = disabled
  button.classList.toggle('is-disabled', disabled)
}

/** Compare saved/tab URLs with the same normalization used for duplicate grouping. */
function normalizedUrlSet(urls: string[]): Set<string> {
  return new Set(urls.map(url => normalizeLinkForMatch(url)))
}

interface DuplicateGroup {
  keeper: TabInfo
  closing: TabInfo[]
}

/** Group duplicate tabs, preferring the active tab as the one to keep. */
function findDuplicateGroups(tabs: TabInfo[]): DuplicateGroup[] {
  const groups = new Map<string, TabInfo[]>()
  for (const tab of tabs) {
    const key = normalizeLinkForMatch(tab.url)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(tab)
  }
  const dupes: DuplicateGroup[] = []
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const keeper = group.find(tab => tab.active) ?? group[0]
    dupes.push({ keeper, closing: group.filter(tab => tab.id !== keeper.id) })
  }
  return dupes
}

function findDuplicateTabIds(tabs: TabInfo[]): number[] {
  return findDuplicateGroups(tabs).flatMap(g => g.closing.map(t => t.id))
}

/* ── Retry wrapper for tab operations ── */
async function retryTabOperation<T>(fn: () => Promise<T>, maxRetries = 3, delay = 100): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (err) {
      const msg = (err as Error).message || ''
      if (msg.includes('user may be dragging') && i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay * (i + 1)))
        continue
      }
      throw err
    }
  }
  throw new Error('Tab operation failed after retries')
}

/* ── Time ago ── */
function timeAgo(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000)
  if (diff < 60) return t('popupTimeJustNow')
  if (diff < 3600) return t('popupTimeMinutes', { n: Math.floor(diff / 60) })
  if (diff < 86400) return t('popupTimeHours', { n: Math.floor(diff / 3600) })
  return t('popupTimeDays', { n: Math.floor(diff / 86400) })
}

/* ── Init ── */
const BLOCKED_SCHEMES = ['chrome://', 'chrome-extension://', 'edge://', 'edge-extension://', 'about:', 'brave://']

function isBlockedUrl(url: string): boolean {
  return BLOCKED_SCHEMES.some(s => url.startsWith(s))
}

async function init() {
  const data = await loadData()
  await initLocale(data.settings.language ?? 'auto')
  const themeSetting = data.settings.theme ?? 'dark'
  const resolvedTheme = themeSetting === 'auto'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : themeSetting
  document.documentElement.dataset.theme = resolvedTheme
  try { localStorage.setItem('lancer:theme', resolvedTheme) } catch { /* private mode */ }
  applyGlassIntensity(data.settings.glassIntensity)

  setDisabled(btnCurrent, true)
  setDisabled(btnRestore, true)
  setDisabled(btnSaveSelected, true)
  setDisabled(btnCloseDupes, true)
  await applyLabels()
  await showCurrentTab()
  await showRestoreButton()
}

async function applyLabels() {
  if (lblCurrent) lblCurrent.textContent = t('popupSaveCurrent')
  if (lblCurrentSub) lblCurrentSub.textContent = t('popupSaveCurrentSub')
  if (lblSelect) lblSelect.textContent = t('popupSelectTabs')
  if (lblSelectSub) lblSelectSub.textContent = t('popupSelectTabsSub')
  if (lblAll) lblAll.textContent = t('popupSaveAll')
  if (lblRestore) lblRestore.textContent = t('popupRestoreLast')
  if (lblCloseDupes) lblCloseDupes.textContent = t('popupCloseDuplicates')
  if (lblDupesTitle) lblDupesTitle.textContent = t('popupDupesTitle')
  if (lblDupesConfirm) lblDupesConfirm.textContent = t('popupDupesConfirm')
  if (btnDupesBack) btnDupesBack.setAttribute('aria-label', t('back'))

  if (lblSelectTitle) lblSelectTitle.textContent = t('readLaterSelectTabsTitle')
  if (btnSelAll) btnSelAll.textContent = t('readLaterSelectAll')
  if (btnSelInvert) btnSelInvert.textContent = t('readLaterSelectInvert')
  if (lblDedupe) lblDedupe.textContent = t('popupDedupeLabel')
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaveSelectedShort', { count: 0 })
  if (btnBack) btnBack.setAttribute('aria-label', t('back'))
  if (lblGroupSelect) lblGroupSelect.textContent = t('popupGroupSelectLabel')
  if (lblGroupName) lblGroupName.textContent = t('readLaterNewGroupName')
  if (groupNameInput) {
    groupNameInput.placeholder = t('readLaterGroupNamePlaceholder')
    groupNameInput.setAttribute('aria-labelledby', 'lblGroupName')
  }

  if (typeof chrome !== 'undefined' && chrome.tabs) {
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const valid = tabs.filter(tab => tab.id != null && tab.url && !isBlockedUrl(tab.url))
    const validCount = valid.length
    if (tabCount) tabCount.textContent = t('popupTabCount', { count: validCount })
    if (lblAllSub) lblAllSub.textContent = t('popupSaveAllSub', { count: validCount })

    const dupeCount = findDuplicateTabIds(valid.map(tab => ({
      id: tab.id!, url: tab.url!, title: tab.title || tab.url!, favIconUrl: tab.favIconUrl,
      windowId: tab.windowId ?? 0, active: !!tab.active,
    }))).length
    setDisabled(btnCloseDupes, dupeCount === 0)
    if (lblCloseDupesSub) {
      lblCloseDupesSub.textContent = dupeCount > 0
        ? t('popupCloseDuplicatesSub', { count: String(dupeCount) })
        : t('popupNoDuplicates')
    }
  } else {
    if (tabCount) tabCount.textContent = ''
    if (lblAllSub) lblAllSub.textContent = ''
    setDisabled(btnCloseDupes, true)
    if (lblCloseDupesSub) lblCloseDupesSub.textContent = ''
  }

  // Shortcut hints live in tooltips so the compact popup stays uncluttered.
  if (btnCurrent) btnCurrent.title = `${t('popupSaveCurrent')} (S)`
  if (btnRestore) btnRestore.title = `${t('popupRestoreLast')} (R)`
  if (btnSelect) btnSelect.title = `${t('popupSelectTabs')} (T)`
  if (btnAll) btnAll.title = `${t('popupSaveAll')} (A)`
  if (btnCloseDupes) btnCloseDupes.title = `${t('popupCloseDuplicates')} (D)`
}

async function showCurrentTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    if (tabFavicon) tabFavicon.style.display = 'none'
    if (tabTitle) tabTitle.textContent = t('popupTabPreview')
    if (tabUrl) tabUrl.textContent = t('popupExtensionOnly')
    tabCard?.classList.add('is-invalid')
    setDisabled(btnCurrent, true)
    return
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab) return

    const isValid = tab.url && !isBlockedUrl(tab.url)
    if (tabTitle) tabTitle.textContent = tab.title || tab.url || ''

    if (tab.url) {
      try {
        const u = new URL(tab.url)
        if (tabUrl) tabUrl.textContent = u.hostname.replace(/^www\./, '')
      } catch {
        if (tabUrl) tabUrl.textContent = tab.url
      }
    }

    if (tab.favIconUrl && /^(https?:|chrome:|chrome-extension:)/i.test(tab.favIconUrl)) {
      if (tabFavicon) {
        tabFavicon.src = tab.favIconUrl
        tabFavicon.onerror = () => {
          tabFavicon.style.display = 'none'
          showFaviconFallback(tab.url || '')
        }
      }
    } else {
      if (tabFavicon) tabFavicon.style.display = 'none'
      showFaviconFallback(tab.url || '')
    }

    setDisabled(btnCurrent, !isValid)
    if (!isValid) {
      tabCard?.classList.add('is-invalid')
      showToast(t('popupNoValidTab'), 'error')
    }
  } catch {
    if (tabFavicon) tabFavicon.style.display = 'none'
    if (tabTitle) tabTitle.textContent = '—'
  }
}

function showFaviconFallback(url: string) {
  if (!tabFaviconWrap) return
  try {
    const letter = new URL(url).hostname.charAt(0).toUpperCase()
    tabFaviconWrap.textContent = letter || '?'
  } catch {
    tabFaviconWrap.textContent = '?'
  }
}

/* ── Restore last saved ── */
type LastSaved =
  | { type: 'group'; group: ReadLaterGroup; addedAt: number }
  | { type: 'ungrouped'; item: ReadLaterItem; addedAt: number }

function findLastSaved(data: ReadLaterData): LastSaved | null {
  let lastGroup: ReadLaterGroup | null = null
  for (const g of data.groups) {
    if (!lastGroup || g.addedAt > lastGroup.addedAt) lastGroup = g
  }
  let lastItem: ReadLaterItem | null = null
  for (const item of data.ungrouped) {
    if (!lastItem || item.addedAt > lastItem.addedAt) lastItem = item
  }

  if (!lastGroup && !lastItem) return null
  if (lastGroup && !lastItem) return { type: 'group', group: lastGroup, addedAt: lastGroup.addedAt }
  if (!lastGroup && lastItem) return { type: 'ungrouped', item: lastItem, addedAt: lastItem.addedAt }
  if (lastGroup!.addedAt >= lastItem!.addedAt) return { type: 'group', group: lastGroup!, addedAt: lastGroup!.addedAt }
  return { type: 'ungrouped', item: lastItem!, addedAt: lastItem!.addedAt }
}

async function showRestoreButton() {
  const data = await getReadLaterData()
  const last = findLastSaved(data)

  if (!last) {
    if (lblRestoreSub) lblRestoreSub.textContent = t('popupRestoreNoData')
    setDisabled(btnRestore, true)
    return
  }

  setDisabled(btnRestore, false)
  const time = timeAgo(last.addedAt)
  if (last.type === 'group') {
    if (lblRestoreSub) lblRestoreSub.textContent = t('popupRestoreLastSub', { count: last.group.items.length, time })
  } else {
    if (lblRestoreSub) lblRestoreSub.textContent = t('popupRestoreLastSingle', { time })
  }
}

async function restoreLast() {
  await readyPromise
  if (btnRestore?.disabled) return

  const data = await getReadLaterData()
  const last = findLastSaved(data)
  if (!last) return

  if (last.type === 'group') {
    const urls = await filterOpenableUrls(last.group.items.map(item => item.url))
    await retryTabOperation(() => Promise.all(urls.map(url => chrome.tabs.create({ url, active: false }))))
    data.groups = data.groups.filter(g => g.id !== last.group.id)
  } else {
    const [url] = await filterOpenableUrls([last.item.url])
    if (url) await retryTabOperation(() => chrome.tabs.create({ url, active: false }))
    data.ungrouped = data.ungrouped.filter(item => item.id !== last.item.id)
  }

  await saveReadLaterData(data)

  btnRestore?.classList.add('is-success')
  const icon = btnRestore?.querySelector('i')
  if (icon) icon.className = 'ri-check-line'
  if (lblRestore) lblRestore.textContent = t('popupRestored')
  if (lblRestoreSub) lblRestoreSub.textContent = ''

  setTimeout(() => window.close(), 500)
}

/* ── Toast ── */
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(msg: string, type: 'success' | 'error' = 'success') {
  if (!toast) return
  toast.textContent = msg
  toast.className = 'popup-toast is-visible'
  toast.classList.add(type === 'success' ? 'is-success' : 'is-error')
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 4000)
}

/* ── Save current tab ── */
async function saveCurrent() {
  await readyPromise
  if (btnCurrent?.disabled) return
  setDisabled(btnCurrent, true)
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url || isBlockedUrl(tab.url)) return

  const data = await getReadLaterData()
  const currentUrl = normalizeLinkForMatch(tab.url)
  const alreadySaved = normalizedUrlSet([
    ...data.ungrouped.map(x => x.url),
    ...data.groups.flatMap(g => g.items.map(x => x.url)),
  ]).has(currentUrl)

  btnCurrent?.classList.add('is-success')
  const icon = btnCurrent?.querySelector('i')
  if (icon) icon.className = 'ri-check-line'

  if (!alreadySaved) {
    const item: ReadLaterItem = {
      id: genId(),
      url: tab.url,
      title: tab.title || tab.url,
      addedAt: Date.now(),
    }
    data.ungrouped.push(item)
    await saveReadLaterData(data)
  }

  if (lblCurrent) lblCurrent.textContent = t(alreadySaved ? 'popupAlreadySaved' : 'popupSaved')
  if (lblCurrentSub) lblCurrentSub.textContent = ''

  // A duplicate is not saved, so keep the tab open rather than closing it.
  if (!alreadySaved) await retryTabOperation(() => chrome.tabs.remove(tab.id!))
  setTimeout(() => window.close(), 350)
}

/* ── Save all tabs ── */
async function saveAll() {
  await readyPromise
  if (btnAll?.disabled) return
  setDisabled(btnAll, true)
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const valid = tabs.filter(tab => tab.url && !isBlockedUrl(tab.url))
  if (valid.length === 0) {
    // Only dashboard tabs open — there is nothing to save, but they still
    // need cleaning up before the popup closes.
    const closed = await closeExtraNewTabs()
    if (closed.length > 0) showToast(t('popupClosedNewTabs', { count: String(closed.length) }))
    window.close()
    return
  }

  const data = await getReadLaterData()
  const savedUrls = normalizedUrlSet([
    ...data.ungrouped.map(x => x.url),
    ...data.groups.flatMap(g => g.items.map(x => x.url)),
  ])
  const toSave = valid.filter(tab => !savedUrls.has(normalizeLinkForMatch(tab.url!)))
  const seenUrls = new Set<string>()
  const dedupedToSave = toSave.filter(tab => {
    const key = normalizeLinkForMatch(tab.url!)
    if (seenUrls.has(key)) return false
    seenUrls.add(key)
    return true
  })

  // The popup is not hosted in a newtab, so every dashboard tab can be closed.
  const idsToClose = tabs
    .filter(tab => tab.url && !isBlockedUrl(tab.url))
    .map(tab => tab.id)
    .filter((id): id is number => id != null)

  if (dedupedToSave.length > 0) {
    const group: ReadLaterGroup = {
      id: genId(),
      addedAt: Date.now(),
      items: dedupedToSave.map(tab => ({
        id: genId(),
        url: tab.url!,
        title: tab.title || tab.url!,
      })),
    }
    data.groups.push(group)
    await saveReadLaterData(data)
  }

  btnAll?.classList.add('is-success')
  const icon = btnAll?.querySelector('i')
  if (icon) icon.className = 'ri-check-line'
  if (lblAll) lblAll.textContent = t('popupSaved')
  if (lblAllSub) lblAllSub.textContent = ''

  if (idsToClose.length > 0) {
    await retryTabOperation(() => chrome.tabs.remove(idsToClose))
  }
  const closed = await closeExtraNewTabs()
  if (closed.length > 0) showToast(t('popupClosedNewTabs', { count: String(closed.length) }))
  window.close()
}

/* ── Select tabs view ── */
async function openSelectView() {
  await readyPromise
  selectViewTrigger = document.activeElement as HTMLElement | null
  const [tabs, data] = await Promise.all([
    chrome.tabs.query({ currentWindow: true }),
    getReadLaterData(),
  ])
  existingUrls = normalizedUrlSet([
    ...data.ungrouped.map(x => x.url),
    ...data.groups.flatMap(g => g.items.map(x => x.url)),
  ])
  existingGroups = data.groups
  renderGroupOptions()
  allTabs = tabs
    .filter(tab => tab.id != null && tab.url && !isBlockedUrl(tab.url))
    .map(tab => ({
      id: tab.id!,
      url: tab.url!,
      title: tab.title || tab.url!,
      favIconUrl: tab.favIconUrl,
      windowId: tab.windowId ?? 0,
      active: !!tab.active,
    }))

  // Collapse tabs with the same URL into one row; one row = all its copies.
  const grouped = new Map<string, TabInfo[]>()
  for (const tab of allTabs) {
    const key = normalizeLinkForMatch(tab.url)
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(tab)
  }
  tabGroups = [...grouped.entries()].map(([key, list]) => ({
    key,
    tabs: list,
    representative: list.find(t => t.active) ?? list[0],
    count: list.length,
  }))

  selectedIds = new Set(allTabs.map(t => t.id))
  renderTabList()
  updateSaveLabel()
  updateSummary()

  viewMain?.classList.add('hidden')
  viewSelect?.classList.remove('hidden')
  if (groupNameInput) groupNameInput.value = ''
  btnBack?.focus()
}

function updateSummary(): void {
  if (!tabSummary) return
  const dupes = allTabs.length - tabGroups.length
  tabSummary.textContent = dupes > 0
    ? t('popupTabSummary', { count: String(allTabs.length), dupes: String(dupes) })
    : t('popupTabSummaryNoDupes', { count: String(allTabs.length) })
}

function groupChecked(group: TabGroup): boolean {
  return group.tabs.every(tab => selectedIds.has(tab.id))
}

function renderTabList() {
  if (!tabList) return
  const active = document.activeElement as HTMLElement | null
  const focusedRow = active?.closest<HTMLElement>('.popup-select-row')
  const focusedKey = focusedRow?.dataset.groupKey
  const focusedControl = active?.classList.contains('popup-select-checkbox')
    ? 'checkbox'
    : active?.classList.contains('popup-select-row-title') ? 'title' : null
  tabList.innerHTML = ''
  for (const group of tabGroups) {
    const tab = group.representative
    const checked = groupChecked(group)
    const li = document.createElement('li')
    li.className = 'popup-select-row' + (checked ? ' is-checked' : '')
    li.dataset.groupKey = group.key

    li.innerHTML = `
      <label class="popup-select-check">
        <input type="checkbox" class="popup-select-checkbox">
        <span class="popup-select-cb" aria-hidden="true"><i class="ri-check-line"></i></span>
      </label>
      ${tab.favIconUrl ? `<img class="popup-select-row-favicon" width="14" height="14" src="${escAttr(tab.favIconUrl)}" alt="">` : ''}
      <button type="button" class="popup-select-row-title" title="${escAttr(t('popupGoToTab'))}: ${escAttr(tab.title)}" aria-label="${escAttr(t('popupGoToTab'))}: ${escAttr(tab.title)}">${escHtml(tab.title)}</button>
      ${group.count > 1 ? `<span class="popup-select-dupe-badge">${group.count}x</span>` : ''}
      ${existingUrls.has(normalizeLinkForMatch(tab.url)) ? `<span class="popup-select-saved-badge">${escHtml(t('popupSavedBadge'))}</span>` : ''}
    `
    const checkbox = li.querySelector<HTMLInputElement>('.popup-select-checkbox')!
    checkbox.checked = checked
    checkbox.setAttribute('aria-label', `${t('popupSelectTabs')}: ${tab.title}`)
    checkbox.addEventListener('change', () => toggleGroup(group, li))
    const favicon = li.querySelector<HTMLElement>('.popup-select-row-favicon')
    if (favicon) favicon.addEventListener('error', () => { favicon.style.display = 'none' })
    const titleButton = li.querySelector<HTMLButtonElement>('.popup-select-row-title')
    titleButton?.addEventListener('click', async (e) => {
      e.stopPropagation()
      try {
        await chrome.tabs.update(tab.id, { active: true })
        await chrome.windows.update(tab.windowId, { focused: true })
      } catch { /* tab may have closed */ }
    })
    li.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.popup-select-check, .popup-select-row-title')) return
      toggleGroup(group, li)
    })
    tabList.appendChild(li)
  }
  if (focusedKey) {
    const row = tabList.querySelector<HTMLElement>(`.popup-select-row[data-group-key="${CSS.escape(focusedKey)}"]`)
    const selector = focusedControl === 'title' ? '.popup-select-row-title' : '.popup-select-checkbox'
    row?.querySelector<HTMLElement>(selector)?.focus()
  }
}

/** One row represents every tab with that URL; toggling selects the whole group. */
function toggleGroup(group: TabGroup, row: HTMLElement): void {
  const checked = !groupChecked(group)
  for (const tab of group.tabs) {
    if (checked) selectedIds.add(tab.id)
    else selectedIds.delete(tab.id)
  }
  row.classList.toggle('is-checked', checked)
  const checkbox = row.querySelector<HTMLInputElement>('.popup-select-checkbox')
  if (checkbox) checkbox.checked = checked
  updateSaveLabel()
}

function selectAll(): void {
  selectedIds = new Set(allTabs.map(tab => tab.id))
  tabList?.querySelectorAll<HTMLElement>('.popup-select-row').forEach(row => {
    row.classList.add('is-checked')
    const checkbox = row.querySelector<HTMLInputElement>('.popup-select-checkbox')
    if (checkbox) checkbox.checked = true
  })
  updateSaveLabel()
}

function invertSelection(): void {
  const wasChecked = tabGroups.map(group => groupChecked(group))
  const next = new Set<number>()
  tabGroups.forEach((group, i) => {
    if (!wasChecked[i]) group.tabs.forEach(tab => next.add(tab.id))
  })
  selectedIds = next
  renderTabList()
  updateSaveLabel()
}

function updateSaveLabel() {
  const selected = allTabs.filter(tab => selectedIds.has(tab.id))
  const toSave = chkDedupe?.checked
    ? selected.filter(tab => !existingUrls.has(normalizeLinkForMatch(tab.url)))
    : selected
  const count = new Set(toSave.map(tab => normalizeLinkForMatch(tab.url))).size
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaveSelectedShort', { count })
  setDisabled(btnSaveSelected, selectedIds.size === 0)
}

async function saveSelected() {
  if (selectedIds.size === 0) return
  if (btnSaveSelected?.disabled) return
  setDisabled(btnSaveSelected, true)

  const selected = allTabs.filter(tab => selectedIds.has(tab.id))
  const data = await getReadLaterData()
  const targetGroupId = groupSelect?.value ?? NEW_GROUP_VALUE
  const groupName = targetGroupId === NEW_GROUP_VALUE ? (groupNameInput?.value.trim() ?? '') : ''

  let toSave = selected
  if (chkDedupe?.checked) {
    toSave = selected.filter(tab => !existingUrls.has(normalizeLinkForMatch(tab.url)))
  }
  // 当前 tabs 去重（总是执行）
  const seenUrls = new Set<string>()
  const dedupedToSave = toSave.filter(tab => {
    const key = normalizeLinkForMatch(tab.url)
    if (seenUrls.has(key)) return false
    seenUrls.add(key)
    return true
  })

  if (dedupedToSave.length > 0) {
    const newItems = dedupedToSave.map(tab => ({
      id: genId(),
      url: tab.url,
      title: tab.title,
    }))
    const targetGroup = targetGroupId !== NEW_GROUP_VALUE
      ? data.groups.find(g => g.id === targetGroupId)
      : undefined
    if (targetGroup) {
      targetGroup.items.push(...newItems)
    } else {
      const group: ReadLaterGroup = {
        id: genId(),
        name: groupName || undefined,
        addedAt: Date.now(),
        items: newItems,
      }
      data.groups.push(group)
    }
    await saveReadLaterData(data)
  }

  btnSaveSelected?.classList.add('is-success')
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaved')

  const ids = selected.map(tab => tab.id)
  await retryTabOperation(() => chrome.tabs.remove(ids))
  const closed = await closeExtraNewTabs()
  if (closed.length > 0) showToast(t('popupClosedNewTabs', { count: String(closed.length) }))
  window.close()
}

let pendingDupeGroups: DuplicateGroup[] = []

async function openDupesView(): Promise<void> {
  await readyPromise
  if (btnCloseDupes?.disabled) return
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const valid: TabInfo[] = tabs
    .filter(tab => tab.id != null && tab.url && !isBlockedUrl(tab.url))
    .map(tab => ({
      id: tab.id!, url: tab.url!, title: tab.title || tab.url!, favIconUrl: tab.favIconUrl,
      windowId: tab.windowId ?? 0, active: !!tab.active,
    }))
  pendingDupeGroups = findDuplicateGroups(valid)
  if (pendingDupeGroups.length === 0) {
    await applyLabels()
    return
  }
  renderDupesList()
  viewMain?.classList.add('hidden')
  viewDupes?.classList.remove('hidden')
  btnDupesBack?.focus()
}

function renderDupesList(): void {
  if (!dupesList) return
  dupesList.innerHTML = ''
  for (const group of pendingDupeGroups) {
    const head = document.createElement('li')
    head.className = 'popup-dupes-group'
    head.innerHTML = `<span class="popup-dupes-url">${escHtml(group.keeper.title)}</span>`
    dupesList.appendChild(head)

    const keep = document.createElement('li')
    keep.className = 'popup-dupes-row is-keep'
    keep.innerHTML = `
      <i class="ri-pin-line" aria-hidden="true"></i>
      <span class="popup-dupes-label">${escHtml(t('popupDupesKeep'))}</span>
      <span class="popup-dupes-title">${escHtml(group.keeper.title)}</span>
    `
    dupesList.appendChild(keep)

    for (const tab of group.closing) {
      const row = document.createElement('li')
      row.className = 'popup-dupes-row is-close'
      row.innerHTML = `
        <i class="ri-close-line" aria-hidden="true"></i>
        <span class="popup-dupes-label">${escHtml(t('popupDupesClose'))}</span>
        <span class="popup-dupes-title">${escHtml(tab.title)}</span>
      `
      dupesList.appendChild(row)
    }
  }
  const count = pendingDupeGroups.reduce((n, g) => n + g.closing.length, 0)
  if (lblDupesConfirm) lblDupesConfirm.textContent = t('popupDupesConfirm', { count: String(count) })
  setDisabled(btnDupesConfirm, count === 0)
}

function closeDupesView(): void {
  viewDupes?.classList.add('hidden')
  viewMain?.classList.remove('hidden')
  btnCloseDupes?.focus()
  pendingDupeGroups = []
}

async function confirmCloseDuplicates(): Promise<void> {
  const ids = pendingDupeGroups.flatMap(g => g.closing.map(tab => tab.id))
  if (ids.length === 0 || btnDupesConfirm?.disabled) return
  setDisabled(btnDupesConfirm, true)
  await retryTabOperation(() => chrome.tabs.remove(ids))
  showToast(t('popupClosedDuplicates', { count: String(ids.length) }))
  closeDupesView()
  await applyLabels()
}

function goBack() {
  viewSelect?.classList.add('hidden')
  viewMain?.classList.remove('hidden')
  selectViewTrigger?.focus()
  selectViewTrigger = null
}

/* ── Events ── */
btnCurrent?.addEventListener('click', saveCurrent)
btnAll?.addEventListener('click', saveAll)
btnSelect?.addEventListener('click', openSelectView)
btnRestore?.addEventListener('click', restoreLast)
btnCloseDupes?.addEventListener('click', () => { void openDupesView() })
btnDupesBack?.addEventListener('click', closeDupesView)
btnDupesConfirm?.addEventListener('click', () => { void confirmCloseDuplicates() })
btnBack?.addEventListener('click', goBack)
btnSelAll?.addEventListener('click', selectAll)
btnSelInvert?.addEventListener('click', invertSelection)
chkDedupe?.addEventListener('change', updateSaveLabel)
groupSelect?.addEventListener('change', toggleNewGroupField)
btnSaveSelected?.addEventListener('click', saveSelected)

/* ── Keyboard shortcuts ──
   Plain single-key shortcuts (no Ctrl/Cmd/Alt) cannot collide with browser
   shortcuts like Ctrl+D, Ctrl+T or Ctrl+W. They are ignored while typing. */
let readyPromise: Promise<void> = Promise.resolve()

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing) return
  const selectOpen = !viewSelect?.classList.contains('hidden')
  const dupesOpen = !viewDupes?.classList.contains('hidden')

  if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (selectOpen) {
      e.preventDefault()
      goBack()
      return
    }
    if (dupesOpen) {
      e.preventDefault()
      closeDupesView()
      return
    }
  }

  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === 'Enter') {
    if (selectOpen) {
      e.preventDefault()
      void saveSelected()
    }
    return
  }

  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (selectOpen || dupesOpen) return
  if (isTypingTarget(e.target)) return

  const key = (e.key.length === 1 ? e.key : e.code.startsWith('Key') ? e.code.slice(3) : '').toLowerCase()
  if (key === 's') {
    e.preventDefault()
    void saveCurrent()
  } else if (key === 'a') {
    e.preventDefault()
    void saveAll()
  } else if (key === 't') {
    e.preventDefault()
    void openSelectView()
  } else if (key === 'r') {
    e.preventDefault()
    void restoreLast()
  } else if (key === 'd') {
    e.preventDefault()
    void openDupesView()
  }
})

readyPromise = init().catch(console.error)
