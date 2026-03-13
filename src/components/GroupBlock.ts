import type { NavGroup, AppSettings } from '../types'
import { createNavCard, type NavCardCallbacks } from './NavCard'
import { t } from '../i18n'
import Sortable from 'sortablejs'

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
  grid.dataset.groupId = group.id

  group.items.forEach(item => {
    grid.appendChild(createNavCard(item, settings, cbs, { groupId: group.id }))
  })

  // Add-card placeholder
  const addCard = document.createElement('div')
  addCard.className = 'card-add'
  addCard.innerHTML = `<span class="card-add-icon"><i class="ri-add-line" aria-hidden="true"></i></span><span>${t('addCard')}</span>`
  addCard.addEventListener('click', () => cbs.onAddCard(group.id))
  grid.appendChild(addCard)

  if (cbs.onCardDrop) {
    Sortable.create(grid, {
      draggable: '.nav-card',
      filter: '.card-add',
      preventOnFilter: true,
      group: { name: 'nav-cards', pull: true, put: true },
      animation: 200,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      onMove(evt: Sortable.MoveEvent) {
        if (evt.related?.classList?.contains('card-add') && evt.willInsertAfter) return false
        return true
      },
      onEnd(evt: Sortable.SortableEvent) {
        const fromGroupId = (evt.from as HTMLElement).dataset.groupId
        const toGroupId = (evt.to as HTMLElement).dataset.groupId
        const itemId = (evt.item as HTMLElement).dataset.id
        if (!fromGroupId || !toGroupId || !itemId) return
        const toIndex = evt.newIndex ?? 0
        cbs.onCardDrop!(fromGroupId, itemId, toGroupId, toIndex)
      },
    })
  }

  block.appendChild(header)
  block.appendChild(grid)
  return block
}

function escHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
