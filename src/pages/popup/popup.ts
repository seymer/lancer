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
const btnSelDupes = $<HTMLButtonElement>('btnSelDupes')
const groupNameInput = $<HTMLInputElement>('groupNameInput')
const chkDedupe = $<HTMLInputElement>('chkDedupe')
const lblDedupe = $<HTMLSpanElement>('lblDedupe')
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
let allTabs: TabInfo[] = []
let selectedIds = new Set<number>()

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
  document.documentElement.lang = data.settings.language === 'auto' ? navigator.language : data.settings.language ?? 'en'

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
  if (groupNameInput) groupNameInput.placeholder = t('readLaterGroupNamePlaceholder')
  if (lblDedupe) lblDedupe.textContent = t('readLaterAddAllDedupe')
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaveSelected', { count: 0 })
  if (btnSelAll) btnSelAll.textContent = t('popupSelAll')
  if (btnSelInvert) btnSelInvert.textContent = t('popupSelInvert')
  if (btnSelDupes) btnSelDupes.textContent = t('popupSelectDupes')
  if (lblCloseSelected) lblCloseSelected.textContent = t('popupCloseSelected')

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
    btnCurrent?.classList.add('is-disabled')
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

    if (!isValid) {
      tabCard?.classList.add('is-invalid')
      btnCurrent?.classList.add('is-disabled')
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
    btnRestore?.classList.add('is-disabled')
    return
  }

  const time = timeAgo(last.addedAt)
  if (last.type === 'group') {
    if (lblRestoreSub) lblRestoreSub.textContent = t('popupRestoreLastSub', { count: last.group.items.length, time })
  } else {
    if (lblRestoreSub) lblRestoreSub.textContent = t('popupRestoreLastSingle', { time })
  }
}

async function restoreLast() {
  if (btnRestore?.classList.contains('is-disabled')) return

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
  if (btnCurrent?.classList.contains('is-disabled')) return
  btnCurrent?.classList.add('is-disabled')
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url || isBlockedUrl(tab.url)) return

  const data = await getReadLaterData()
  const alreadySaved = data.ungrouped.some(x => x.url === tab.url)
    || data.groups.some(g => g.items.some(x => x.url === tab.url))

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
  if (btnAll?.classList.contains('is-disabled')) return
  btnAll?.classList.add('is-disabled')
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
  const existingUrls = new Set([
    ...data.ungrouped.map(x => x.url),
    ...data.groups.flatMap(g => g.items.map(x => x.url)),
  ])
  const toSave = valid.filter(tab => !existingUrls.has(tab.url!))
  const seenUrls = new Set<string>()
  const dedupedToSave = toSave.filter(tab => {
    if (seenUrls.has(tab.url!)) return false
    seenUrls.add(tab.url!)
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
  const tabs = await chrome.tabs.query({ currentWindow: true })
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

  selectedIds = new Set(allTabs.map(t => t.id))
  renderTabList()
  updateSaveLabel()

  viewMain?.classList.add('hidden')
  viewSelect?.classList.remove('hidden')
  if (groupNameInput) groupNameInput.value = ''
}

function duplicateCounts(): Map<string, number> {
  const counts = new Map<string, number>()
  for (const tab of allTabs) {
    const key = normalizeLinkForMatch(tab.url)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

function shortUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.hostname + parsed.pathname + parsed.search
  } catch {
    return url
  }
}

function renderTabList() {
  if (!tabList) return
  const dupes = duplicateCounts()
  tabList.innerHTML = ''
  for (const tab of allTabs) {
    const li = document.createElement('li')
    const isChecked = selectedIds.has(tab.id)
    const dupeCount = dupes.get(normalizeLinkForMatch(tab.url)) ?? 1
    li.className = 'popup-select-row' + (isChecked ? ' is-checked' : '')
    li.dataset.tabId = String(tab.id)
    li.tabIndex = 0
    li.setAttribute('role', 'checkbox')
    li.setAttribute('aria-checked', String(isChecked))

    const urlLabel = shortUrl(tab.url)
    li.innerHTML = `
      <span class="popup-select-cb"><i class="ri-check-line"></i></span>
      <div class="popup-select-row-body">
        <div class="popup-select-row-main">
          ${tab.favIconUrl ? `<img class="popup-select-row-favicon" width="14" height="14" src="${escAttr(tab.favIconUrl)}" alt="">` : ''}
          <span class="popup-select-row-title" title="${escAttr(tab.title)}">${escHtml(tab.title)}</span>
          ${dupeCount > 1 ? `<span class="popup-select-dupe-badge">${dupeCount}x</span>` : ''}
          <button type="button" class="popup-select-goto" title="${escAttr(t('popupGoToTab'))}" aria-label="${escAttr(t('popupGoToTab'))}"><i class="ri-external-link-line" aria-hidden="true"></i></button>
        </div>
        <div class="popup-select-row-url" title="${escAttr(tab.url)}">${escHtml(urlLabel)}</div>
      </div>
    `
    const favicon = li.querySelector<HTMLElement>('.popup-select-row-favicon')
    if (favicon) favicon.addEventListener('error', () => { favicon.style.display = 'none' })
    li.querySelector('.popup-select-goto')?.addEventListener('click', async (e) => {
      e.stopPropagation()
      try {
        await chrome.tabs.update(tab.id, { active: true })
        await chrome.windows.update(tab.windowId, { focused: true })
      } catch { /* tab may have closed */ }
    })
    li.addEventListener('click', () => toggleTab(tab.id, li))
    li.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        toggleTab(tab.id, li)
      }
    })
    tabList.appendChild(li)
  }
}

