import '../../styles/remixicon.css'
import type { ReadLaterGroup, ReadLaterItem, ReadLaterData } from '../../types'
import { genId, getReadLaterData, saveReadLaterData, loadData } from '../../store/storage'
import { initLocale, t } from '../../i18n'
import { escHtml, escAttr } from '../../utils/escHtml'
import { closeExtraNewTabs } from '../../utils/tabCleanup'
import { normalizeLinkForMatch } from '../../utils/openLink'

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
const toast = $<HTMLDivElement>('toast')

const lblCurrent = $<HTMLSpanElement>('lblCurrent')
const lblCurrentSub = $<HTMLSpanElement>('lblCurrentSub')
const lblSelect = $<HTMLSpanElement>('lblSelect')
const lblSelectSub = $<HTMLSpanElement>('lblSelectSub')
const lblAll = $<HTMLSpanElement>('lblAll')
const lblAllSub = $<HTMLSpanElement>('lblAllSub')
const lblRestore = $<HTMLSpanElement>('lblRestore')
const lblRestoreSub = $<HTMLSpanElement>('lblRestoreSub')

const btnBack = $<HTMLButtonElement>('btnBack')
const lblSelectTitle = $<HTMLSpanElement>('lblSelectTitle')
const btnSelAll = $<HTMLButtonElement>('btnSelAll')
const btnSelInvert = $<HTMLButtonElement>('btnSelInvert')
const btnGroupNameToggle = $<HTMLButtonElement>('btnGroupNameToggle')
const groupNameWrap = $<HTMLDivElement>('groupNameWrap')
const lblGroupName = $<HTMLLabelElement>('lblGroupName')
const groupNameInput = $<HTMLInputElement>('groupNameInput')
const chkDedupe = $<HTMLInputElement>('chkDedupe')
const lblDedupe = $<HTMLSpanElement>('lblDedupe')
const tabSummary = $<HTMLSpanElement>('tabSummary')
const tabList = $<HTMLUListElement>('tabList')
const btnSaveSelected = $<HTMLButtonElement>('btnSaveSelected')
const btnCloseSelected = $<HTMLButtonElement>('btnCloseSelected')
const lblSaveSelected = $<HTMLSpanElement>('lblSaveSelected')
const lblCloseSelected = $<HTMLSpanElement>('lblCloseSelected')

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
let selectViewTrigger: HTMLElement | null = null

function setDisabled(button: HTMLButtonElement | null, disabled: boolean): void {
  if (!button) return
  button.disabled = disabled
  button.classList.toggle('is-disabled', disabled)
}

/** Compare saved/tab URLs with the same normalization used for duplicate grouping. */
function normalizedUrlSet(urls: string[]): Set<string> {
  return new Set(urls.map(url => normalizeLinkForMatch(url)))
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

function isSafeUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

async function init() {
  const data = await loadData()
  await initLocale(data.settings.language ?? 'auto')
  const themeSetting = data.settings.theme ?? 'dark'
  const resolvedTheme = themeSetting === 'auto'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : themeSetting
  document.documentElement.dataset.theme = resolvedTheme

  setDisabled(btnCurrent, true)
  setDisabled(btnRestore, true)
  setDisabled(btnSaveSelected, true)
  setDisabled(btnCloseSelected, true)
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

  if (lblSelectTitle) lblSelectTitle.textContent = t('readLaterSelectTabsTitle')
  if (btnSelAll) btnSelAll.textContent = t('readLaterSelectAll')
  if (btnSelInvert) btnSelInvert.textContent = t('readLaterSelectInvert')
  if (lblDedupe) lblDedupe.textContent = t('popupDedupeLabel')
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaveSelectedShort', { count: 0 })
  if (lblCloseSelected) lblCloseSelected.textContent = t('popupCloseSelected')
  if (btnBack) btnBack.setAttribute('aria-label', t('back'))
  if (btnGroupNameToggle) btnGroupNameToggle.textContent = t('popupGroupNameToggle')
  if (lblGroupName) lblGroupName.textContent = t('readLaterGroupName')
  if (groupNameInput) {
    groupNameInput.placeholder = t('readLaterGroupNamePlaceholder')
    groupNameInput.setAttribute('aria-labelledby', 'lblGroupName')
  }

  if (typeof chrome !== 'undefined' && chrome.tabs) {
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const validCount = tabs.filter(tab => tab.url && !isBlockedUrl(tab.url)).length
    if (tabCount) tabCount.textContent = t('popupTabCount', { count: validCount })
    if (lblAllSub) lblAllSub.textContent = t('popupSaveAllSub', { count: validCount })
  } else {
    if (tabCount) tabCount.textContent = ''
    if (lblAllSub) lblAllSub.textContent = ''
  }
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
  if (btnRestore?.disabled) return

  const data = await getReadLaterData()
  const last = findLastSaved(data)
  if (!last) return

  if (last.type === 'group') {
    await retryTabOperation(() => Promise.all(last.group.items.filter(item => isSafeUrl(item.url)).map(item => chrome.tabs.create({ url: item.url, active: false }))))
    data.groups = data.groups.filter(g => g.id !== last.group.id)
  } else {
    if (isSafeUrl(last.item.url)) await retryTabOperation(() => chrome.tabs.create({ url: last.item.url, active: false }))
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
  selectViewTrigger = document.activeElement as HTMLElement | null
  const [tabs, data] = await Promise.all([
    chrome.tabs.query({ currentWindow: true }),
    getReadLaterData(),
  ])
  existingUrls = normalizedUrlSet([
    ...data.ungrouped.map(x => x.url),
    ...data.groups.flatMap(g => g.items.map(x => x.url)),
  ])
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
  groupNameWrap?.classList.add('hidden')
  btnGroupNameToggle?.classList.remove('hidden')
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
  setDisabled(btnCloseSelected, selectedIds.size === 0)
}

async function saveSelected() {
  if (selectedIds.size === 0) return
  if (btnSaveSelected?.disabled) return
  setDisabled(btnSaveSelected, true)

  const selected = allTabs.filter(tab => selectedIds.has(tab.id))
  const data = await getReadLaterData()
  const groupName = groupNameInput?.value.trim() ?? ''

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
    const group: ReadLaterGroup = {
      id: genId(),
      name: groupName || undefined,
      addedAt: Date.now(),
      items: dedupedToSave.map(tab => ({
        id: genId(),
        url: tab.url,
        title: tab.title,
      })),
    }
    data.groups.push(group)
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

async function closeSelected(): Promise<void> {
  if (selectedIds.size === 0 || btnCloseSelected?.disabled) return
  const count = selectedIds.size
  const ids = [...selectedIds]
  await retryTabOperation(() => chrome.tabs.remove(ids))
  await closeExtraNewTabs()
  showToast(t('popupClosedTabs', { count: String(count) }))
  window.close()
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
btnBack?.addEventListener('click', goBack)
btnSelAll?.addEventListener('click', selectAll)
btnSelInvert?.addEventListener('click', invertSelection)
chkDedupe?.addEventListener('change', updateSaveLabel)
btnGroupNameToggle?.addEventListener('click', () => {
  groupNameWrap?.classList.remove('hidden')
  btnGroupNameToggle?.classList.add('hidden')
  groupNameInput?.focus()
})
btnSaveSelected?.addEventListener('click', saveSelected)
btnCloseSelected?.addEventListener('click', () => { void closeSelected() })

init().catch(console.error)
