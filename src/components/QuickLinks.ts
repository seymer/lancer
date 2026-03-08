import type { QuickLink } from '../types'
import { getQuickLinks, saveQuickLinks, getQuickLinksMode, saveQuickLinksMode } from '../store/storage'
import { t } from '../i18n'
import { matchIconFromName } from '../utils/icon'
import { QuickLinkModal } from './QuickLinkModal'

const PER_PAGE = 6
let quickLinkModal: QuickLinkModal | null = null

function getModal(): QuickLinkModal {
  if (!quickLinkModal) quickLinkModal = new QuickLinkModal()
  return quickLinkModal
}

export function renderQuickLinks(container: HTMLElement): void {
  const mode = getQuickLinksMode()
  let links = getQuickLinks()

  if (mode === 'hidden') {
    container.innerHTML = ''
    container.classList.add('quick-links-hidden')
    document.body.classList.add('quick-links-hidden')
    return
  }
  document.body.classList.remove('quick-links-hidden')

  if (mode === 'favorites') {
    links = links.filter((l: QuickLink) => l.favorite)
  }

  const pages = Math.max(1, Math.ceil(links.length / PER_PAGE))
  let currentPage = 0

  function getPageLinks(): QuickLink[] {
    const start = currentPage * PER_PAGE
    return links.slice(start, start + PER_PAGE)
  }

  function render(): void {
    const modeNow = getQuickLinksMode()
    if (modeNow === 'hidden') {
      renderQuickLinks(container)
      return
    }
    let linksNow = getQuickLinks()
    if (modeNow === 'favorites') linksNow = linksNow.filter((l: QuickLink) => l.favorite)
    const pagesNow = Math.max(1, Math.ceil(linksNow.length / PER_PAGE))
    if (currentPage >= pagesNow) currentPage = Math.max(0, pagesNow - 1)

    const pageLinks = linksNow.slice(currentPage * PER_PAGE, currentPage * PER_PAGE + PER_PAGE)

    const dotsHtml =
      pagesNow > 1
        ? `<div class="quick-links-dots" role="tablist">
            ${Array.from({ length: pagesNow }, (_, i) => `<button type="button" class="quick-links-dot ${i === currentPage ? 'active' : ''}" data-page="${i}" role="tab" aria-label="${i + 1}/${pagesNow}"></button>`).join('')}
          </div>`
        : ''

    const menuId = 'quickLinksMenu'
    container.className = 'quick-links-wrap'
    container.innerHTML = `
      <div class="quick-links-center">
        <div class="quick-links-view">
          ${pageLinks.map((link: QuickLink) => `
            <span class="quick-link-cell">
              <a href="${link.url}" class="quick-link" data-id="${link.id}" title="${link.name}">
                <i class="remix-icon ri-${link.icon}"></i>
                <span>${escapeHtml(link.name)}</span>
              </a>
              <button type="button" class="quick-link-fav" data-id="${link.id}" title="${link.favorite ? '取消收藏' : '收藏'}" aria-label="${link.favorite ? '取消收藏' : '收藏'}">
                <i class="remix-icon ${link.favorite ? 'ri-star-fill' : 'ri-star-line'}"></i>
              </button>
            </span>
          `).join('')}
          <button type="button" class="quick-link quick-link-add" id="addQuickLinkBtn" title="${t('add')}">
            <i class="remix-icon ri-add-line"></i>
            <span>${t('add')}</span>
          </button>
        </div>
        ${dotsHtml}
      </div>
      <div class="quick-links-actions">
        <button type="button" class="quick-links-menu-btn" id="quickLinksMenuBtn" aria-haspopup="true" aria-expanded="false" title="${t('settings')}">
          <i class="remix-icon ri-more-2-fill"></i>
        </button>
        <div class="quick-links-dropdown" id="${menuId}" role="menu" hidden>
          <button type="button" role="menuitem" id="quickLinkAddCurrentBtn">${t('quickLinkAddCurrent')}</button>
          <button type="button" role="menuitem" data-mode="more">${t('quickLinksShowMore')}</button>
          <button type="button" role="menuitem" data-mode="favorites">${t('quickLinksShowFavorites')}</button>
          <button type="button" role="menuitem" data-mode="hidden">${t('quickLinksHidden')}</button>
        </div>
      </div>
    `

    container.querySelectorAll('.quick-links-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentPage = parseInt((btn as HTMLElement).dataset.page!, 10)
        render()
      })
    })

    const viewEl = container.querySelector('.quick-links-view') as HTMLElement
    if (viewEl && pagesNow > 1) {
      let touchStartX = 0
      viewEl.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX }, { passive: true })
      viewEl.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - touchStartX
        if (Math.abs(dx) > 40) {
          if (dx > 0 && currentPage > 0) { currentPage--; render() }
          else if (dx < 0 && currentPage < pagesNow - 1) { currentPage++; render() }
        }
      }, { passive: true })
    }

    container.querySelector('#addQuickLinkBtn')?.addEventListener('click', (e) => {
      e.preventDefault()
      openAddModal()
    })

    container.querySelectorAll('.quick-link-fav').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        const id = (btn as HTMLElement).dataset.id
        const list = getQuickLinks()
        const item = list.find((l: QuickLink) => l.id === id)
        if (item) {
          item.favorite = !item.favorite
          saveQuickLinks(list)
          render()
        }
      })
    })

    const menuBtn = container.querySelector('#quickLinksMenuBtn') as HTMLElement
    const dropdown = container.querySelector(`#${menuId}`) as HTMLElement
    menuBtn?.addEventListener('click', (e) => {
      e.stopPropagation()
      const open = dropdown.hidden
      dropdown.hidden = !open
      menuBtn.setAttribute('aria-expanded', String(!open))
    })
    container.querySelector('#quickLinkAddCurrentBtn')?.addEventListener('click', async () => {
      dropdown.hidden = true
      menuBtn?.setAttribute('aria-expanded', 'false')
      const added = await addCurrentPage()
      if (!added) openAddModal()
    })
    dropdown?.querySelectorAll('button[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modeVal = (btn as HTMLElement).dataset.mode as 'more' | 'favorites' | 'hidden'
        saveQuickLinksMode(modeVal)
        dropdown.hidden = true
        menuBtn?.setAttribute('aria-expanded', 'false')
        renderQuickLinks(container)
      })
    })
    document.addEventListener('click', () => {
      if (!dropdown?.hidden) {
        dropdown.hidden = true
        menuBtn?.setAttribute('aria-expanded', 'false')
      }
    })
  }

  render()
}

/** 一键添加当前标签页；成功返回 true，否则 false（会 fallback 到打开表单） */
async function addCurrentPage(): Promise<boolean> {
  let title = ''
  let url = ''
  if (typeof chrome !== 'undefined' && chrome.tabs) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (tab?.title && tab?.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('edge://') && !tab.url.includes('newtab')) {
        title = tab.title
        url = tab.url
      }
    } catch {
      // ignore
    }
  }
  if (!title || !url) return false
  const icon = matchIconFromName(title)
  const iconVal = icon ? icon.replace(/^ri-/, '') : 'link-line'
  const links = getQuickLinks()
  links.push({
    id: Date.now().toString(),
    name: title,
    url,
    icon: iconVal,
    favorite: false,
  })
  saveQuickLinks(links)
  renderQuickLinks(document.getElementById('quickLinks')!)
  return true
}

function openAddModal(): void {
  getModal().open().then((result) => {
    if (!result) return
    const links = getQuickLinks()
    links.push(result)
    saveQuickLinks(links)
    renderQuickLinks(document.getElementById('quickLinks')!)
  })
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
