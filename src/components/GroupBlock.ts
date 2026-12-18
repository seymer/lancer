import type { NavGroup, AppSettings } from '../types'
import { createNavCard, closeActiveMenu, type NavCardCallbacks } from './NavCard'
import { t } from '../i18n'
import { escHtml, escAttr } from '../utils/escHtml'
import { attachArrowReorder } from './reorderA11y'
import Sortable from 'sortablejs'

export interface GroupBlockCallbacks extends NavCardCallbacks {
  onAddCard: (groupId: string) => void
  onToggleCollapse: (groupId: string) => void
  onRenameGroup?: (groupId: string) => void
  onDeleteGroup?: (groupId: string) => void
  onCardDrop?: (fromGroupId: string, itemId: string, toGroupId: string, toIndex: number) => void
  onGroupDrop?: (groupId: string, newIndex: number) => void
}

let activeSortables: Sortable[] = []
const groupSortableMap = new Map<string, Sortable>()

interface GridFocusSnapshot {
  dataId?: string
  cls?: string
}

const cssAttrEscape = (value: string): string => value.replace(/["\\]/g, '\\$&')

/** Remember a focused control before a group's card grid is rebuilt. */
function captureGridFocus(grid: HTMLElement): GridFocusSnapshot | null {
  const active = document.activeElement as HTMLElement | null
  if (!active || !grid.contains(active)) return null
  return { dataId: active.dataset.id, cls: Array.from(active.classList)[0] }
}

/** Put focus back on the equivalent control after the grid is rebuilt. */
function restoreGridFocus(grid: HTMLElement, snapshot: GridFocusSnapshot | null): void {
  if (!snapshot) return
  if (!snapshot.dataId || !snapshot.cls) return
  const target = grid.querySelector<HTMLElement>(
    `.${cssAttrEscape(snapshot.cls)}[data-id="${cssAttrEscape(snapshot.dataId)}"]`,
  )
  if (target && !target.hasAttribute('disabled')) target.focus()
}

/** Destroy all Sortable instances created by previous createGroupBlock calls. */
export function destroyGroupSortables(): void {
  for (const s of activeSortables) {
    try { s.destroy() } catch { /* already destroyed or detached */ }
  }
  activeSortables = []
  groupSortableMap.clear()
}

/** ArrowUp/ArrowDown on a card moves it within its group via the published drop callback. */
function attachCardKeyboardReorder(card: HTMLElement, grid: HTMLElement, groupId: string, cbs: GroupBlockCallbacks): void {
  if (!cbs.onCardDrop) return
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    // Don't hijack arrow keys used by the context menu or nested controls.
    const link = card.querySelector<HTMLElement>('.nav-card-link')
    if (e.target !== card && e.target !== link) return
    const cards = Array.from(grid.querySelectorAll<HTMLElement>(':scope > .nav-card'))
    const from = cards.indexOf(card)
    const to = from + (e.key === 'ArrowUp' ? -1 : 1)
    if (from < 0 || to < 0 || to >= cards.length) return
    e.preventDefault()
    e.stopPropagation()
    const itemId = card.dataset.id!
    cbs.onCardDrop!(groupId, itemId, groupId, to)
    // main.ts re-renders asynchronously after saving; restore focus best-effort.
    const refocus = (attempt: number): void => {
      if (attempt > 30) return
      const next = document.querySelector<HTMLElement>(
        `[data-group-id="${CSS.escape(groupId)}"] .nav-card[data-id="${CSS.escape(itemId)}"] .nav-card-link`
      )
      if (next && next.isConnected) { next.focus(); return }
      setTimeout(() => refocus(attempt + 1), 50)
    }
    setTimeout(() => refocus(0), 0)
  })
}

function ensurePlaceholderAtEnd(container?: HTMLElement | null): void {
  if (!container) return
  const placeholder = container.querySelector('.nav-card-add-placeholder')
  if (placeholder && container.lastElementChild !== placeholder) {
    container.appendChild(placeholder)
  }
}

function createAddCard(group: NavGroup, cbs: GroupBlockCallbacks): HTMLButtonElement {
  const addCard = document.createElement('button')
  addCard.type = 'button'
  addCard.className = 'nav-card-add-placeholder'
  addCard.innerHTML = `<i class="ri-add-line" aria-hidden="true"></i><span>${t('addNav')}</span>`
  addCard.setAttribute('aria-label', `${t('addNav')}: ${group.name}`)
  addCard.addEventListener('click', () => cbs.onAddCard(group.id))
  return addCard
}

/**
 * Refresh a single group block in-place (cards only, no full re-render).
 * Returns false if the block doesn't exist in the DOM.
 */
