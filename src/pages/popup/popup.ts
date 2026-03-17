import type { ReadLaterGroup, ReadLaterItem } from '../../types'
import { genId, getReadLaterData, saveReadLaterData, loadData } from '../../store/storage'
import { initLocale, t } from '../../i18n'
import { escHtml, escAttr } from '../../utils/escHtml'

/* ── DOM refs ── */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const viewMain   = $<HTMLDivElement>('viewMain')
const viewSelect = $<HTMLDivElement>('viewSelect')

const tabCard       = $<HTMLDivElement>('tabCard')
const tabFaviconWrap = $<HTMLDivElement>('tabFaviconWrap')
const tabFavicon    = $<HTMLImageElement>('tabFavicon')
const tabTitle      = $<HTMLDivElement>('tabTitle')
const tabUrl        = $<HTMLDivElement>('tabUrl')
const tabCount      = $<HTMLSpanElement>('tabCount')

const btnCurrent = $<HTMLButtonElement>('btnCurrent')
const btnSelect  = $<HTMLButtonElement>('btnSelect')
const btnAll     = $<HTMLButtonElement>('btnAll')
const toast      = $<HTMLDivElement>('toast')

const lblCurrent    = $<HTMLSpanElement>('lblCurrent')
const lblCurrentSub = $<HTMLSpanElement>('lblCurrentSub')
const lblSelect     = $<HTMLSpanElement>('lblSelect')
const lblSelectSub  = $<HTMLSpanElement>('lblSelectSub')
const lblAll        = $<HTMLSpanElement>('lblAll')
const lblAllSub     = $<HTMLSpanElement>('lblAllSub')
const lblOpenNewtab = $<HTMLSpanElement>('lblOpenNewtab')

const btnBack        = $<HTMLButtonElement>('btnBack')
const lblSelectTitle = $<HTMLSpanElement>('lblSelectTitle')
const btnSelAll      = $<HTMLButtonElement>('btnSelAll')
const btnSelInvert   = $<HTMLButtonElement>('btnSelInvert')
const groupNameInput = $<HTMLInputElement>('groupNameInput')
const tabList        = $<HTMLUListElement>('tabList')
const btnSaveSelected = $<HTMLButtonElement>('btnSaveSelected')
const lblSaveSelected = $<HTMLSpanElement>('lblSaveSelected')

/* ── State ── */
interface TabInfo { id: number; url: string; title: string; favIconUrl?: string }
let allTabs: TabInfo[] = []
let selectedIds = new Set<number>()

/* ── Init ── */
const BLOCKED_SCHEMES = ['chrome://', 'chrome-extension://', 'edge://', 'edge-extension://', 'about:', 'brave://']

function isBlockedUrl(url: string): boolean {
  return BLOCKED_SCHEMES.some(s => url.startsWith(s))
}

async function init() {
  const data = await loadData()
  initLocale(data.settings.language ?? 'auto')
  document.documentElement.dataset.theme = data.settings.theme ?? 'dark'
  document.documentElement.lang = data.settings.language === 'auto' ? navigator.language : data.settings.language ?? 'en'

  await applyLabels()
  await showCurrentTab()
}

async function applyLabels() {
  lblCurrent.textContent = t('popupSaveCurrent')
  lblCurrentSub.textContent = t('popupSaveCurrentSub')
  lblSelect.textContent  = t('popupSelectTabs')
  lblSelectSub.textContent = t('popupSelectTabsSub')
  lblAll.textContent     = t('popupSaveAll')
  lblOpenNewtab.textContent = t('popupOpenNewtab')

  lblSelectTitle.textContent = t('readLaterSelectTabsTitle')
  btnSelAll.textContent    = t('readLaterSelectAll')
  btnSelInvert.textContent = t('readLaterSelectInvert')
  groupNameInput.placeholder = t('readLaterGroupNamePlaceholder')
  lblSaveSelected.textContent = t('popupSaveSelected', { count: 0 })

  if (typeof chrome !== 'undefined' && chrome.tabs) {
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const validCount = tabs.filter(tab => tab.url && !isBlockedUrl(tab.url)).length
    tabCount.textContent = t('popupTabCount', { count: validCount })
    lblAllSub.textContent = t('popupSaveAllSub', { count: validCount })
  } else {
    tabCount.textContent = ''
    lblAllSub.textContent = ''
  }
}

