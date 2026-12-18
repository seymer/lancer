import type { QuickLink, OpenLinkIn, AppSettings } from '../types'
import { getQuickLinks, saveQuickLinks, getQuickLinksMode, saveQuickLinksMode, getQuickLinksEditMode, saveQuickLinksEditMode, subscribeQuickLinksStorage } from '../store/storage'
import { t } from '../i18n'
import { escHtml as escapeHtml, sanitizeHref } from '../utils/escHtml'
import { openLinkByMode } from '../utils/openLink'
import { getRemixClassForStyle } from '../utils/icon'
import { QuickLinkModal } from './QuickLinkModal'
import { attachArrowReorder } from './reorderA11y'
import Sortable from 'sortablejs'

const MAX_VISIBLE = 8
let quickLinkModal: QuickLinkModal | null = null
let lastOpenLinkIn: OpenLinkIn | undefined
let lastSettings: AppSettings | undefined
let _docClickHandler: ((e: Event) => void) | null = null
let _sortableInstance: Sortable | null = null
let activeQuickLinksContainer: HTMLElement | null = null
let quickLinksStorageUnsubscribe: (() => void) | null = null

/** Re-render the live quick-links bar when another context changes quick links. */
function ensureQuickLinksStorageSubscription(): void {
  if (quickLinksStorageUnsubscribe) return
  quickLinksStorageUnsubscribe = subscribeQuickLinksStorage(() => {
    const container = activeQuickLinksContainer
    if (container?.isConnected) void renderQuickLinks(container)
  })
}

/** Keep keyboard focus on the equivalent element when render() rebuilds the bar. */
interface FocusSnapshot { id?: string; dataId?: string; cls?: string }

function snapshotFocus(container: HTMLElement): FocusSnapshot | null {
  const active = document.activeElement as HTMLElement | null
  if (!active || !container.contains(active)) return null
  return { id: active.id || undefined, dataId: active.dataset.id, cls: Array.from(active.classList)[0] }
}

function restoreFocusSnapshot(container: HTMLElement, snapshot: FocusSnapshot | null): void {
  if (!snapshot) return
  let target: HTMLElement | null = null
  if (snapshot.id) target = container.querySelector<HTMLElement>(`#${CSS.escape(snapshot.id)}`)
  if (!target && snapshot.dataId && snapshot.cls) {
    target = container.querySelector<HTMLElement>(`.${CSS.escape(snapshot.cls)}[data-id="${CSS.escape(snapshot.dataId)}"]`)
  }
  if (target && !target.hasAttribute('disabled')) target.focus()
}

function getModal(): QuickLinkModal {
  if (!quickLinkModal) quickLinkModal = new QuickLinkModal()
  return quickLinkModal
}

