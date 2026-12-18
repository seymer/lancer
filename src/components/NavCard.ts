import type { NavItem, AppSettings } from '../types'
import { renderIconEl } from '../utils/icon'
import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'
import { openLinkByMode } from '../utils/openLink'

export interface NavCardCallbacks {
  onEdit: (item: NavItem) => void
  onDelete: (item: NavItem) => void
}

let activeMenu: HTMLElement | null = null
let cleanupActiveMenu: (() => void) | null = null
let menuReturnFocus: HTMLElement | null = null

/** Close the open card context menu. Hosts should call this before re-rendering groups. */
export function closeActiveMenu(): void {
  const hadFocus = activeMenu?.contains(document.activeElement) ?? false
  if (activeMenu) {
    activeMenu.remove()
    activeMenu = null
  }
  if (cleanupActiveMenu) {
    cleanupActiveMenu()
    cleanupActiveMenu = null
  }
  if (hadFocus) menuReturnFocus?.focus()
  menuReturnFocus = null
}

function openCardMenu(
  card: HTMLElement,
  item: NavItem,
  cbs: NavCardCallbacks,
  anchorX: number,
  anchorY: number,
): void {
  closeActiveMenu()
  menuReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : card

  const menu = document.createElement('div')
  menu.className = 'card-context-menu'
  menu.setAttribute('role', 'menu')
  menu.innerHTML = `
    <button type="button" class="card-context-item" data-action="edit" role="menuitem" tabindex="0">
      <i class="ri-edit-line" aria-hidden="true"></i> ${escHtml(t('editNav'))}
    </button>
    <button type="button" class="card-context-item card-context-item--danger" data-action="delete" role="menuitem" tabindex="-1">
      <i class="ri-delete-bin-line" aria-hidden="true"></i> ${escHtml(t('delete'))}
    </button>
  `

  document.body.appendChild(menu)
  activeMenu = menu

  const rect = menu.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  let x = anchorX
  let y = anchorY
  if (x + rect.width > vw - 8) x = vw - rect.width - 8
  if (y + rect.height > vh - 8) y = vh - rect.height - 8
  if (x < 8) x = 8
  if (y < 8) y = 8
  menu.style.left = `${x}px`
  menu.style.top = `${y}px`

  const items = menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')

  requestAnimationFrame(() => {
    menu.classList.add('visible')
    items[0]?.focus()
  })

  menu.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')
    if (!btn) return
    e.stopPropagation()
    closeActiveMenu()
    if (btn.dataset.action === 'edit') cbs.onEdit(item)
    else if (btn.dataset.action === 'delete') cbs.onDelete(item)
  })

  const onDismiss = (e: Event) => {
    if (menu.contains(e.target as Node)) return
    closeActiveMenu()
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { closeActiveMenu(); return }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const arr = Array.from(items)
      const cur = arr.indexOf(document.activeElement as HTMLButtonElement)
      const next = e.key === 'ArrowDown'
        ? (cur + 1) % arr.length
        : (cur - 1 + arr.length) % arr.length
      arr[next]?.focus()
    }
  }
  const onScroll = () => closeActiveMenu()

  document.addEventListener('pointerdown', onDismiss, true)
  document.addEventListener('keydown', onKey)
  document.addEventListener('scroll', onScroll, true)

  cleanupActiveMenu = () => {
    document.removeEventListener('pointerdown', onDismiss, true)
    document.removeEventListener('keydown', onKey)
    document.removeEventListener('scroll', onScroll, true)
  }
}

export function createNavCard(
  item: NavItem,
  settings: AppSettings,
  cbs: NavCardCallbacks,
  opts?: { groupId?: string },
): HTMLElement {
  const card = document.createElement('div')
  card.className = 'nav-card'
  card.dataset.id = item.id
  if (opts?.groupId) card.dataset.groupId = opts.groupId

  let domain = ''
  try { domain = new URL(item.url).hostname.replace(/^www\./, '') } catch {}
  const accessibleName = domain ? `${item.name} — ${domain}` : item.name

  const link = document.createElement('a')
  link.className = 'nav-card-link'
  link.href = item.url
  link.setAttribute('aria-label', accessibleName)
  link.title = accessibleName

  const iconEl = document.createElement('div')
  iconEl.className = 'card-icon'
  renderIconEl(iconEl, item.icon, item.faviconSource ?? 'favicon_im', item.url, {
    noBackground: true,
    iconStyle: settings.iconStyle ?? 'line',
    fallbackLetter: item.name.trim().charAt(0).toUpperCase() || '?',
    faviconDomain: item.faviconDomain,
  })

  const info = document.createElement('div')
  info.className = 'card-info'

  const nameEl = `<div class="card-name">${escHtml(item.name)}</div>`
  const descEl = `<div class="card-desc">${escHtml(item.desc || '')}</div>`
  const domainEl = `<div class="card-domain">${escHtml(domain)}</div>`

  info.innerHTML = nameEl + descEl + domainEl

  link.appendChild(iconEl)
  link.appendChild(info)
  card.appendChild(link)

  const moreBtn = document.createElement('button')
  moreBtn.className = 'card-more-btn'
  moreBtn.innerHTML = '<i class="ri-more-fill" aria-hidden="true"></i>'
  moreBtn.title = t('editNav')
  moreBtn.setAttribute('aria-label', `${t('editNav')}: ${item.name}`)
  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    e.preventDefault()
    const r = moreBtn.getBoundingClientRect()
    openCardMenu(card, item, cbs, r.left, r.bottom + 4)
  })
  card.appendChild(moreBtn)

  card.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    e.stopPropagation()
    openCardMenu(card, item, cbs, e.clientX, e.clientY)
  })

  const openLinkIn = settings.openLinkIn ?? 'newTab'
  if (openLinkIn === 'newTab') {
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  }
  link.addEventListener('click', (e) => {
    if (activeMenu) {
      e.preventDefault()
      return
    }
    // Preserve native browser behaviors (middle/cmd/ctrl-click, etc.).
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (openLinkIn === 'newTab') {
      // Let native anchor behavior handle new-tab open.
      return
    }
    e.preventDefault()
    void openLinkByMode(item.url, openLinkIn)
  })

  return card
}