async function showCurrentTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    tabFavicon.style.display = 'none'
    tabTitle.textContent = t('popupTabPreview')
    tabUrl.textContent = t('popupExtensionOnly')
    tabCard.classList.add('is-invalid')
    btnCurrent.classList.add('is-disabled')
    return
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab) return

    const isValid = tab.url && !isBlockedUrl(tab.url)
    tabTitle.textContent = tab.title || tab.url || ''

    if (tab.url) {
      try {
        const u = new URL(tab.url)
        tabUrl.textContent = u.hostname.replace(/^www\./, '')
      } catch {
        tabUrl.textContent = tab.url
      }
    }

    if (tab.favIconUrl) {
      tabFavicon.src = tab.favIconUrl
      tabFavicon.onerror = () => {
        tabFavicon.style.display = 'none'
        showFaviconFallback(tab.url || '')
      }
    } else {
      tabFavicon.style.display = 'none'
      showFaviconFallback(tab.url || '')
    }

    if (!isValid) {
      tabCard.classList.add('is-invalid')
      btnCurrent.classList.add('is-disabled')
      showToast(t('popupNoValidTab'), 'error')
    }
  } catch {
    tabFavicon.style.display = 'none'
    tabTitle.textContent = '—'
  }
}

function showFaviconFallback(url: string) {
  try {
    const letter = new URL(url).hostname.charAt(0).toUpperCase()
    tabFaviconWrap.textContent = letter || '?'
  } catch {
    tabFaviconWrap.textContent = '?'
  }
}

/* ── Toast ── */
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(msg: string, type: 'success' | 'error' = 'success') {
  toast.textContent = msg
  toast.className = 'popup-toast is-visible'
  toast.classList.add(type === 'success' ? 'is-success' : 'is-error')
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 4000)
}

/* ── Save current tab ── */
async function saveCurrent() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url || isBlockedUrl(tab.url)) return

  const data = await getReadLaterData()
  const item: ReadLaterItem = {
    id: genId(),
    url: tab.url,
    title: tab.title || tab.url,
    addedAt: Date.now(),
  }
  data.ungrouped.push(item)
  await saveReadLaterData(data)

  btnCurrent.classList.add('is-success')
  const icon = btnCurrent.querySelector('i')!
  icon.className = 'ri-check-line'
  lblCurrent.textContent = t('popupSaved')
  lblCurrentSub.textContent = ''

  await chrome.tabs.remove(tab.id)
  setTimeout(() => window.close(), 350)
}

/* ── Save all tabs ── */
async function saveAll() {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const valid = tabs.filter(tab => tab.url && !isBlockedUrl(tab.url))
  if (valid.length === 0) {
    window.close()
    return
  }

  const data = await getReadLaterData()
  const group: ReadLaterGroup = {
    id: genId(),
    addedAt: Date.now(),
    items: valid.map(tab => ({
      id: genId(),
      url: tab.url!,
      title: tab.title || tab.url!,
    })),
  }
  data.groups.push(group)
  await saveReadLaterData(data)

  btnAll.classList.add('is-success')
  const icon = btnAll.querySelector('i')!
  icon.className = 'ri-check-line'
  lblAll.textContent = t('popupSaved')
  lblAllSub.textContent = ''

  const newtabUrl = chrome.runtime.getURL('src/pages/newtab/index.html')
  const newtabTabs = tabs.filter(tab => tab.url?.startsWith(newtabUrl))
  if (newtabTabs.length === 0) {
    await chrome.tabs.create({ url: newtabUrl })
  }
  const keepId = newtabTabs.length > 0 ? newtabTabs[0].id : undefined
  const idsToClose = tabs
    .filter(tab => tab.id !== keepId)
    .map(tab => tab.id)
    .filter((id): id is number => id != null)
  if (idsToClose.length > 0) await chrome.tabs.remove(idsToClose)
  setTimeout(() => window.close(), 350)
}

