import type { NavItem, AppSettings } from '../types'
import { renderIconEl } from '../utils/icon'
import { t } from '../i18n'

export interface NavCardCallbacks {
  onEdit: (item: NavItem) => void
  onDelete: (item: NavItem) => void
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
  card.setAttribute('aria-label', `Drag to reorder: ${item.name}`)

  const iconEl = document.createElement('div')
  iconEl.className = 'card-icon'
  renderIconEl(iconEl, item.icon, item.faviconSource ?? settings.faviconSource, item.url, {
    noBackground: true,
    remixOnly: false,
    iconStyle: settings.iconStyle ?? 'line',
    fallbackLetter: item.name.trim().charAt(0).toUpperCase() || '?',
  })

  const info = document.createElement('div')
  info.className = 'card-info'
  
  // Small: icon + name only
  const nameEl = `<div class="card-name">${escHtml(item.name)}</div>`
  
  // Medium: + description
  const descEl = `<div class="card-desc">${escHtml(item.desc || '')}</div>`
  
  // Large: + domain
  let domain = ''
  try {
    domain = new URL(item.url).hostname.replace(/^www\./, '')
  } catch {}
  const domainEl = `<div class="card-domain">${escHtml(domain)}</div>`
  
  info.innerHTML = nameEl + descEl + domainEl

  card.appendChild(iconEl)
  card.appendChild(info)

  const editBtn = document.createElement('button')
  editBtn.className = 'card-btn card-edit card-edit-left'
  editBtn.innerHTML = '<i class="remix-icon ri-edit-line" aria-hidden="true"></i>'
  editBtn.title = t('editNav')
  editBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    e.preventDefault()
    cbs.onEdit(item)
  })
  card.appendChild(editBtn)
  
  const delBtn = document.createElement('button')
  delBtn.className = 'card-btn card-del card-del-right'
  delBtn.innerHTML = '<i class="remix-icon ri-close-line" aria-hidden="true"></i>'
  delBtn.title = t('delete')
  delBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    e.preventDefault()
    cbs.onDelete(item)
  })
  card.appendChild(delBtn)

  const openLinkIn = settings.openLinkIn ?? 'newTab'
  card.addEventListener('click', () => {
    if (openLinkIn === 'newTab') {
      window.open(item.url, '_blank', 'noopener,noreferrer')
    } else {
      window.location.href = item.url
    }
  })

  return card
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
