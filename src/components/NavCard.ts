import type { NavItem, AppSettings } from '../types'
import { renderIconEl } from '../utils/icon'

export interface NavCardCallbacks {
  onEdit: (item: NavItem) => void
  onDelete: (item: NavItem) => void
}

const DRAG_TYPE = 'application/x-lancer-nav-item'

export function createNavCard(
  item: NavItem,
  settings: AppSettings,
  cbs: NavCardCallbacks,
  opts?: { groupId?: string; draggable?: boolean; onDragStartSettled?: () => void },
): HTMLElement {
  const card = document.createElement('div')
  card.className = 'nav-card'
  card.dataset.id = item.id
  if (opts?.groupId) card.dataset.groupId = opts.groupId
  if (opts?.draggable !== false && opts?.groupId) {
    card.draggable = true
    card.setAttribute('aria-label', `拖拽以排序：${item.name}`)
  }

  const iconEl = document.createElement('div')
  iconEl.className = 'card-icon'
  renderIconEl(iconEl, item.icon, settings.faviconProxy, item.url, {
    noBackground: true,
    remixOnly: true,
    iconStyle: settings.iconStyle ?? 'line',
  })

  const info = document.createElement('div')
  info.className = 'card-info'
  
  // 小尺寸：仅图标+名称
  const nameEl = `<div class="card-name">${escHtml(item.name)}</div>`
  
  // 中尺寸：图标+名称+描述
  const descEl = `<div class="card-desc">${escHtml(item.desc || '')}</div>`
  
  // 大尺寸：图标+名称+描述+域名
  let domain = ''
  try {
    domain = new URL(item.url).hostname.replace(/^www\./, '')
  } catch {}
  const domainEl = `<div class="card-domain">${escHtml(domain)}</div>`
  
  info.innerHTML = nameEl + descEl + domainEl

  card.appendChild(iconEl)
  card.appendChild(info)

  card.addEventListener('click', () => { window.location.href = item.url })

  // Drag: 先让拖拽生效，延迟再移出流 + 平滑补位（onDragStartSettled 里做）
  if (opts?.groupId) {
    card.addEventListener('dragstart', (e: DragEvent) => {
      if (!e.dataTransfer) return
      e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ groupId: opts.groupId, itemId: item.id }))
      e.dataTransfer.effectAllowed = 'move'
      card.classList.add('dragging')
      if (opts.onDragStartSettled) {
        setTimeout(() => opts.onDragStartSettled!(), 60)
      }
    })
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging')
      card.style.cssText = ''
      document.querySelectorAll('.nav-card').forEach(el => {
        const h = el as HTMLElement
        h.style.transition = ''
        h.style.transform = ''
      })
    })
  }

  return card
}

export { DRAG_TYPE }

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