/* ── Select tabs view ── */
async function openSelectView() {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  allTabs = tabs
    .filter(tab => tab.id != null && tab.url && !isBlockedUrl(tab.url))
    .map(tab => ({ id: tab.id!, url: tab.url!, title: tab.title || tab.url!, favIconUrl: tab.favIconUrl }))

  selectedIds = new Set(allTabs.map(t => t.id))
  renderTabList()
  updateSaveLabel()

  viewMain.classList.add('hidden')
  viewSelect.classList.remove('hidden')
  groupNameInput.value = ''
}

function renderTabList() {
  tabList.innerHTML = ''
  for (const tab of allTabs) {
    const li = document.createElement('li')
    li.className = 'popup-select-row' + (selectedIds.has(tab.id) ? ' is-checked' : '')
    li.dataset.tabId = String(tab.id)

    li.innerHTML = `
      <span class="popup-select-cb"><i class="ri-check-line"></i></span>
      <img class="popup-select-row-favicon" width="14" height="14"
           src="${escAttr(tab.favIconUrl || '')}"
           onerror="this.style.display='none'" alt="">
      <span class="popup-select-row-title" title="${escAttr(tab.title)}">${escHtml(tab.title)}</span>
    `
    li.addEventListener('click', () => toggleTab(tab.id, li))
    tabList.appendChild(li)
  }
}

function toggleTab(id: number, row: HTMLElement) {
  if (selectedIds.has(id)) {
    selectedIds.delete(id)
    row.classList.remove('is-checked')
  } else {
    selectedIds.add(id)
    row.classList.add('is-checked')
  }
  updateSaveLabel()
}

function selectAll() {
  selectedIds = new Set(allTabs.map(tab => tab.id))
  tabList.querySelectorAll('.popup-select-row').forEach(r => r.classList.add('is-checked'))
  updateSaveLabel()
}

function invertSelection() {
  const next = new Set<number>()
  for (const tab of allTabs) {
    if (!selectedIds.has(tab.id)) next.add(tab.id)
  }
  selectedIds = next
  tabList.querySelectorAll<HTMLElement>('.popup-select-row').forEach(r => {
    const id = Number(r.dataset.tabId)
    r.classList.toggle('is-checked', selectedIds.has(id))
  })
  updateSaveLabel()
}

function updateSaveLabel() {
  const count = selectedIds.size
  lblSaveSelected.textContent = t('popupSaveSelected', { count })
  btnSaveSelected.classList.toggle('is-disabled', count === 0)
}

async function saveSelected() {
  if (selectedIds.size === 0) return

  const selected = allTabs.filter(tab => selectedIds.has(tab.id))
  const data = await getReadLaterData()
  const groupName = groupNameInput.value.trim()

  const group: ReadLaterGroup = {
    id: genId(),
    name: groupName || undefined,
    addedAt: Date.now(),
    items: selected.map(tab => ({
      id: genId(),
      url: tab.url,
      title: tab.title,
    })),
  }
  data.groups.push(group)
  await saveReadLaterData(data)

  btnSaveSelected.classList.add('is-success')
  const icon = btnSaveSelected.querySelector('i')!
  icon.className = 'ri-check-line'
  lblSaveSelected.textContent = t('popupSaved')

  const ids = selected.map(tab => tab.id)
  await chrome.tabs.remove(ids)
  setTimeout(() => window.close(), 350)
}

function goBack() {
  viewSelect.classList.add('hidden')
  viewMain.classList.remove('hidden')
}

function openNewtab() {
  if (typeof chrome !== 'undefined' && chrome.runtime) {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/pages/newtab/index.html') })
  }
  window.close()
}

/* ── Events ── */
btnCurrent.addEventListener('click', saveCurrent)
btnAll.addEventListener('click', saveAll)
btnSelect.addEventListener('click', openSelectView)
$<HTMLButtonElement>('btnOpenNewtab').addEventListener('click', openNewtab)
btnBack.addEventListener('click', goBack)
btnSelAll.addEventListener('click', selectAll)
btnSelInvert.addEventListener('click', invertSelection)
btnSaveSelected.addEventListener('click', saveSelected)

init()