function selectDuplicates() {
  const dupes = duplicateCounts()
  const seen = new Set<string>()
  const next = new Set<number>()
  for (const tab of allTabs) {
    const key = normalizeLinkForMatch(tab.url)
    if ((dupes.get(key) ?? 1) <= 1) continue
    if (!seen.has(key)) { seen.add(key); continue } // keep the first copy
    next.add(tab.id)
  }
  selectedIds = next
  renderTabList()
  updateSaveLabel()
}

function toggleTab(id: number, row: HTMLElement) {
  if (selectedIds.has(id)) {
    selectedIds.delete(id)
    row.classList.remove('is-checked')
    row.setAttribute('aria-checked', 'false')
  } else {
    selectedIds.add(id)
    row.classList.add('is-checked')
    row.setAttribute('aria-checked', 'true')
  }
  updateSaveLabel()
}

function selectAll() {
  selectedIds = new Set(allTabs.map(tab => tab.id))
  tabList?.querySelectorAll('.popup-select-row').forEach(r => {
    r.classList.add('is-checked')
    r.setAttribute('aria-checked', 'true')
  })
  updateSaveLabel()
}

function invertSelection() {
  const next = new Set<number>()
  for (const tab of allTabs) {
    if (!selectedIds.has(tab.id)) next.add(tab.id)
  }
  selectedIds = next
  tabList?.querySelectorAll<HTMLElement>('.popup-select-row').forEach(r => {
    const id = Number(r.dataset.tabId)
    const checked = selectedIds.has(id)
    r.classList.toggle('is-checked', checked)
    r.setAttribute('aria-checked', String(checked))
  })
  updateSaveLabel()
}

function updateSaveLabel() {
  const count = selectedIds.size
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaveSelected', { count })
  btnSaveSelected?.classList.toggle('is-disabled', count === 0)
}

async function saveSelected() {
  if (selectedIds.size === 0) return
  if (btnSaveSelected?.classList.contains('is-disabled')) return
  btnSaveSelected?.classList.add('is-disabled')

  const selected = allTabs.filter(tab => selectedIds.has(tab.id))
  const data = await getReadLaterData()
  const groupName = groupNameInput?.value.trim() ?? ''

  let toSave = selected
  if (chkDedupe?.checked) {
    const existingUrls = new Set([
      ...data.ungrouped.map(x => x.url),
      ...data.groups.flatMap(g => g.items.map(x => x.url)),
    ])
    toSave = selected.filter(tab => !existingUrls.has(tab.url))
  }
  // 当前 tabs 去重（总是执行）
  const seenUrls = new Set<string>()
  const dedupedToSave = toSave.filter(tab => {
    if (seenUrls.has(tab.url)) return false
    seenUrls.add(tab.url)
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
  const icon = btnSaveSelected?.querySelector('i')
  if (icon) icon.className = 'ri-check-line'
  if (lblSaveSelected) lblSaveSelected.textContent = t('popupSaved')

  const ids = selected.map(tab => tab.id)
  await retryTabOperation(() => chrome.tabs.remove(ids))
  const closed = await closeExtraNewTabs()
  if (closed.length > 0) showToast(t('popupClosedNewTabs', { count: String(closed.length) }))
  window.close()
}

async function closeSelected(): Promise<void> {
  if (selectedIds.size === 0) return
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
}

/* ── Events ── */
btnCurrent?.addEventListener('click', saveCurrent)
btnAll?.addEventListener('click', saveAll)
btnSelect?.addEventListener('click', openSelectView)
btnRestore?.addEventListener('click', restoreLast)
btnBack?.addEventListener('click', goBack)
btnSelAll?.addEventListener('click', selectAll)
btnSelInvert?.addEventListener('click', invertSelection)
btnSelDupes?.addEventListener('click', selectDuplicates)
btnSaveSelected?.addEventListener('click', saveSelected)
btnCloseSelected?.addEventListener('click', () => { void closeSelected() })

init().catch(console.error)
