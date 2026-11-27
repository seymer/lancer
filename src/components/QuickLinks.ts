import type { QuickLink, OpenLinkIn, AppSettings } from '../types'
import { getQuickLinks, saveQuickLinks, getQuickLinksMode, saveQuickLinksMode, getQuickLinksEditMode, saveQuickLinksEditMode } from '../store/storage'
import { t } from '../i18n'
import { escHtml as escapeHtml, sanitizeHref } from '../utils/escHtml'
import { openLinkByMode } from '../utils/openLink'
import { getRemixClassForStyle } from '../utils/icon'
import { QuickLinkModal } from './QuickLinkModal'
import Sortable from 'sortablejs'

const MAX_VISIBLE = 8
let quickLinkModal: QuickLinkModal | null = null
let lastOpenLinkIn: OpenLinkIn | undefined
let lastSettings: AppSettings | undefined
let _docClickHandler: ((e: Event) => void) | null = null
let _sortableInstance: Sortable | null = null

function getModal(): QuickLinkModal {
  if (!quickLinkModal) quickLinkModal = new QuickLinkModal()
  return quickLinkModal
}

export async function renderQuickLinks(container: HTMLElement, options?: { openLinkIn?: OpenLinkIn; settings?: AppSettings }): Promise<void> {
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
    container.className = 'quick-links-wrap' + (editMode ? ' quick-links-editing' : '')
    const cellsHtml = visibleLinks.map((link: QuickLink) => {
      const iconBase = link.icon.replace(/^ri-/, '')
      const iconClass = getRemixClassForStyle(`ri-${iconBase}`, iconStyle)
      return `
      <span class="quick-link-cell" data-id="${escapeHtml(link.id)}">
        ${editMode ? `<button type="button" class="quick-link-remove" data-id="${escapeHtml(link.id)}" aria-label="${t('delete')}" title="${t('delete')}"><i class="remix-icon ri-close-line"></i></button>
        <span class="quick-link-drag-handle" data-id="${escapeHtml(link.id)}" title="${t('quickLinkDrag')}" aria-label="${t('quickLinkDrag')}"><i class="remix-icon ri-draggable-2-line"></i></span>` : ''}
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
        <div class="quick-links-actions">
          ${editMode ? `<button type="button" class="quick-links-done-btn" id="quickLinksDoneBtn" title="${t('quickLinksEditDone')}">${t('quickLinksEditDone')}</button>` : ''}
          <button type="button" class="quick-links-menu-btn" id="quickLinksMenuBtn" aria-haspopup="true" aria-expanded="false" title="${t('settings')}">
            <i class="remix-icon ri-more-2-fill"></i>
          </button>
          <div class="quick-links-dropdown" id="${menuId}" role="menu" hidden>
            <button type="button" role="menuitem" data-action="toggle-edit">${editMode ? t('quickLinksEditDone') : t('quickLinksEditMode')}</button>
            <button type="button" role="menuitem" data-mode="hidden">${t('quickLinksHidden')}</button>
          </div>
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
      }
    }

    const menuBtn = container.querySelector('#quickLinksMenuBtn') as HTMLElement
    const dropdown = container.querySelector(`#${menuId}`) as HTMLElement
    container.querySelector('#quickLinksDoneBtn')?.addEventListener('click', async () => {
      await saveQuickLinksEditMode(false)
      render()
    })
    menuBtn?.addEventListener('click', (e) => {
      e.stopPropagation()
      const open = dropdown.hidden
      dropdown.hidden = !open
      menuBtn.setAttribute('aria-expanded', String(!open))
    })
    dropdown?.querySelector('button[data-action="toggle-edit"]')?.addEventListener('click', async () => {
      await saveQuickLinksEditMode(!(await getQuickLinksEditMode()))
      dropdown.hidden = true
      menuBtn?.setAttribute('aria-expanded', 'false')
      render()
    })
    dropdown?.querySelectorAll('button[data-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const modeVal = (btn as HTMLElement).dataset.mode as 'hidden'
        await saveQuickLinksMode(modeVal)
        dropdown.hidden = true
        menuBtn?.setAttribute('aria-expanded', 'false')
        renderQuickLinks(container)
      })
    })
    if (_docClickHandler) document.removeEventListener('click', _docClickHandler)
    _docClickHandler = () => {
      if (!dropdown?.hidden) {
        dropdown.hidden = true
        menuBtn?.setAttribute('aria-expanded', 'false')
      }
    }
    document.addEventListener('click', _docClickHandler)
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

