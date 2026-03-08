import type { NavGroup, AppSettings } from '../types'
import { createNavCard, DRAG_TYPE, type NavCardCallbacks } from './NavCard'
import { t } from '../i18n'

export interface GroupBlockCallbacks extends NavCardCallbacks {
  onAddCard: (groupId: string) => void
  onToggleCollapse: (groupId: string) => void
  onRenameGroup?: (groupId: string) => void
  onDeleteGroup?: (groupId: string) => void
  onCardDrop?: (fromGroupId: string, itemId: string, toGroupId: string, toIndex: number) => void
}

export function createGroupBlock(
  group: NavGroup,
  settings: AppSettings,
  cbs: GroupBlockCallbacks,
): HTMLElement {
  const block = document.createElement('div')
  block.className = 'group-block'
  block.dataset.groupId = group.id

  // Header
  const header = document.createElement('div')
  header.className = 'group-header'
  header.innerHTML = `
    <div class="group-collapse-btn ${group.collapsed ? 'collapsed' : ''}">▾</div>
    <span class="group-name">${escHtml(group.name)}</span>
    <span class="group-count">${group.items.length}</span>
  `
  const addBtn = document.createElement('button')
  addBtn.className = 'group-add-btn'
  addBtn.innerHTML = '<i class="ri-add-line" aria-hidden="true"></i>'
  addBtn.title = t('addNav')
  addBtn.addEventListener('click', e => {
    e.stopPropagation()
    cbs.onAddCard(group.id)
  })
  header.appendChild(addBtn)
  if (cbs.onRenameGroup) {
    const renameBtn = document.createElement('button')
    renameBtn.className = 'group-menu-btn'
    renameBtn.innerHTML = '<i class="ri-edit-line" aria-hidden="true"></i>'
    renameBtn.title = t('renameGroup')
    renameBtn.addEventListener('click', e => { e.stopPropagation(); cbs.onRenameGroup!(group.id) })
    header.appendChild(renameBtn)
  }
  if (cbs.onDeleteGroup) {
    const delBtn = document.createElement('button')
    delBtn.className = 'group-menu-btn group-menu-btn--danger'
    delBtn.innerHTML = '<i class="ri-delete-bin-line" aria-hidden="true"></i>'
    delBtn.title = t('deleteGroup')
    delBtn.addEventListener('click', e => { e.stopPropagation(); cbs.onDeleteGroup!(group.id) })
    header.appendChild(delBtn)
  }
  header.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) return
    cbs.onToggleCollapse(group.id)
  })

  // Grid
  const grid = document.createElement('div')
  grid.className = `cards-grid${group.collapsed ? ' collapsed' : ''}`
  grid.id = `grid_${group.id}`

  const FLIP_DUR = 180
  let dragStartIndex = -1

  function runLeaveFlowAndFlip(): void {
    const dragging = grid.querySelector<HTMLElement>('.nav-card.dragging')
    if (!dragging) return
    
    const allCards = Array.from(grid.querySelectorAll<HTMLElement>('.nav-card'))
    dragStartIndex = allCards.indexOf(dragging)
    
    const rect = dragging.getBoundingClientRect()
    const others = allCards.filter(el => el !== dragging)
    const oldRects = new Map<HTMLElement, DOMRect>()
    others.forEach(el => { oldRects.set(el, el.getBoundingClientRect()) })
    
    dragging.style.position = 'fixed'
    dragging.style.left = `${rect.left}px`
    dragging.style.top = `${rect.top}px`
    dragging.style.width = `${rect.width}px`
    dragging.style.height = `${rect.height}px`
    dragging.style.margin = '0'
    dragging.style.pointerEvents = 'none'
    dragging.style.zIndex = '1000'
    
    requestAnimationFrame(() => {
      others.forEach(el => {
        const newR = el.getBoundingClientRect()
        const oldR = oldRects.get(el)
        if (!oldR) return
        const dx = oldR.left - newR.left
        const dy = oldR.top - newR.top
        if (dx === 0 && dy === 0) return
        el.style.transform = `translate(${dx}px, ${dy}px)`
        el.style.transition = 'none'
      })
      requestAnimationFrame(() => {
        others.forEach(el => {
          el.style.transition = `transform ${FLIP_DUR}ms cubic-bezier(0.2, 0, 0.2, 1)`
          el.style.transform = ''
        })
      })
    })
  }

  group.items.forEach(item => {
    grid.appendChild(createNavCard(item, settings, cbs, {
      groupId: group.id,
      draggable: true,
      onDragStartSettled: cbs.onCardDrop ? runLeaveFlowAndFlip : undefined,
    }))
  })

  // Drag and drop：拖动到某位置时该位置往后腾出地方（占位符）+ 松手按落点插入
  if (cbs.onCardDrop) {
    const placeholder = document.createElement('div')
    placeholder.className = 'card-drop-placeholder'
    placeholder.setAttribute('aria-hidden', 'true')
    let lastPlaceholderIndex = -1
    let dragoverRaf = 0

    function getCardElements(): HTMLElement[] {
      return Array.from(grid.querySelectorAll<HTMLElement>('.nav-card')).filter(
        el => !el.classList.contains('dragging')
      )
    }

    function getDropIndex(clientX: number, clientY: number): number {
      const cards = getCardElements()
      if (cards.length === 0) return 0
      
      for (let i = 0; i < cards.length; i++) {
        const rect = cards[i].getBoundingClientRect()
        const midX = rect.left + rect.width / 2
        const midY = rect.top + rect.height / 2
        
        // 如果鼠标在当前卡片上方，插入到它前面
        if (clientY < rect.top) return i
        
        // 如果鼠标在当前卡片内
        if (clientY >= rect.top && clientY <= rect.bottom) {
          // 同一行：根据 X 坐标判断
          if (clientX < midX) return i
          // 检查是否是该行最后一个
          const nextCard = cards[i + 1]
          if (!nextCard || nextCard.getBoundingClientRect().top > rect.bottom) {
            return i + 1
          }
        }
      }
      
      return cards.length
    }

    function placePlaceholderAt(index: number): void {
      const cards = getCardElements()
      const addCardEl = grid.querySelector('.card-add')
      const ref = index < cards.length ? cards[index] : addCardEl
      if (!ref) {
        grid.appendChild(placeholder)
        return
      }
      if (placeholder.parentElement === grid && placeholder.nextElementSibling === ref) return

      // 只对需要移动的卡片做 FLIP：新位置之前的卡片（它们需要向前补位）
      const toFlip = cards.filter((_, i) => i < index)
      const oldRects = new Map<HTMLElement, DOMRect>()
      toFlip.forEach(el => { oldRects.set(el, el.getBoundingClientRect()) })

      grid.insertBefore(placeholder, ref)

      requestAnimationFrame(() => {
        toFlip.forEach(el => {
          const newR = el.getBoundingClientRect()
          const oldR = oldRects.get(el)
          if (!oldR) return
          const dx = oldR.left - newR.left
          const dy = oldR.top - newR.top
          if (dx === 0 && dy === 0) return
          el.style.transform = `translate(${dx}px, ${dy}px)`
          el.style.transition = 'none'
        })
        requestAnimationFrame(() => {
          toFlip.forEach(el => {
            el.style.transition = `transform ${FLIP_DUR}ms cubic-bezier(0.2, 0, 0.2, 1)`
            el.style.transform = ''
          })
        })
      })
    }

    function removePlaceholder(): void {
      placeholder.remove()
      grid.classList.remove('drop-target')
      lastPlaceholderIndex = -1
    }

    grid.addEventListener('dragover', (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
      grid.classList.add('drop-target')
      const x = e.clientX
      const y = e.clientY
      if (dragoverRaf) cancelAnimationFrame(dragoverRaf)
      dragoverRaf = requestAnimationFrame(() => {
        dragoverRaf = 0
        const index = getDropIndex(x, y)
        if (index !== lastPlaceholderIndex) {
          lastPlaceholderIndex = index
          placePlaceholderAt(index)
        }
      })
    })
    grid.addEventListener('dragleave', (e: DragEvent) => {
      if (!grid.contains(e.relatedTarget as Node)) removePlaceholder()
    })
    grid.addEventListener('drop', (e: DragEvent) => {
      e.preventDefault()
      const raw = e.dataTransfer?.getData(DRAG_TYPE)
      if (!raw) {
        removePlaceholder()
        return
      }
      const toIndex = placeholder.parentElement === grid 
        ? Array.from(grid.children).indexOf(placeholder)
        : getDropIndex(e.clientX, e.clientY)
      removePlaceholder()
      try {
        const { groupId: fromGroupId, itemId } = JSON.parse(raw) as { groupId: string; itemId: string }
        cbs.onCardDrop!(fromGroupId, itemId, group.id, toIndex)
      } catch {
        // ignore
      }
    })
  }

  // Add-card placeholder
  const addCard = document.createElement('div')
  addCard.className = 'card-add'
  addCard.innerHTML = `<span class="card-add-icon"><i class="ri-add-line" aria-hidden="true"></i></span><span>${t('addCard')}</span>`
  addCard.addEventListener('click', () => cbs.onAddCard(group.id))
  grid.appendChild(addCard)

  block.appendChild(header)
  block.appendChild(grid)
  return block
}

function escHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