export async function renderQuickLinks(container: HTMLElement, options?: { openLinkIn?: OpenLinkIn; settings?: AppSettings }): Promise<void> {
  activeQuickLinksContainer = container
  ensureQuickLinksStorageSubscription()
  if (options?.openLinkIn !== undefined) lastOpenLinkIn = options.openLinkIn
  if (options?.settings !== undefined) lastSettings = options.settings
  const openLinkIn = lastOpenLinkIn ?? 'newTab'
  const mode = await getQuickLinksMode()

  if (mode === 'hidden') {
    if (_sortableInstance) { _sortableInstance.destroy(); _sortableInstance = null }
    container.innerHTML = ''
    container.classList.add('quick-links-hidden')
    document.body.classList.add('quick-links-hidden')
    return
  }
  document.body.classList.remove('quick-links-hidden')

  async function render(): Promise<void> {
    const modeNow = await getQuickLinksMode()
    if (modeNow === 'hidden') {
      if (_sortableInstance) { _sortableInstance.destroy(); _sortableInstance = null }
      container.innerHTML = ''
      container.classList.add('quick-links-hidden')
      document.body.classList.add('quick-links-hidden')
      return
    }
    container.classList.remove('quick-links-hidden')
    document.body.classList.remove('quick-links-hidden')

    const currentSettings = lastSettings ?? { iconStyle: 'line' } as AppSettings
    const iconStyle = currentSettings.iconStyle ?? 'line'
    const linksNow = await getQuickLinks()
    const visibleLinks = linksNow.slice(0, MAX_VISIBLE)
    const editMode = await getQuickLinksEditMode()

    const menuId = 'quickLinksMenu'
    const focusSnapshot = snapshotFocus(container)
    container.className = 'quick-links-wrap' + (editMode ? ' quick-links-editing' : '')
    const cellsHtml = visibleLinks.map((link: QuickLink) => {
      const iconBase = link.icon.replace(/^ri-/, '')
      const iconClass = getRemixClassForStyle(`ri-${iconBase}`, iconStyle)
      return `
      <span class="quick-link-cell" data-id="${escapeHtml(link.id)}">
        ${editMode ? `<button type="button" class="quick-link-remove" data-id="${escapeHtml(link.id)}" aria-label="${escapeHtml(`${t('delete')}: ${link.name}`)}" title="${escapeHtml(`${t('delete')}: ${link.name}`)}"><i class="remix-icon ri-close-line" aria-hidden="true"></i></button>
        <button type="button" class="quick-link-drag-handle" data-id="${escapeHtml(link.id)}" title="${escapeHtml(t('quickLinkDrag'))}" aria-label="${escapeHtml(`${t('quickLinkDrag')}: ${link.name}`)}"><i class="remix-icon ri-draggable-2-line" aria-hidden="true"></i></button>` : ''}
        <a href="${sanitizeHref(link.url)}" class="quick-link" data-id="${escapeHtml(link.id)}" title="${escapeHtml(link.name)}" ${openLinkIn === 'newTab' ? 'target="_blank" rel="noopener noreferrer"' : ''}>
          <i class="remix-icon ${escapeHtml(iconClass)}"></i>
          <span>${escapeHtml(link.name)}</span>
        </a>
      </span>
    `}).join('')
    const addBtnHtml = editMode
      ? `<button type="button" class="quick-link quick-link-add" id="addQuickLinkBtn" title="${t('add')}">
        <i class="remix-icon ri-add-line"></i>
        <span>${t('add')}</span>
      </button>`
      : ''
    container.innerHTML = `
      <div class="quick-links-center">
        <div class="quick-links-view" id="quickLinksSortable">
          ${cellsHtml}
          ${addBtnHtml}
        </div>
      </div>
      <div class="quick-links-actions">
        ${editMode ? `<button type="button" class="quick-links-done-btn" id="quickLinksDoneBtn" title="${t('quickLinksEditDone')}">${t('quickLinksEditDone')}</button>` : ''}
        <span class="quick-links-menu-wrap">
          <button type="button" class="quick-links-menu-btn" id="quickLinksMenuBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}" aria-label="${escapeHtml(t('quickLinksEditMode'))}" title="${escapeHtml(t('quickLinksEditMode'))}">
            <i class="remix-icon ri-more-2-fill" aria-hidden="true"></i>
          </button>
        </span>
        <div class="quick-links-dropdown" id="${menuId}" role="menu" aria-labelledby="quickLinksMenuBtn" hidden>
          <button type="button" role="menuitemcheckbox" aria-checked="${editMode}" data-action="toggle-edit">${editMode ? t('quickLinksEditDone') : t('quickLinksEditMode')}</button>
          <button type="button" role="menuitem" data-mode="hidden">${t('quickLinksHidden')}</button>
        </div>
      </div>
    `

    if (openLinkIn === 'focusTab') {
      container.querySelectorAll<HTMLAnchorElement>('.quick-link[href]').forEach((anchor) => {
        anchor.addEventListener('click', (e) => {
          e.preventDefault()
          void openLinkByMode(anchor.getAttribute('href') ?? '', 'focusTab')
        })
      })
    }

    if (_sortableInstance) {
      _sortableInstance.destroy()
      _sortableInstance = null
    }

    if (editMode) {
      container.querySelector('#addQuickLinkBtn')?.addEventListener('click', (e) => {
        e.preventDefault()
        openAddModal()
      })
      container.querySelectorAll('.quick-link-remove').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.preventDefault()
          e.stopPropagation()
          const id = (btn as HTMLElement).dataset.id
          if (id) {
            const list = (await getQuickLinks()).filter((l: QuickLink) => l.id !== id)
            await saveQuickLinks(list)
            render()
          }
        })
      })
      const sortableEl = container.querySelector('#quickLinksSortable') as HTMLElement
      if (sortableEl) {
        _sortableInstance = Sortable.create(sortableEl, {
          draggable: '.quick-link-cell',
          group: { name: 'quick-links', pull: false, put: false },
          forceFallback: true,
          fallbackTolerance: 6,
          filter: '.quick-link-add',
          preventOnFilter: true,
          animation: 150,
          ghostClass: 'sortable-ghost',
          chosenClass: 'sortable-chosen',
          dragClass: 'sortable-drag',
          onStart() { document.documentElement.classList.add('is-dragging') },
          async onEnd(_evt: Sortable.SortableEvent) {
            document.documentElement.classList.remove('is-dragging')
            const list = await getQuickLinks()
            const cells = sortableEl.querySelectorAll('.quick-link-cell')
            const orderedIds = Array.from(cells).map((el) => (el as HTMLElement).dataset.id).filter(Boolean) as string[]
            if (orderedIds.length === 0) return
            const rest = list.filter((l) => !orderedIds.includes(l.id))
            const reordered = orderedIds.map((id) => list.find((l) => l.id === id)).filter(Boolean) as QuickLink[]
            await saveQuickLinks([...reordered, ...rest])
          },
        })
        sortableEl.querySelectorAll<HTMLButtonElement>('.quick-link-drag-handle').forEach(handle => {
          const cell = handle.closest<HTMLElement>('.quick-link-cell')
          if (!cell) return
          const linkName = visibleLinks.find(l => l.id === handle.dataset.id)?.name ?? ''
          attachArrowReorder(handle, {
            label: `${t('quickLinkDrag')}: ${linkName}`,
            getIndex: () => Array.from(sortableEl.querySelectorAll<HTMLElement>('.quick-link-cell')).indexOf(cell),
            getCount: () => sortableEl.querySelectorAll('.quick-link-cell').length,
            onMove: async (from, to) => {
              const cells = Array.from(sortableEl.querySelectorAll<HTMLElement>('.quick-link-cell'))
              const reference = cells[to > from ? from + 1 : from - 1]
              if (reference?.parentNode) reference.parentNode.insertBefore(cell, to > from ? reference.nextSibling : reference)
              const orderedIds = Array.from(sortableEl.querySelectorAll<HTMLElement>('.quick-link-cell'))
                .map(el => el.dataset.id).filter(Boolean) as string[]
              const list = await getQuickLinks()
              await saveQuickLinks([
                ...orderedIds.map(id => list.find(l => l.id === id)).filter(Boolean) as QuickLink[],
                ...list.filter(l => !orderedIds.includes(l.id)),
              ])
              render()
            },
          })
        })
      }
    }

    const menuBtn = container.querySelector('#quickLinksMenuBtn') as HTMLElement
    const dropdown = container.querySelector(`#${menuId}`) as HTMLElement
    container.querySelector('#quickLinksDoneBtn')?.addEventListener('click', async () => {
      await saveQuickLinksEditMode(false)
      render()
    })
    const closeDropdown = (restoreTrigger = false): void => {
      dropdown.hidden = true
      menuBtn?.setAttribute('aria-expanded', 'false')
      if (restoreTrigger) menuBtn?.focus()
    }
    const openDropdown = (): void => {
      dropdown.hidden = false
      menuBtn?.setAttribute('aria-expanded', 'true')
      requestAnimationFrame(() => dropdown.querySelector<HTMLButtonElement>('[role="menuitem"], [role="menuitemcheckbox"]')?.focus())
    }
    menuBtn?.addEventListener('click', (e) => {
      e.stopPropagation()
      if (dropdown.hidden) openDropdown()
      else closeDropdown()
    })
    menuBtn?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && dropdown.hidden) {
        e.preventDefault()
        openDropdown()
      }
    })
    dropdown?.addEventListener('keydown', (e) => {
      const items = Array.from(dropdown.querySelectorAll<HTMLButtonElement>('[role="menuitem"], [role="menuitemcheckbox"]'))
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeDropdown(true)
        return
      }
      if (e.key === 'Tab') {
        closeDropdown()
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        if (items.length === 0) return
        const current = items.indexOf(document.activeElement as HTMLButtonElement)
        const next = e.key === 'Home' ? 0
          : e.key === 'End' ? items.length - 1
            : e.key === 'ArrowDown' ? (current + 1) % items.length
              : (current - 1 + items.length) % items.length
        items[next]?.focus()
      }
    })
    dropdown?.querySelector('button[data-action="toggle-edit"]')?.addEventListener('click', async () => {
      await saveQuickLinksEditMode(!(await getQuickLinksEditMode()))
      closeDropdown()
      render()
    })
    dropdown?.querySelectorAll('button[data-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const modeVal = (btn as HTMLElement).dataset.mode as 'hidden'
        await saveQuickLinksMode(modeVal)
        closeDropdown()
        renderQuickLinks(container)
      })
    })
    if (_docClickHandler) document.removeEventListener('click', _docClickHandler)
    _docClickHandler = () => closeDropdown()
    document.addEventListener('click', _docClickHandler)

    restoreFocusSnapshot(container, focusSnapshot)
  }

  await render()
}

function openAddModal(): void {
  getModal().open().then(async (result) => {
    if (!result) return
    const links = await getQuickLinks()
    links.push(result)
    await saveQuickLinks(links)
    renderQuickLinks(document.getElementById('quickLinks')!)
  })
}

