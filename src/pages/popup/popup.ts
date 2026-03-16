import type { FaviconSource, ReadLaterGroup, ReadLaterItem } from '../../types'
import { genId, getReadLaterData, saveReadLaterData, loadData } from '../../store/storage'
import { initLocale, t } from '../../i18n'
import { getFaviconUrl } from '../../utils/icon'

/* ── DOM refs ── */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const viewMain   = $<HTMLDivElement>('viewMain')
const viewSelect = $<HTMLDivElement>('viewSelect')

const tabCard    = $<HTMLDivElement>('tabCard')
const tabFavicon = $<HTMLImageElement>('tabFavicon')
const tabTitle   = $<HTMLDivElement>('tabTitle')
const tabUrl     = $<HTMLDivElement>('tabUrl')

const btnCurrent = $<HTMLButtonElement>('btnCurrent')
const btnSelect  = $<HTMLButtonElement>('btnSelect')
const btnAll     = $<HTMLButtonElement>('btnAll')
const toast      = $<HTMLDivElement>('toast')

const lblCurrent = $<HTMLSpanElement>('lblCurrent')
const lblSelect  = $<HTMLSpanElement>('lblSelect')
const lblAll     = $<HTMLSpanElement>('lblAll')

const btnBack        = $<HTMLButtonElement>('btnBack')
const lblSelectTitle = $<HTMLSpanElement>('lblSelectTitle')
const btnSelAll      = $<HTMLButtonElement>('btnSelAll')
const btnSelInvert   = $<HTMLButtonElement>('btnSelInvert')
const groupNameInput = $<HTMLInputElement>('groupNameInput')
const tabList        = $<HTMLUListElement>('tabList')
const btnSaveSelected = $<HTMLButtonElement>('btnSaveSelected')
const lblSaveSelected = $<HTMLSpanElement>('lblSaveSelected')

/* ── State ── */
interface TabInfo { id: number; url: string; title: string }
let allTabs: TabInfo[] = []
let selectedIds = new Set<number>()
let faviconSource: FaviconSource = 'google_s2'

/* ── Init ── */
async function init() {
  const data = await loadData()
  initLocale(data.settings.language ?? 'auto')
  document.documentElement.dataset.theme = data.settings.theme ?? 'dark'
  faviconSource = data.settings.faviconSource ?? 'google_s2'

  applyLabels()
  await showCurrentTab()
}

function applyLabels() {
  lblCurrent.textContent = t('popupSaveCurrent')
  lblSelect.textContent  = t('popupSelectTabs')
  lblAll.textContent     = t('popupSaveAll')
  lblSelectTitle.textContent = t('readLaterSelectTabsTitle')
  btnSelAll.textContent    = t('readLaterSelectAll')
  btnSelInvert.textContent = t('readLaterSelectInvert')
  groupNameInput.placeholder = t('readLaterGroupNamePlaceholder')
  lblSaveSelected.textContent = t('popupSaveSelected', { count: 0 })
}

async function showCurrentTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    tabFavicon.style.display = 'none'
    tabTitle.textContent = 'Tab preview'
    tabUrl.textContent = 'available in extension context'
    tabCard.classList.add('is-invalid')
    btnCurrent.classList.add('is-disabled')
    return
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab) return

    const isValid = tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')
    tabTitle.textContent = tab.title || tab.url || ''

    if (tab.url) {
      try {
        const u = new URL(tab.url)
        tabUrl.textContent = u.hostname + (u.pathname !== '/' ? u.pathname : '')
      } catch {
        tabUrl.textContent = tab.url
      }
    }

    const proxyIcon = tab.url ? getFaviconUrl(tab.url, faviconSource) : null
    if (proxyIcon) {
      tabFavicon.src = proxyIcon
    } else {
      tabFavicon.style.display = 'none'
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

/* ── Toast ── */
function showToast(msg: string, type: 'success' | 'error' = 'success') {
  toast.textContent = msg
  toast.className = 'popup-toast is-visible'
  toast.classList.add(type === 'success' ? 'is-success' : 'is-error')
}

/* ── Save current tab ── */
async function saveCurrent() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return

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

  await chrome.tabs.remove(tab.id)
  setTimeout(() => window.close(), 350)
}

/* ── Save all tabs ── */
async function saveAll() {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const valid = tabs.filter(t => t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('chrome-extension://'))
  if (valid.length === 0) {
    window.close()
    return
  }

  const data = await getReadLaterData()
  const group: ReadLaterGroup = {
    id: genId(),
    addedAt: Date.now(),
    items: valid.map(t => ({
      id: genId(),
      url: t.url!,
      title: t.title || t.url!,
    })),
  }
  data.groups.push(group)
  await saveReadLaterData(data)

  btnAll.classList.add('is-success')
  const icon = btnAll.querySelector('i')!
  icon.className = 'ri-check-line'
  lblAll.textContent = t('popupSaved')

  const ids = valid.map(t => t.id).filter((id): id is number => id != null)
  await chrome.tabs.remove(ids)
  setTimeout(() => window.close(), 350)
}

/* ── Select tabs view ── */
async function openSelectView() {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  allTabs = tabs
    .filter(t => t.id != null && t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('chrome-extension://'))
    .map(t => ({ id: t.id!, url: t.url!, title: t.title || t.url! }))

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

    const rowIcon = getFaviconUrl(tab.url, faviconSource) || ''
    li.innerHTML = `
      <span class="popup-select-cb"><i class="ri-check-line"></i></span>
      <img class="popup-select-row-favicon" width="14" height="14"
           src="${escAttr(rowIcon)}"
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
  selectedIds = new Set(allTabs.map(t => t.id))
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

  const selected = allTabs.filter(t => selectedIds.has(t.id))
  const data = await getReadLaterData()
  const groupName = groupNameInput.value.trim()

  const group: ReadLaterGroup = {
    id: genId(),
    name: groupName || undefined,
    addedAt: Date.now(),
    items: selected.map(t => ({
      id: genId(),
      url: t.url,
      title: t.title,
    })),
  }
  data.groups.push(group)
  await saveReadLaterData(data)

  btnSaveSelected.classList.add('is-success')
  const icon = btnSaveSelected.querySelector('i')!
  icon.className = 'ri-check-line'
  lblSaveSelected.textContent = t('popupSaved')

  const ids = selected.map(t => t.id)
  await chrome.tabs.remove(ids)
  setTimeout(() => window.close(), 350)
}

function goBack() {
  viewSelect.classList.add('hidden')
  viewMain.classList.remove('hidden')
}

/* ── Helpers ── */
function escHtml(s: string): string {
  const d = document.createElement('div')
  d.textContent = s
  return d.innerHTML
}

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/* ── Events ── */
btnCurrent.addEventListener('click', saveCurrent)
btnAll.addEventListener('click', saveAll)
btnSelect.addEventListener('click', openSelectView)
btnBack.addEventListener('click', goBack)
btnSelAll.addEventListener('click', selectAll)
btnSelInvert.addEventListener('click', invertSelection)
btnSaveSelected.addEventListener('click', saveSelected)

init()