export function refreshGroupBlock(
  group: NavGroup,
  settings: AppSettings,
  cbs: GroupBlockCallbacks,
): boolean {
  const block = document.querySelector<HTMLElement>(`[data-group-id="${CSS.escape(group.id)}"]`)
  if (!block) return false
  closeActiveMenu()

  // Update count badge
  const countEl = block.querySelector('.group-count')
  if (countEl) countEl.textContent = String(group.items.length)

  const grid = block.querySelector<HTMLElement>(`#grid_${group.id}`)
  if (!grid) return false
  const focusSnapshot = captureGridFocus(grid)

  // Destroy old sortable for this grid
  const oldSortable = groupSortableMap.get(group.id)
  if (oldSortable) {
    try { oldSortable.destroy() } catch { /* ignore */ }
    activeSortables = activeSortables.filter(s => s !== oldSortable)
    groupSortableMap.delete(group.id)
  }

  grid.innerHTML = ''
  group.items.forEach(item => {
    const card = createNavCard(item, settings, cbs, { groupId: group.id })
    attachCardKeyboardReorder(card, grid, group.id, cbs)
    grid.appendChild(card)
  })

  grid.appendChild(createAddCard(group, cbs))
  restoreGridFocus(grid, focusSnapshot)

  if (cbs.onCardDrop) {
    const sortable = Sortable.create(grid, {
      draggable: '.nav-card',
      group: { name: 'nav-cards', pull: true, put: true },
      forceFallback: true,
      fallbackTolerance: 6,
      filter: '.card-more-btn',
      preventOnFilter: false,
      animation: 200,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      onMove(evt: unknown) {
        const dragged = (evt as { dragged?: HTMLElement }).dragged
        const related = (evt as { related?: HTMLElement }).related
        if (!dragged?.classList?.contains('nav-card')) return false
        // 占位卡始终排在所有卡片之后，悬停在占位卡上时强制插入在占位卡之前
        if (related?.classList?.contains('nav-card-add-placeholder')) return -1
        return true
      },
      onChange(evt: Sortable.SortableEvent) {
        ensurePlaceholderAtEnd(evt.to as HTMLElement)
      },
      onAdd(evt: Sortable.SortableEvent) {
        ensurePlaceholderAtEnd(evt.to as HTMLElement)
      },
      onStart() { document.documentElement.classList.add('is-dragging') },
      onEnd(evt: Sortable.SortableEvent) {
        document.documentElement.classList.remove('is-dragging')
        const toGrid = evt.to as HTMLElement
        const fromGrid = evt.from as HTMLElement
        ensurePlaceholderAtEnd(toGrid)
        ensurePlaceholderAtEnd(fromGrid)

        const fromGroupId = fromGrid.dataset.groupId
        const toGroupId = toGrid.dataset.groupId
        const itemId = (evt.item as HTMLElement).dataset.id
        if (!fromGroupId || !toGroupId || !itemId) return
        ;(evt.item as HTMLElement).dataset.groupId = toGroupId
        const toIndex = evt.newDraggableIndex ?? evt.newIndex ?? 0
        cbs.onCardDrop!(fromGroupId, itemId, toGroupId, toIndex)
      },
    })
    activeSortables.push(sortable)
    groupSortableMap.set(group.id, sortable)
  }

  return true
}

export function createGroupBlock(
  group: NavGroup,
  settings: AppSettings,
  cbs: GroupBlockCallbacks,
): HTMLElement {
  closeActiveMenu()
  const block = document.createElement('div')
  block.className = 'group-block'
  block.dataset.groupId = group.id

  const headingId = `group-name-${group.id}`
  block.setAttribute('role', 'group')
  block.setAttribute('aria-labelledby', headingId)

  const header = document.createElement('div')
  header.className = 'group-header'
  header.innerHTML = `
    <div class="group-drag-handle" title="${t('dragToReorder')}">
      <i class="ri-draggable" aria-hidden="true"></i>
    </div>
    <h2 class="group-name" id="${escAttr(headingId)}">${escHtml(group.name)}</h2>
    <span class="group-count">${group.items.length}</span>
  `
  const collapseButton = document.createElement('button')
  const collapseLabel = t(group.collapsed ? 'expandGroup' : 'collapseGroup', { name: group.name })
  collapseButton.type = 'button'
  collapseButton.className = `group-collapse-btn ${group.collapsed ? 'collapsed' : ''}`
  collapseButton.textContent = '▾'
  collapseButton.setAttribute('aria-label', collapseLabel)
  collapseButton.setAttribute('aria-expanded', String(!group.collapsed))
  collapseButton.setAttribute('aria-controls', `grid_${group.id}`)
  collapseButton.title = collapseLabel
  header.querySelector('.group-drag-handle')?.after(collapseButton)
  const groupHandle = header.querySelector<HTMLElement>('.group-drag-handle')
  if (groupHandle && cbs.onGroupDrop) {
    const siblings = (): HTMLElement[] => Array.from(block.parentElement?.querySelectorAll<HTMLElement>(':scope > .group-block') ?? [])
    attachArrowReorder(groupHandle, {
      label: t('dragToReorder'),
      getIndex: () => siblings().indexOf(block),
      getCount: () => siblings().length,
      onMove: (_from, to) => {
        cbs.onGroupDrop!(group.id, to)
        const list = siblings()
        if (to > _from) list[_from + 1]?.before(block)
        else list[_from - 1]?.after(block)
        groupHandle.focus()
      },
    })
  }
  collapseButton.addEventListener('click', e => {
    e.stopPropagation()
    cbs.onToggleCollapse(group.id)
  })
  const addBtn = document.createElement('button')
  addBtn.className = 'group-add-btn'
  addBtn.innerHTML = '<i class="ri-add-line" aria-hidden="true"></i>'
  addBtn.title = t('addNav')
  addBtn.setAttribute('aria-label', t('addNav'))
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
    renameBtn.setAttribute('aria-label', t('renameGroup'))
    renameBtn.addEventListener('click', e => { e.stopPropagation(); cbs.onRenameGroup!(group.id) })
    header.appendChild(renameBtn)
  }
  if (cbs.onDeleteGroup) {
    const delBtn = document.createElement('button')
    delBtn.className = 'group-menu-btn group-menu-btn--danger'
    delBtn.innerHTML = '<i class="ri-delete-bin-line" aria-hidden="true"></i>'
    delBtn.title = t('deleteGroup')
    delBtn.setAttribute('aria-label', t('deleteGroup'))
    delBtn.addEventListener('click', e => { e.stopPropagation(); cbs.onDeleteGroup!(group.id) })
    header.appendChild(delBtn)
  }
  header.addEventListener('click', (e) => {
    const target = e.target as HTMLElement
    if (target.closest('button') || target.closest('.group-drag-handle')) return
    cbs.onToggleCollapse(group.id)
  })

  // Grid
  const gridWrap = document.createElement('div')
  gridWrap.className = `cards-grid-wrap${group.collapsed ? ' collapsed' : ''}`
  const grid = document.createElement('div')
  grid.className = 'cards-grid'
  grid.id = `grid_${group.id}`
  grid.dataset.groupId = group.id

  group.items.forEach(item => {
    const card = createNavCard(item, settings, cbs, { groupId: group.id })
    attachCardKeyboardReorder(card, grid, group.id, cbs)
    grid.appendChild(card)
  })

  // 添加占位卡
  grid.appendChild(createAddCard(group, cbs))

  if (cbs.onCardDrop) {
    const sortable = Sortable.create(grid, {
      draggable: '.nav-card',
      group: { name: 'nav-cards', pull: true, put: true },
      forceFallback: true,
      fallbackTolerance: 6,
      filter: '.card-more-btn',
      preventOnFilter: false,
      animation: 200,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      onMove(evt: unknown) {
        const dragged = (evt as { dragged?: HTMLElement }).dragged
        const related = (evt as { related?: HTMLElement }).related
        if (!dragged?.classList?.contains('nav-card')) return false
        // 占位卡始终排在所有卡片之后，悬停在占位卡上时强制插入在占位卡之前
        if (related?.classList?.contains('nav-card-add-placeholder')) return -1
        return true
      },
      onChange(evt: Sortable.SortableEvent) {
        ensurePlaceholderAtEnd(evt.to as HTMLElement)
      },
      onAdd(evt: Sortable.SortableEvent) {
        ensurePlaceholderAtEnd(evt.to as HTMLElement)
      },
      onStart() { document.documentElement.classList.add('is-dragging') },
      onEnd(evt: Sortable.SortableEvent) {
        document.documentElement.classList.remove('is-dragging')
        const toGrid = evt.to as HTMLElement
        const fromGrid = evt.from as HTMLElement
        ensurePlaceholderAtEnd(toGrid)
        ensurePlaceholderAtEnd(fromGrid)

        const fromGroupId = fromGrid.dataset.groupId
        const toGroupId = toGrid.dataset.groupId
        const itemId = (evt.item as HTMLElement).dataset.id
        if (!fromGroupId || !toGroupId || !itemId) return
        ;(evt.item as HTMLElement).dataset.groupId = toGroupId
        const toIndex = evt.newDraggableIndex ?? evt.newIndex ?? 0
        cbs.onCardDrop!(fromGroupId, itemId, toGroupId, toIndex)
      },
    })
    activeSortables.push(sortable)
    groupSortableMap.set(group.id, sortable)
  }

  gridWrap.appendChild(grid)
  block.appendChild(header)
  block.appendChild(gridWrap)
  return block
}

