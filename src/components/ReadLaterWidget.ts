import type { OpenLinkIn, ReadLaterData, ReadLaterGroup, ReadLaterItem } from '../types'
import { genId, getReadLaterData, saveReadLaterData, subscribeReadLaterStorage } from '../store/storage'
import { getLocale, t } from '../i18n'
import { escHtml, escAttr, sanitizeHref, validateUrl } from '../utils/escHtml'
import { isLocalOrPrivateUrl } from '../utils/localUrl'
import { encodeReadLaterShare, fitReadLaterShare, formatReadableShare, parseReadLaterShare } from '../utils/readLaterShare'
import { closeExtraNewTabs, resolveNewTabKeepId, retryTabOperation } from '../utils/tabCleanup'
import { filterOpenableUrls, focusExistingTab, isFileUrl } from '../utils/openLink'
import { extensionDetailsUrl, openExtensionDetails } from '../utils/extensionHelp'
import { saveAsBookmarkFolder, saveAsNavGroup, type TransferItem } from '../utils/readLaterTransfer'
import { showUndoToast } from '../utils/toast'
import { formatRelativeTime } from '../utils/time'
import type { ConfirmOptions } from './ConfirmModal'
import { DialogFocusScope, getTopmostDialog } from './dialogA11y'
import { WidgetFocusShell } from './WidgetFocusShell'

/** Sentinel for selection mode when source is ungrouped items */
const UNGROUPED_ID = '__ungrouped__'

export interface ReadLaterWidgetOptions {
  getOpenLinkIn: () => OpenLinkIn
  confirm: (opts: ConfirmOptions) => Promise<boolean>
  onToast?: (msg: string) => void
}

export class ReadLaterWidget {
  private el: HTMLElement
  private data: ReadLaterData = { ungrouped: [], groups: [] }
  private options: ReadLaterWidgetOptions
  private selectOverlay: HTMLElement | null = null
  private selectOverlayCleanup: (() => void) | null = null
  private selectScope: DialogFocusScope | null = null
  private addAllOverlay: HTMLElement | null = null
  private addAllScope: DialogFocusScope | null = null
  private regroupOverlay: HTMLElement | null = null
  private regroupScope: DialogFocusScope | null = null
  private importOverlay: HTMLElement | null = null
  private importScope: DialogFocusScope | null = null
  private shareOverlay: HTMLElement | null = null
  private shareScope: DialogFocusScope | null = null
  private fileAccessOverlay: HTMLElement | null = null
  private fileAccessScope: DialogFocusScope | null = null
  private groupMenu: HTMLElement | null = null
  private groupMenuAnchor: HTMLElement | null = null
  private groupCollapsed = new Map<string, boolean>()
  /** Group id currently in selection mode */
  private selectionModeGroupId: string | null = null
  /** Selected item ids */
  private selectedItemIds = new Set<string>()
  private unsubscribeStorage: () => void = () => {}
  /** View mode: default list or grouped by domain */
  private viewMode: 'default' | 'byDomain' = 'default'
  private focusShell = new WidgetFocusShell()
  private wbQuery = ''
  private wbSearchInput: HTMLInputElement | null = null
  private wbListEl: HTMLElement | null = null
  private wbKeyHandler: ((e: KeyboardEvent) => void) | null = null

  constructor(options: ReadLaterWidgetOptions) {
    this.options = options
    this.el = this.build()
    this.load()
    this.unsubscribeStorage = subscribeReadLaterStorage(() => this.load())
  }

  destroy(): void {
    this.unsubscribeStorage()
    this.closeGroupMenu()
    this.focusShell.close()
    this.closeSelectOverlay()
    this.closeAddAllOverlay()
    this.closeRegroupOverlay()
    this.closeImportOverlay()
    this.closeShareOverlay()
    this.closeFileAccessOverlay()
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-read-later'
    el.innerHTML = `
      <div class="widget-header">
        <h2 class="widget-title">${t('readLaterTitle')}</h2>
        <div class="widget-header-actions">
          <button type="button" class="widget-action" id="rlShareAll" title="${t('readLaterShareAll')}" aria-label="${t('readLaterShareAll')}"><i class="ri-share-forward-line" aria-hidden="true"></i></button>
          <button type="button" class="widget-action" id="rlImport" title="${t('readLaterImport')}" aria-label="${t('readLaterImport')}"><i class="ri-clipboard-line" aria-hidden="true"></i></button>
          <button type="button" class="widget-action read-later-view-toggle" id="rlViewToggle" title="${t('readLaterViewByDomain')}" aria-label="${t('readLaterViewByDomain')}" aria-pressed="false"><i class="ri-node-tree" aria-hidden="true"></i></button>
          <button type="button" class="widget-action widget-action-danger" id="rlClearAll">${t('readLaterClearAll')}</button>
        </div>
      </div>
      <div class="widget-actions-row">
        <button type="button" class="widget-action" id="rlAddAll" title="${t('readLaterAddAll')}">${t('readLaterAddAllShort')}</button>
        <button type="button" class="widget-action" id="rlSelectSome" title="${t('readLaterSelectSome')}">${t('readLaterSelectSomeShort')}</button>
        <button type="button" class="widget-action" id="rlRestoreAll" title="${t('readLaterRestoreAll')}">${t('readLaterRestoreAllShort')}</button>
        <button type="button" class="widget-action" id="rlDedupe" title="${t('readLaterDedupeHint')}">${t('readLaterDedupeShort')}</button>
      </div>
      <div class="read-later-list" id="rlList"></div>
      <button type="button" class="widget-footer-btn" id="rlOpenWorkbench" title="${escAttr(t('readLaterSeeAllHint'))}" aria-haspopup="dialog">
        <span class="widget-footer-label">${escHtml(t('readLaterSeeAll'))}</span>
        <span class="widget-footer-count" id="rlOpenCount"></span>
        <i class="ri-arrow-right-s-line" aria-hidden="true"></i>
      </button>
    `
    el.querySelector('#rlOpenWorkbench')!.addEventListener('click', () => this.openFocusView())
    el.querySelector('#rlAddAll')!.addEventListener('click', () => this.openAddAllOverlay())
    el.querySelector('#rlRestoreAll')!.addEventListener('click', () => this.restoreAll())
    el.querySelector('#rlSelectSome')!.addEventListener('click', () => this.openSelectTabs())
    el.querySelector('#rlClearAll')!.addEventListener('click', () => this.clearAll())
    el.querySelector('#rlDedupe')!.addEventListener('click', () => { void this.dedupeAll() })
    el.querySelector('#rlShareAll')!.addEventListener('click', () => this.shareAll())
    el.querySelector('#rlImport')!.addEventListener('click', () => this.openImportOverlay())
    el.querySelector('#rlViewToggle')!.addEventListener('click', () => {
      this.setViewMode(this.viewMode === 'default' ? 'byDomain' : 'default')
    })
    return el
  }

  private shareAll(): void {
    this.share([
      ...this.data.ungrouped.map(x => ({ url: x.url, title: x.title })),
      ...this.data.groups.flatMap(g => g.items.map(x => ({ url: x.url, title: x.title }))),
    ])
  }

  private setViewMode(mode: 'default' | 'byDomain'): void {
    if (this.viewMode === mode) return
    this.viewMode = mode
    // By-domain view has no selection affordance, so a pending selection
    // would be invisible; drop it instead of carrying hidden state.
    if (this.selectionModeGroupId) {
      this.selectionModeGroupId = null
      this.selectedItemIds.clear()
      this.closeRegroupOverlay()
    }
    this.syncViewToggle()
    this.render()
  }

  /** Keep the sidebar's view-toggle button in step with the shared view mode. */
  private syncViewToggle(): void {
    const btn = this.el.querySelector<HTMLButtonElement>('#rlViewToggle')
    if (!btn) return
    const byDomain = this.viewMode === 'byDomain'
    btn.classList.toggle('is-active', byDomain)
    btn.setAttribute('aria-pressed', String(byDomain))
    btn.title = byDomain ? t('readLaterViewDefault') : t('readLaterViewByDomain')
    btn.setAttribute('aria-label', btn.title)
  }

  private async load(): Promise<void> {
    this.data = await getReadLaterData()
    this.render()
  }

  private async persist(): Promise<void> {
    await saveReadLaterData(this.data)
    // A local storage write already notifies subscribeReadLaterStorage(), which
    // calls load() -> render(). Rendering again here causes two full list
    // rebuilds per click and can replace the nodes under an in-flight click.
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) this.render()
  }

  private async openUrl(url: string): Promise<boolean> {
    const safeUrl = validateUrl(url)
    if (!safeUrl) return false
    const mode = this.options.getOpenLinkIn()

    if (mode === 'focusTab' && await focusExistingTab(safeUrl)) {
      this.options.onToast?.(t('readLaterFocusedExisting'))
      return true
    }

    // chrome.tabs is used instead of window.open(): window.open cannot open
    // file:// URLs from an extension page at all, while tabs.create can.
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      if (/^file:\/\//i.test(safeUrl) && chrome.extension?.isAllowedFileSchemeAccess) {
        const allowed = await new Promise<boolean>(resolve => chrome.extension.isAllowedFileSchemeAccess(resolve))
        if (!allowed) {
          this.options.onToast?.(t('readLaterFileAccessRequired'))
          this.showFileAccessHelp()
          return false
        }
      }
      try {
        if (mode !== 'currentTab') {
          await retryTabOperation(() => chrome.tabs.create({ url: safeUrl }))
        } else {
          // Don't await — the current tab navigates away and the page may unload.
          void retryTabOperation(() => chrome.tabs.update({ url: safeUrl }))
            .catch(() => this.options.onToast?.(t('readLaterOpenFailed')))
        }
        return true
      } catch {
        this.options.onToast?.(t('readLaterOpenFailed'))
        return false
      }
    }

    if (mode !== 'currentTab') {
      if (!window.open(safeUrl, '_blank', 'noopener,noreferrer')) return false
    } else {
      window.location.href = safeUrl
    }
    return true
  }

  private formatAddedAt(ts: number): string {
    const d = new Date(ts)
    return d.toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  /** Native buttons are preferred; these legacy spans keep their markup and gain keyboard support. */
  private enableKeyboardButtons(root: ParentNode): void {
    root.querySelectorAll<HTMLElement>('[role="button"][tabindex="0"]').forEach(el => {
      if (el.classList.contains('read-later-item-cb')) return
      if (!el.hasAttribute('aria-label') && el.title) el.setAttribute('aria-label', el.title)
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return
        e.preventDefault()
        el.click()
      })
    })
  }

  private closeGroupMenu(): void {
    const anchor = this.groupMenuAnchor
    if (anchor?.isConnected) anchor.setAttribute('aria-expanded', 'false')
    this.groupMenu?.remove()
    this.groupMenu = null
    this.groupMenuAnchor = null
    document.removeEventListener('keydown', this.groupMenuKeyHandler)
    document.removeEventListener('click', this.groupMenuOutsideHandler)
    if (anchor?.isConnected) anchor.focus()
  }

  private groupMenuKeyHandler = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.closeGroupMenu()
  }

  private groupMenuOutsideHandler = (e: MouseEvent): void => {
    if (!this.groupMenu?.contains(e.target as Node)) this.closeGroupMenu()
  }

  private showGroupMenu(anchor: HTMLElement, target: { groupId: string; name: string; items: TransferItem[]; shareName?: string }): void {
    this.closeGroupMenu()
    const menu = document.createElement('div')
    menu.className = 'read-later-group-menu'
    if (anchor.closest('.widget-focus-overlay')) menu.classList.add('read-later-group-menu--modal')
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', `${t('readLaterGroupMenu')}: ${target.name}`)
    // The menu also carries restore-and-remove and move-to-navigation so the
    // touch layout can drop those two header chips without losing the actions.
    menu.innerHTML = `
      <button type="button" role="menuitem" data-action="share"><i class="ri-share-line" aria-hidden="true"></i> ${t('readLaterShare')}</button>
      <button type="button" role="menuitem" data-action="bookmarks"><i class="ri-bookmark-line" aria-hidden="true"></i> ${t('readLaterExportBookmarks')}</button>
      <div class="read-later-menu-sep"></div>
      <button type="button" role="menuitem" data-action="restore"><i class="ri-restart-line" aria-hidden="true"></i> ${t('readLaterRestoreKeep')}</button>
      <button type="button" role="menuitem" data-action="restore-remove"><i class="ri-external-link-line" aria-hidden="true"></i> ${t('readLaterRestoreAndRemove')}</button>
      <button type="button" role="menuitem" data-action="to-nav"><i class="ri-folder-transfer-line" aria-hidden="true"></i> ${t('readLaterMoveToNav')}</button>
      <div class="read-later-menu-sep"></div>
      <button type="button" role="menuitem" class="is-danger" data-action="delete"><i class="ri-close-line" aria-hidden="true"></i> ${t('delete')}</button>
    `
    menu.addEventListener('click', (e) => {
      e.stopPropagation()
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
      if (!btn) return
      const action = btn.dataset.action
      this.closeGroupMenu()
      if (action === 'bookmarks') void this.transferBundle(target, 'bookmarks')
      else if (action === 'share') this.share(target.items, target.shareName)
      else if (action === 'restore' || action === 'restore-remove') {
        const remove = action === 'restore-remove'
        if (target.groupId === UNGROUPED_ID) void this.restoreUngrouped(remove)
        else void this.restoreGroup(target.groupId, remove)
      }
      else if (action === 'to-nav') void this.transferBundle(target, 'nav')
      else if (action === 'delete') {
        if (target.groupId === UNGROUPED_ID) void this.clearUngrouped()
        else void this.deleteGroup(target.groupId)
      }
    })
    document.body.appendChild(menu)
    const rect = anchor.getBoundingClientRect()
    const width = menu.offsetWidth
    const left = Math.min(rect.right - width, window.innerWidth - width - 8)
    menu.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`
    menu.style.left = `${Math.max(8, left)}px`
    this.groupMenu = menu
    this.groupMenuAnchor = anchor
    anchor.setAttribute('aria-expanded', 'true')
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'))
    menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = e.key === 'ArrowDown'
        ? (index + 1) % items.length
        : (index - 1 + items.length) % items.length
      items[next]?.focus()
    })
    items[0]?.focus()
    setTimeout(() => {
      document.addEventListener('keydown', this.groupMenuKeyHandler)
      document.addEventListener('click', this.groupMenuOutsideHandler)
    }, 0)
  }

  private async transferBundle(target: { groupId: string; name: string; items: TransferItem[] }, kind: 'nav' | 'bookmarks'): Promise<void> {
    const result = kind === 'nav'
      ? await saveAsNavGroup(target.items, target.name)
      : await saveAsBookmarkFolder(target.items, `Lancer / ${target.name}`)
    if (!result.ok || result.count === 0) {
      this.options.onToast?.(t('readLaterTransferFailed'))
      return
    }
    if (target.groupId === UNGROUPED_ID) this.data.ungrouped = []
    else this.data.groups = this.data.groups.filter(group => group.id !== target.groupId)
    await this.persist()
    if (kind === 'nav') document.dispatchEvent(new CustomEvent('lancer:workspace-changed'))
    this.options.onToast?.(kind === 'nav'
      ? t('readLaterMovedToNav', { count: String(result.count) })
      : t('readLaterExportedBookmarks', { count: String(result.count) }))
  }

  private render(): void {
    this.closeGroupMenu()
    this.renderSidebar()
    if (this.focusShell.isOpen) this.renderWorkbench()
  }

  /** The root that currently owns interaction: the workbench when open, else the sidebar. */
  private activeRoot(): ParentNode {
    return this.focusShell.isOpen && this.focusShell.body ? this.focusShell.body : this.el
  }

  private renderSidebar(): void {
    const list = this.el.querySelector('#rlList')!
    list.innerHTML = ''

    const total = this.data.ungrouped.length + this.data.groups.reduce((s, g) => s + g.items.length, 0)
    const count = this.el.querySelector<HTMLElement>('#rlOpenCount')
    if (count) count.textContent = `(${total})`
    if (total === 0) {
      list.innerHTML = `
        <div class="read-later-empty">
          <i class="ri-bookmark-line read-later-empty-icon" aria-hidden="true"></i>
          <p class="read-later-empty-title">${t('readLaterEmpty')}</p>
          <p class="read-later-empty-hint">${t('readLaterEmptyHint')}</p>
        </div>
      `
      return
    }

    if (this.viewMode === 'byDomain') {
      this.renderByDomain(list)
      return
    }

    // Ungrouped
    if (this.data.ungrouped.length > 0) {
      const section = document.createElement('div')
      section.className = 'read-later-section read-later-ungrouped-section'
      const isUngroupedSelectMode = this.selectionModeGroupId === UNGROUPED_ID
      const canUngroupedSelect = this.data.ungrouped.length > 0
      const ungroupedHeadActions = isUngroupedSelectMode
        ? `
          <span class="read-later-group-select-cancel" data-ungrouped role="button" tabindex="0">${t('readLaterSelectModeCancel')}</span>
          <span class="read-later-group-share-selected" data-ungrouped role="button" tabindex="0" title="${t('readLaterShareSelected')}">${t('readLaterShare')}</span>
          <span class="read-later-group-move-btn" data-ungrouped role="button" tabindex="0" title="${t('readLaterMoveSelected')}">${t('readLaterMoveSelected')}</span>
        `
        : (canUngroupedSelect
          ? `<span class="read-later-group-select-btn" data-ungrouped role="button" tabindex="0" aria-label="${t('readLaterSelectMode')}" title="${t('readLaterSelectMode')}"><i class="ri-checkbox-multiple-line" aria-hidden="true"></i></span>`
          : '') + `
          <span class="read-later-group-restore" data-ungrouped role="button" tabindex="0" aria-label="${t('readLaterRestoreKeep')}" title="${t('readLaterRestoreKeep')}"><i class="ri-restart-line" aria-hidden="true"></i></span>
          <span class="read-later-group-restore-remove" data-ungrouped role="button" tabindex="0" aria-label="${t('readLaterRestoreAndRemove')}" title="${t('readLaterRestoreAndRemove')}"><i class="ri-external-link-line" aria-hidden="true"></i></span>
          <span class="read-later-group-to-nav" data-ungrouped role="button" tabindex="0" aria-label="${t('readLaterMoveToNav')}" title="${t('readLaterMoveToNav')}"><i class="ri-folder-transfer-line" aria-hidden="true"></i></span>
          <span class="read-later-group-more" data-ungrouped role="button" tabindex="0" aria-label="${t('readLaterGroupMenu')}" title="${t('readLaterGroupMenu')}" aria-haspopup="menu" aria-expanded="false"><i class="ri-more-2-line" aria-hidden="true"></i></span>
        `
      section.innerHTML = `
        <div class="read-later-section-head read-later-ungrouped-head ${isUngroupedSelectMode ? 'is-select-mode' : ''}">
          <span class="read-later-section-title"><i class="ri-inbox-line" aria-hidden="true"></i> ${t('readLaterUngrouped')}${isUngroupedSelectMode ? ` <span class="read-later-selected-count">(${this.selectedItemIds.size})</span>` : ''}</span>
          <span class="read-later-group-actions">${ungroupedHeadActions}</span>
        </div>
        <ul class="read-later-items"></ul>
      `
      const ul = section.querySelector('ul')!
      this.data.ungrouped.forEach((item) => {
        ul.appendChild(
          this.renderItem(
            item,
            isUngroupedSelectMode ? { groupId: UNGROUPED_ID, isSelected: this.selectedItemIds.has(item.id), onToggle: () => this.toggleSelectItem(item.id) } : undefined
          )
        )
      })
      if (isUngroupedSelectMode) {
        section.querySelector('.read-later-group-select-cancel[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.exitSelectMode()
        })
        section.querySelector('.read-later-group-share-selected[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.shareSelected(UNGROUPED_ID)
        })
        section.querySelector('.read-later-group-move-btn[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          if (this.selectedItemIds.size === 0) return
          this.showRegroupOverlay(UNGROUPED_ID)
        })
      } else if (canUngroupedSelect) {
        section.querySelector('.read-later-group-select-btn[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.enterSelectMode(UNGROUPED_ID)
        })
      }
      if (!isUngroupedSelectMode) {
        section.querySelector('.read-later-group-restore[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          void this.restoreUngrouped(false)
        })
        section.querySelector('.read-later-group-restore-remove[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          void this.restoreUngrouped(true)
        })
        section.querySelector('.read-later-group-to-nav[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          void this.transferBundle({
            groupId: UNGROUPED_ID,
            name: t('readLaterUngrouped'),
            items: this.data.ungrouped.map(x => ({ url: x.url, title: x.title })),
          }, 'nav')
        })
        section.querySelector('.read-later-group-more[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          const anchor = e.currentTarget as HTMLElement
          this.showGroupMenu(anchor, {
            groupId: UNGROUPED_ID,
            name: t('readLaterUngrouped'),
            items: this.data.ungrouped.map(x => ({ url: x.url, title: x.title })),
          })
        })
      }
      list.appendChild(section)
    }

    // Groups
    this.data.groups.forEach((group, gIdx) => {
      const section = document.createElement('div')
      section.className = 'read-later-section read-later-group'
      const name = group.name || this.formatAddedAt(group.addedAt) || `${t('readLaterUngrouped')} ${gIdx + 1}`
      // Unnamed groups show a scannable relative label; the exact stamp stays in title.
      const displayName = group.name || formatRelativeTime(group.addedAt, getLocale())
      const nameTitle = group.name ? '' : ` title="${escAttr(this.formatAddedAt(group.addedAt))}"`
      const collapsed = this.groupCollapsed.get(group.id) ?? false
      const isSelectMode = this.selectionModeGroupId === group.id
      const canSelectMode = group.items.length > 0
      const headActions = isSelectMode
        ? `
          <span class="read-later-group-select-cancel" data-group-id="${escAttr(group.id)}" role="button" tabindex="0">${t('readLaterSelectModeCancel')}</span>
          <span class="read-later-group-share-selected" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" title="${t('readLaterShareSelected')}">${t('readLaterShare')}</span>
          <span class="read-later-group-move-btn" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" title="${t('readLaterMoveSelected')}">${t('readLaterMoveSelected')}</span>
        `
        : (canSelectMode
          ? `<span class="read-later-group-select-btn" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" aria-label="${t('readLaterSelectMode')}" title="${t('readLaterSelectMode')}"><i class="ri-checkbox-multiple-line" aria-hidden="true"></i></span>`
          : '') + `
          <span class="read-later-group-restore" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" aria-label="${t('readLaterRestoreKeep')}" title="${t('readLaterRestoreKeep')}"><i class="ri-restart-line" aria-hidden="true"></i></span>
          <span class="read-later-group-restore-remove" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" aria-label="${t('readLaterRestoreAndRemove')}" title="${t('readLaterRestoreAndRemove')}"><i class="ri-external-link-line" aria-hidden="true"></i></span>
          <span class="read-later-group-to-nav" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" aria-label="${t('readLaterMoveToNav')}" title="${t('readLaterMoveToNav')}"><i class="ri-folder-transfer-line" aria-hidden="true"></i></span>
          <span class="read-later-group-more" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" aria-label="${t('readLaterGroupMenu')}" title="${t('readLaterGroupMenu')}" aria-haspopup="menu" aria-expanded="false"><i class="ri-more-2-line" aria-hidden="true"></i></span>
        `
      section.innerHTML = `
        <div class="read-later-section-head ${isSelectMode ? 'is-select-mode' : ''}" data-group-id="${escAttr(group.id)}">
          <button type="button" class="read-later-section-title read-later-group-toggle" aria-expanded="${String(!collapsed || isSelectMode)}" aria-controls="${escAttr(`rl-list-${group.id}`)}" aria-label="${escAttr(t(collapsed ? 'expandGroup' : 'collapseGroup', { name }))}"${nameTitle}>${collapsed && !isSelectMode ? '▶' : '▼'} ${escHtml(displayName)}${isSelectMode ? ` <span class="read-later-selected-count">(${this.selectedItemIds.size})</span>` : ''}</button>
          <span class="read-later-group-actions">${headActions}</span>
        </div>
        <ul id="${escAttr(`rl-list-${group.id}`)}" class="read-later-items ${collapsed && !isSelectMode ? 'is-collapsed' : ''}" data-group-id="${escAttr(group.id)}"></ul>
      `
      const ul = section.querySelector('ul')!
      group.items.forEach((item) => {
        ul.appendChild(
          this.renderItem(
            { id: item.id, url: item.url, title: item.title, addedAt: 0 },
            isSelectMode ? { groupId: group.id, isSelected: this.selectedItemIds.has(item.id), onToggle: () => this.toggleSelectItem(item.id) } : undefined
          )
        )
      })
      section.querySelector('.read-later-group-toggle')!.addEventListener('click', () => {
        if (!isSelectMode) this.groupCollapsed.set(group.id, !collapsed)
        this.render()
      })
      if (isSelectMode) {
        section.querySelector('.read-later-group-select-cancel')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.exitSelectMode()
        })
        section.querySelector('.read-later-group-share-selected')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.shareSelected(group.id)
        })
        section.querySelector('.read-later-group-move-btn')!.addEventListener('click', (e) => {
          e.stopPropagation()
          if (this.selectedItemIds.size === 0) return
          this.showRegroupOverlay(group.id)
        })
      } else if (canSelectMode) {
        section.querySelector('.read-later-group-select-btn')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.enterSelectMode(group.id)
        })
      }
      section.querySelector('.read-later-group-restore')?.addEventListener('click', (e) => {
        e.stopPropagation()
        void this.restoreGroup(group.id, false)
      })
      section.querySelector('.read-later-group-restore-remove')?.addEventListener('click', (e) => {
        e.stopPropagation()
        void this.restoreGroup(group.id, true)
      })
      section.querySelector('.read-later-group-to-nav')?.addEventListener('click', (e) => {
        e.stopPropagation()
        void this.transferBundle({
          groupId: group.id,
          name: group.name || this.formatAddedAt(group.addedAt),
          items: group.items.map(x => ({ url: x.url, title: x.title })),
        }, 'nav')
      })
      section.querySelector('.read-later-group-more')?.addEventListener('click', (e) => {
        e.stopPropagation()
        const anchor = e.currentTarget as HTMLElement
        this.showGroupMenu(anchor, {
          groupId: group.id,
          name: group.name || this.formatAddedAt(group.addedAt),
          // Only a real name travels with the share code; a formatted date
          // would otherwise become the imported group's name.
          shareName: group.name || undefined,
          items: group.items.map(x => ({ url: x.url, title: x.title })),
        })
      })
      list.appendChild(section)
    })
    this.enableKeyboardButtons(list)
  }

  private static readonly DOMAIN_LABELS: Record<string, string> = {
    'youtube.com': 'YouTube', 'youtu.be': 'YouTube',
    'github.com': 'GitHub',
    'google.com': 'Google',
    'twitter.com': 'Twitter', 'x.com': 'X (Twitter)',
    'reddit.com': 'Reddit',
    'stackoverflow.com': 'Stack Overflow',
    'medium.com': 'Medium',
    'notion.so': 'Notion',
    'figma.com': 'Figma',
    'wikipedia.org': 'Wikipedia',
    'bilibili.com': 'Bilibili',
    'zhihu.com': '知乎',
    'weibo.com': '微博',
    'douban.com': '豆瓣',
    'juejin.cn': '掘金',
    'v2ex.com': 'V2EX',
    'sspai.com': '少数派',
    'cnblogs.com': '博客园',
    'csdn.net': 'CSDN',
    'taobao.com': '淘宝', 'tmall.com': '天猫', 'jd.com': '京东',
    'baidu.com': '百度',
    'qq.com': 'QQ',
    'aliyun.com': '阿里云', 'huaweicloud.com': '华为云',
    'npmjs.com': 'npm', 'pypi.org': 'PyPI',
    'mozilla.org': 'MDN',
    'amazon.com': 'AWS',
    'microsoft.com': 'Azure',
    'vercel.com': 'Vercel', 'netlify.com': 'Netlify',
    'linear.app': 'Linear',
    'atlassian.com': 'Atlassian',
    'gitlab.com': 'GitLab', 'bitbucket.org': 'Bitbucket',
  }

  /** Hosting platforms where subdomains are distinct sites — keep full hostname */
  private static readonly KEEP_FULL_HOST = new Set([
    'github.io', 'gitlab.io', 'vercel.app', 'netlify.app', 'pages.dev', 'web.app', 'firebaseapp.com',
  ])

  private static extractDomainKey(hostname: string): string {
    // Keep IPs as-is
    if (/^[\d.]+$/.test(hostname)) return hostname
    const parts = hostname.split('.')
    if (parts.length < 2) return hostname
    const sld = parts.slice(-2).join('.')
    // If it's a hosting platform, keep full hostname
    if (ReadLaterWidget.KEEP_FULL_HOST.has(sld)) return hostname
    return sld
  }

  /** Keep the port for local/dev servers so different projects stay distinct. */
  private static domainKeyFromUrl(url: URL): string {
    const hostname = url.hostname
    if (hostname === 'localhost' || hostname === '[::1]' || /^[\d.]+$/.test(hostname)) {
      return url.port ? `${hostname}:${url.port}` : hostname
    }
    return ReadLaterWidget.extractDomainKey(hostname)
  }

  /** Port prefix for a saved link, e.g. "5173 Vite app". */
  private static displayTitle(url: string, title: string): string {
    const label = title || url || '—'
    try {
      const parsed = new URL(url)
      if ((parsed.hostname === 'localhost' || parsed.hostname === '[::1]' || /^[\d.]+$/.test(parsed.hostname))
        && parsed.port) return `${parsed.port} ${label}`
    } catch { /* keep the raw title */ }
    return label
  }

  private static formatDomainLabel(domainKey: string): string {
    if (ReadLaterWidget.DOMAIN_LABELS[domainKey]) return ReadLaterWidget.DOMAIN_LABELS[domainKey]
    if (domainKey === 'localhost' || domainKey.startsWith('localhost:') || /^[\d.:]+$/.test(domainKey)) return domainKey
    return domainKey.charAt(0).toUpperCase() + domainKey.slice(1)
  }

  private renderByDomain(list: Element): void {
    // Collect all items with their delete callbacks
    const allItems: { item: { id: string; url: string; title: string; addedAt: number }; onDelete: (id: string) => void }[] = []
    this.data.ungrouped.forEach((item) => {
      allItems.push({
        item,
        onDelete: (id) => {
          this.data.ungrouped = this.data.ungrouped.filter((x) => x.id !== id)
          this.persist()
        },
      })
    })
    this.data.groups.forEach((group) => {
      group.items.forEach((item) => {
        allItems.push({
          item: { ...item, addedAt: 0 },
          onDelete: (id) => {
            const g = this.data.groups.find((x) => x.id === group.id)
            if (g) {
              g.items = g.items.filter((x) => x.id !== id)
              if (g.items.length === 0) this.data.groups = this.data.groups.filter((x) => x.id !== group.id)
            }
            this.persist()
          },
        })
      })
    })

    // Group by domain key (second-level domain)
    const domainMap = new Map<string, typeof allItems>()
    for (const entry of allItems) {
      let host = entry.item.url
      try { host = ReadLaterWidget.domainKeyFromUrl(new URL(entry.item.url)) } catch { /* keep raw url */ }
      if (!domainMap.has(host)) domainMap.set(host, [])
      domainMap.get(host)!.push(entry)
    }

    // Sort domains alphabetically
    const sorted = [...domainMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))

    for (const [domain, entries] of sorted) {
      const label = ReadLaterWidget.formatDomainLabel(domain) || t('readLaterLocalFile')
      const collapsed = this.groupCollapsed.get(`domain:${domain}`) ?? false
      const section = document.createElement('div')
      section.className = 'read-later-section read-later-group'
      section.innerHTML = `
        <div class="read-later-section-head" data-domain="${escAttr(domain)}">
          <button type="button" class="read-later-section-title read-later-group-toggle" aria-expanded="${String(!collapsed)}" aria-controls="${escAttr(`rl-list-domain-${domain}`)}" aria-label="${escAttr(t(collapsed ? 'expandGroup' : 'collapseGroup', { name: label }))}">${collapsed ? '▶' : '▼'} ${escHtml(label)} <span class="read-later-domain-count">(${entries.length})</span></button>
          <span class="read-later-group-actions">
            <span class="read-later-group-restore-remove" role="button" tabindex="0" aria-label="${t('readLaterRestoreAndRemove')}" title="${t('readLaterRestoreAndRemove')}"><i class="ri-external-link-line" aria-hidden="true"></i></span>
          </span>
        </div>
        <ul id="${escAttr(`rl-list-domain-${domain}`)}" class="read-later-items ${collapsed ? 'is-collapsed' : ''}"></ul>
      `
      const ul = section.querySelector('ul')!
      for (const { item } of entries) {
        ul.appendChild(this.renderItem(item))
      }
      section.querySelector('.read-later-group-toggle')!.addEventListener('click', () => {
        this.groupCollapsed.set(`domain:${domain}`, !collapsed)
        this.render()
      })
      const urls = entries.map(e => e.item.url)
      section.querySelector('.read-later-group-restore-remove')!.addEventListener('click', async (e) => {
        e.stopPropagation()
        entries.forEach(({ onDelete, item }) => onDelete(item.id))
        await this.openUrls(urls)
        this.options.onToast?.(`${t('readLaterRestoreAndRemove')}: ${label} ✓`)
      })
      list.appendChild(section)
    }
    this.enableKeyboardButtons(list)
  }

  private groupScopeSelector(groupId: string): string {
    return groupId === UNGROUPED_ID ? '[data-ungrouped]' : `[data-group-id="${CSS.escape(groupId)}"]`
  }

  private enterSelectMode(groupId: string): void {
    this.selectionModeGroupId = groupId
    this.selectedItemIds.clear()
    this.groupCollapsed.set(groupId, false)
    this.render()
    // render() replaces the Select trigger with Cancel; move focus to the
    // direct replacement so keyboard users are not dropped back on <body>.
    this.activeRoot()
      .querySelector<HTMLElement>(`.read-later-group-select-cancel${this.groupScopeSelector(groupId)}`)
      ?.focus()
  }

  private exitSelectMode(): void {
    const groupId = this.selectionModeGroupId
    this.selectionModeGroupId = null
    this.selectedItemIds.clear()
    this.closeRegroupOverlay()
    this.render()
    if (groupId) {
      this.activeRoot()
        .querySelector<HTMLElement>(`.read-later-group-select-btn${this.groupScopeSelector(groupId)}`)
        ?.focus()
    }
  }

  private toggleSelectItem(itemId: string): void {
    if (this.selectedItemIds.has(itemId)) this.selectedItemIds.delete(itemId)
    else this.selectedItemIds.add(itemId)
    const active = document.activeElement as HTMLElement | null
    const focusedId = active?.closest<HTMLElement>('.read-later-item, .rl-wb-item')?.dataset.id
    this.render()
    if (focusedId) {
      this.activeRoot().querySelector<HTMLElement>(
        `[data-id="${CSS.escape(focusedId)}"] .read-later-item-cb`
      )?.focus()
    }
  }

  private showRegroupOverlay(fromGroupId: string): void {
    const fromUngrouped = fromGroupId === UNGROUPED_ID
    if (!fromUngrouped) {
      const group = this.data.groups.find((g) => g.id === fromGroupId)
      if (!group || this.selectedItemIds.size === 0) return
    } else if (this.selectedItemIds.size === 0) return
    this.closeRegroupOverlay()
    const overlay = document.createElement('div')
    overlay.className = 'read-later-select-overlay read-later-regroup-overlay'
    const otherGroups = fromUngrouped ? this.data.groups : this.data.groups.filter((g) => g.id !== fromGroupId)
    const otherGroupsOptions = otherGroups
      .map((g, i) => {
        const label = g.name || this.formatAddedAt(g.addedAt) || `${t('readLaterUngrouped')} ${i + 1}`
        return `<button type="button" class="read-later-regroup-opt" data-target-group-id="${escAttr(g.id)}">${escHtml(label)}</button>`
      })
      .join('')
    overlay.innerHTML = `
      <div class="read-later-select-modal read-later-regroup-modal" role="dialog" aria-modal="true" aria-labelledby="rlRegroupTitle">
        <div class="read-later-select-head">
          <span id="rlRegroupTitle">${t('readLaterRegroupTitle')}</span>
          <button type="button" class="read-later-select-close" id="rlRegroupClose" aria-label="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </div>
        <div class="read-later-regroup-new">
          <label class="read-later-select-label" for="rlRegroupNewName">${t('readLaterNewGroupName')}</label>
          <div class="read-later-regroup-new-row">
            <input type="text" class="form-input read-later-select-input" id="rlRegroupNewName" placeholder="${t('readLaterGroupNamePlaceholder')}" autocomplete="off">
            <button type="button" class="widget-action read-later-regroup-new-btn" id="rlRegroupToNew">${t('readLaterMoveToNewGroup')}</button>
          </div>
        </div>
        ${otherGroups.length > 0 ? `
        <div class="read-later-regroup-existing">
          <label class="read-later-select-label">${t('readLaterMoveToGroup')}</label>
          <div class="read-later-regroup-list">${otherGroupsOptions}</div>
        </div>
        ` : ''}
      </div>
    `
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closeRegroupOverlay() })
    overlay.querySelector('#rlRegroupClose')!.addEventListener('click', () => this.closeRegroupOverlay())
    overlay.querySelector('#rlRegroupToNew')!.addEventListener('click', () => {
      const input = overlay.querySelector<HTMLInputElement>('#rlRegroupNewName')
      const name = (input?.value ?? '').trim() || undefined
      this.moveSelectedToNewGroup(fromGroupId, name)
      this.closeRegroupOverlay()
      this.exitSelectMode()
    })
    overlay.querySelectorAll('.read-later-regroup-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = (btn as HTMLElement).dataset.targetGroupId
        if (targetId) {
          this.moveSelectedToGroup(fromGroupId, targetId)
          this.closeRegroupOverlay()
          this.exitSelectMode()
        }
      })
    })
    document.body.appendChild(overlay)
    this.regroupOverlay = overlay
    this.regroupScope = new DialogFocusScope(
      this.regroupOverlay.querySelector<HTMLElement>('[role="dialog"]')!,
      () => this.closeRegroupOverlay(),
      () => this.regroupOverlay?.querySelector<HTMLElement>('#rlRegroupNewName') ?? null,
    )
    this.regroupScope.activate()
  }

  private closeRegroupOverlay(): void {
    this.regroupScope?.deactivate()
    this.regroupScope = null
    this.regroupOverlay?.remove()
    this.regroupOverlay = null
  }

  private moveSelectedToNewGroup(fromGroupId: string, newGroupName?: string): void {
    const fromUngrouped = fromGroupId === UNGROUPED_ID
    const toMove = fromUngrouped
      ? this.data.ungrouped.filter((x) => this.selectedItemIds.has(x.id))
      : (() => {
          const group = this.data.groups.find((g) => g.id === fromGroupId)
          return group ? group.items.filter((x) => this.selectedItemIds.has(x.id)) : []
        })()
    if (toMove.length === 0) return
    const newGroup: ReadLaterGroup = {
      id: genId(),
      addedAt: Date.now(),
      name: newGroupName,
      items: toMove,
    }
    this.data.groups.push(newGroup)
    if (fromUngrouped) {
      this.data.ungrouped = this.data.ungrouped.filter((x) => !this.selectedItemIds.has(x.id))
    } else {
      const group = this.data.groups.find((g) => g.id === fromGroupId)!
      group.items = group.items.filter((x) => !this.selectedItemIds.has(x.id))
      if (group.items.length === 0) this.data.groups = this.data.groups.filter((g) => g.id !== fromGroupId)
    }
    this.persist()
    this.options.onToast?.(`${t('readLaterMoveToNewGroup')} ✓`)
  }

  private moveSelectedToGroup(fromGroupId: string, toGroupId: string): void {
    const toGroup = this.data.groups.find((g) => g.id === toGroupId)
    if (!toGroup) return
    const fromUngrouped = fromGroupId === UNGROUPED_ID
    const toMove = fromUngrouped
      ? this.data.ungrouped.filter((x) => this.selectedItemIds.has(x.id))
      : (() => {
          const fromGroup = this.data.groups.find((g) => g.id === fromGroupId)
          return fromGroup ? fromGroup.items.filter((x) => this.selectedItemIds.has(x.id)) : []
        })()
    if (toMove.length === 0) return
    toGroup.items.push(...toMove)
    if (fromUngrouped) {
      this.data.ungrouped = this.data.ungrouped.filter((x) => !this.selectedItemIds.has(x.id))
    } else {
      const fromGroup = this.data.groups.find((g) => g.id === fromGroupId)!
      fromGroup.items = fromGroup.items.filter((x) => !this.selectedItemIds.has(x.id))
      if (fromGroup.items.length === 0) this.data.groups = this.data.groups.filter((g) => g.id !== fromGroupId)
    }
    this.persist()
    const label = toGroup.name || this.formatAddedAt(toGroup.addedAt)
    this.options.onToast?.(`${t('readLaterMoveToGroup')}: ${label} ✓`)
  }

  private renderItem(
    item: ReadLaterItem | { id: string; url: string; title: string; addedAt: number },
    selectMode?: { groupId: string; isSelected: boolean; onToggle: () => void }
  ): HTMLLIElement {
    const li = document.createElement('li')
    li.className = 'read-later-item' + (selectMode?.isSelected ? ' is-selected' : '')
    li.dataset.id = item.id
    const title = ReadLaterWidget.displayTitle(item.url, item.title)
    if (selectMode) {
      li.innerHTML = `
        <span class="read-later-item-cb" role="button" tabindex="0" aria-pressed="${selectMode.isSelected}"
          aria-label="${escAttr(`${t('readLaterSelectMode')}: ${title}`)}"><i class="ri-${selectMode.isSelected ? 'checkbox' : 'checkbox-blank'}-line" aria-hidden="true"></i></span>
        <span class="read-later-link read-later-link-static">${escHtml(title)}</span>
      `
      li.addEventListener('click', (e) => {
        e.preventDefault()
        selectMode.onToggle()
      })
      li.querySelector<HTMLElement>('.read-later-item-cb')?.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return
        e.preventDefault()
        e.stopPropagation()
        selectMode.onToggle()
      })
    } else {
      li.innerHTML = `
        <a href="${sanitizeHref(item.url)}" class="read-later-link" data-url="${escAttr(item.url)}" target="_blank" rel="noopener noreferrer">${escHtml(title)}</a>
        <button type="button" class="read-later-item-del" data-id="${escAttr(item.id)}" aria-label="${escAttr(`${t('delete')}: ${title}`)}"><i class="ri-close-line" aria-hidden="true"></i></button>
      `
      li.querySelector('.read-later-link')!.addEventListener('click', (e) => {
        e.preventDefault()
        // Opening a read-later link consumes it, so that path needs the same
        // recovery as the delete button.
        void this.openUrl(item.url).then(ok => { if (ok) this.deleteItemWithUndo(item.id) })
      })
      li.querySelector('.read-later-item-del')!.addEventListener('click', (e) => {
        e.stopPropagation()
        this.deleteItemWithUndo(item.id)
      })
    }
    return li
  }

  private async openUrls(urls: string[]): Promise<number[]> {
    const safe = await filterOpenableUrls(urls)
    const filteredFileUrl = urls.some(u => /^file:\/\//i.test(u) && !safe.includes(u))
    if (filteredFileUrl) {
      this.options.onToast?.(t('readLaterFileAccessRequired'))
      this.showFileAccessHelp()
    }
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      const tabs = await retryTabOperation(() => Promise.all(safe.map(url => chrome.tabs.create({ url, active: false }))))
      return tabs.map(tab => tab.id).filter((id): id is number => id != null)
    }
    for (const url of safe) window.open(url, '_blank', 'noopener,noreferrer')
    return []
  }

  private closeOpenedTabs(ids: number[]): void {
    if (ids.length === 0 || typeof chrome === 'undefined' || !chrome.tabs) return
    void retryTabOperation(() => chrome.tabs.remove(ids)).catch(() => {})
  }

  private async restoreAll(): Promise<void> {
    const urls: string[] = [
      ...this.data.ungrouped.map((x) => x.url),
      ...this.data.groups.flatMap((g) => g.items.map((x) => x.url)),
    ]
    if (urls.length === 0) return
    const snapshot = this.data
    this.data = { ungrouped: [], groups: [] }
    await this.persist()
    const opened = await this.openUrls(urls)
    const message = `${t('readLaterRestoreAll')} ✓`
    this.options.onToast?.(message)
    showUndoToast(message, () => {
      this.data = snapshot
      void this.persist()
      this.closeOpenedTabs(opened)
    })
  }

  private async restoreGroup(groupId: string, removeAfter: boolean): Promise<void> {
    const group = this.data.groups.find((g) => g.id === groupId)
    if (!group || group.items.length === 0) return
    const urls = group.items.map((x) => x.url)
    const label = group.name || this.formatAddedAt(group.addedAt)
    const snapshot = this.data
    if (removeAfter) {
      this.data.groups = this.data.groups.filter((g) => g.id !== groupId)
      await this.persist()
    }
    const opened = await this.openUrls(urls)
    const message = removeAfter
      ? `${t('readLaterRestoreAndRemove')}: ${label} ✓`
      : `${t('readLaterRestoreKeep')}: ${label} ✓`
    this.options.onToast?.(message)
    showUndoToast(message, () => {
      if (removeAfter) { this.data = snapshot; void this.persist() }
      this.closeOpenedTabs(opened)
    })
  }

  private async restoreUngrouped(removeAfter: boolean): Promise<void> {
    if (this.data.ungrouped.length === 0) return
    const urls = this.data.ungrouped.map((x) => x.url)
    const label = t('readLaterUngrouped')
    const snapshot = this.data
    if (removeAfter) {
      this.data.ungrouped = []
      await this.persist()
    }
    const opened = await this.openUrls(urls)
    const message = removeAfter
      ? `${t('readLaterRestoreAndRemove')}: ${label} ✓`
      : `${t('readLaterRestoreKeep')}: ${label} ✓`
    this.options.onToast?.(message)
    showUndoToast(message, () => {
      if (removeAfter) { this.data = snapshot; void this.persist() }
      this.closeOpenedTabs(opened)
    })
  }

  private async clearUngrouped(): Promise<void> {
    const ok = await this.options.confirm({
      title: t('readLaterClearAll'),
      message: t('readLaterConfirmClearUngrouped'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      danger: true,
      essential: true,
    })
    if (!ok) return
    this.data.ungrouped = []
    await this.persist()
    this.options.onToast?.(t('readLaterClearedUngrouped'))
  }

  private static readonly BLOCKED_SCHEMES = ['chrome://', 'chrome-extension://', 'edge://', 'edge-extension://', 'about:', 'brave://']

  private openAddAllOverlay(): void {
    if (typeof chrome === 'undefined' || !chrome.tabs) return
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      const valid = tabs.filter((t) => t.url && !ReadLaterWidget.BLOCKED_SCHEMES.some(s => t.url!.startsWith(s)))
      if (valid.length === 0) return
      this.showAddAllOverlay(valid as { id?: number; url: string; title?: string }[])
    })
  }

  private showAddAllOverlay(tabs: { id?: number; url: string; title?: string }[]): void {
    if (this.addAllOverlay?.parentNode) this.addAllOverlay.remove()
    const overlay = document.createElement('div')
    overlay.className = 'read-later-select-overlay read-later-addall-overlay'
    overlay.innerHTML = `
      <div class="read-later-select-modal read-later-addall-modal" role="dialog" aria-modal="true" aria-labelledby="rlAddAllTitle">
        <div class="read-later-select-head">
          <span id="rlAddAllTitle">${t('readLaterAddAll')}</span>
          <button type="button" class="read-later-select-close" id="rlAddAllClose" aria-label="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </div>
        <p class="read-later-addall-msg">${t('readLaterAddAllConfirmMessage', { count: String(tabs.length) })}</p>
        <div class="read-later-select-group-name">
          <label class="read-later-select-label" for="rlAddAllGroupName">${t('readLaterGroupName')}</label>
          <input type="text" class="form-input read-later-select-input" id="rlAddAllGroupName" placeholder="${t('readLaterGroupNamePlaceholder')}" autocomplete="off">
        </div>
        <label class="read-later-addall-dedupe">
          <input type="checkbox" class="read-later-addall-dedupe-cb" id="rlAddAllDedupe" checked>
          <span>${t('readLaterAddAllDedupe')}</span>
        </label>
        <div class="read-later-select-footer">
          <button type="button" class="btn-cancel" id="rlAddAllCancel">${t('cancel')}</button>
          <button type="button" class="btn-primary btn-danger" id="rlAddAllConfirm">${t('readLaterAddAllConfirmBtn')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeAddAllOverlay()
    })
    overlay.querySelector('#rlAddAllClose')!.addEventListener('click', () => this.closeAddAllOverlay())
    overlay.querySelector('#rlAddAllCancel')!.addEventListener('click', () => this.closeAddAllOverlay())
    overlay.querySelector('#rlAddAllConfirm')!.addEventListener('click', async () => {
      const nameInput = overlay.querySelector<HTMLInputElement>('#rlAddAllGroupName')
      const groupName = (nameInput?.value ?? '').trim() || undefined
      const dedupe = (overlay.querySelector<HTMLInputElement>('#rlAddAllDedupe')?.checked ?? true)
      let toAdd = tabs
      if (dedupe) {
        const existingUrls = new Set([
          ...this.data.ungrouped.map((x) => x.url),
          ...this.data.groups.flatMap((g) => g.items.map((x) => x.url)),
        ])
        toAdd = tabs.filter((t) => !existingUrls.has(t.url))
      }
      const seenUrl = new Set<string>()
      const groupItems = toAdd
        .filter((t) => {
          if (seenUrl.has(t.url)) return false
          seenUrl.add(t.url)
          return true
        })
        .map((t) => ({ id: genId(), url: t.url, title: t.title || t.url }))
      if (groupItems.length === 0) {
        if (typeof chrome !== 'undefined' && chrome.tabs) {
          const newtabUrl = chrome.runtime.getURL('src/pages/newtab/index.html')
          const allWindowTabs = await chrome.tabs.query({ currentWindow: true })
          const newtabTabs = allWindowTabs.filter(wt => wt.url?.startsWith(newtabUrl))
          if (newtabTabs.length === 0) {
            await retryTabOperation(() => chrome.tabs.create({ url: newtabUrl }))
          }
          const keepId = await resolveNewTabKeepId(allWindowTabs)
          const idsToClose = allWindowTabs
            .filter(wt => wt.id !== keepId && wt.url && !ReadLaterWidget.BLOCKED_SCHEMES.some(s => wt.url!.startsWith(s)))
            .map(wt => wt.id)
            .filter((id): id is number => id != null)
          if (idsToClose.length > 0) {
            try { await retryTabOperation(() => chrome.tabs.remove(idsToClose)) } catch { /* ignore protected tabs */ }
          }
          const extraClosed = await closeExtraNewTabs()
          const reopenUrls = allWindowTabs
            .filter(tab => tab.id != null && [...idsToClose, ...extraClosed].includes(tab.id))
            .map(tab => tab.url!)
            .filter(Boolean)
          const message = t('readLaterNoNewTabsClosed')
          this.options.onToast?.(message)
          showUndoToast(message, () => {
            void retryTabOperation(() => Promise.all(reopenUrls.map(url => chrome.tabs.create({ url })))).catch(() => {})
          })
        }
        this.closeAddAllOverlay()
        return
      }
      const group: ReadLaterGroup = {
        id: genId(),
        addedAt: Date.now(),
        name: groupName,
        items: groupItems,
      }
      this.data.groups.push(group)
      await this.persist()
      if (typeof chrome !== 'undefined' && chrome.tabs) {
        const newtabUrl = chrome.runtime.getURL('src/pages/newtab/index.html')
        const allWindowTabs = await chrome.tabs.query({ currentWindow: true })
        const newtabTabs = allWindowTabs.filter(wt => wt.url?.startsWith(newtabUrl))
        if (newtabTabs.length === 0) {
          await retryTabOperation(() => chrome.tabs.create({ url: newtabUrl }))
        }
        const keepId = await resolveNewTabKeepId(allWindowTabs)
        const idsToClose = allWindowTabs
          .filter(wt => wt.id !== keepId && wt.url && !ReadLaterWidget.BLOCKED_SCHEMES.some(s => wt.url!.startsWith(s)))
          .map(wt => wt.id)
          .filter((id): id is number => id != null)
        if (idsToClose.length > 0) {
          try { await retryTabOperation(() => chrome.tabs.remove(idsToClose)) } catch { /* ignore protected tabs */ }
        }
        await closeExtraNewTabs()
      }
      this.closeAddAllOverlay()
      this.options.onToast?.(`${t('readLaterAddAll')} ✓`)
    })
    document.body.appendChild(overlay)
    this.addAllOverlay = overlay
    this.addAllScope = new DialogFocusScope(
      this.addAllOverlay.querySelector<HTMLElement>('[role="dialog"]')!,
      () => this.closeAddAllOverlay(),
      () => this.addAllOverlay?.querySelector<HTMLElement>('#rlAddAllGroupName') ?? null,
    )
    this.addAllScope.activate()
  }

  private closeAddAllOverlay(): void {
    this.addAllScope?.deactivate()
    this.addAllScope = null
    this.addAllOverlay?.remove()
    this.addAllOverlay = null
  }

  private openSelectTabs(): void {
    if (typeof chrome === 'undefined' || !chrome.tabs) return
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      const valid = tabs.filter((t) => t.url && !ReadLaterWidget.BLOCKED_SCHEMES.some(s => t.url!.startsWith(s)))
      if (valid.length === 0) return
      this.showSelectTabsOverlay(valid as { id?: number; url: string; title?: string }[])
    })
  }

  private showSelectTabsOverlay(tabs: { id?: number; url: string; title?: string }[]): void {
    if (this.selectOverlay?.parentNode) this.selectOverlay.remove()
    const overlay = document.createElement('div')
    overlay.className = 'read-later-select-overlay'
    const list = tabs
      .map(
        (tab, i) =>
          `<label class="read-later-select-row">
            <input type="checkbox" class="read-later-select-cb" data-i="${i}" checked
              aria-label="${escAttr(tab.title || tab.url || '—')}">
            <span class="read-later-select-title">${escHtml(tab.title || tab.url || '—')}</span>
          </label>`
      )
      .join('')
    overlay.innerHTML = `
      <div class="read-later-select-modal" role="dialog" aria-modal="true" aria-labelledby="rlSelectTitle">
        <div class="read-later-select-head">
          <span id="rlSelectTitle">${t('readLaterSelectTabsTitle')}</span>
          <button type="button" class="read-later-select-close" id="rlSelectClose" aria-label="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </div>
        <div class="read-later-select-group-name">
          <label class="read-later-select-label" for="rlSelectGroupName">${t('readLaterGroupName')}</label>
          <input type="text" class="form-input read-later-select-input" id="rlSelectGroupName" placeholder="${t('readLaterGroupNamePlaceholder')}" autocomplete="off">
        </div>
        <label class="read-later-addall-dedupe">
          <input type="checkbox" class="read-later-addall-dedupe-cb" id="rlSelectDedupe" checked>
          <span>${t('readLaterAddAllDedupe')}</span>
        </label>
        <div class="read-later-select-toolbar">
          <button type="button" class="read-later-select-toolbtn" id="rlSelectAllBtn" title="${t('readLaterSelectAll')} (⌘A)">${t('readLaterSelectAll')}</button>
          <button type="button" class="read-later-select-toolbtn" id="rlSelectNoneBtn" title="${t('readLaterSelectNone')} (⌘⇧A)">${t('readLaterSelectNone')}</button>
          <button type="button" class="read-later-select-toolbtn" id="rlSelectInvertBtn" title="${t('readLaterSelectInvert')} (⌘⇧I)">${t('readLaterSelectInvert')}</button>
        </div>
        <div class="read-later-select-list">${list}</div>
        <div class="read-later-select-footer">
          <button type="button" class="widget-action" id="rlSelectAdd">${t('readLaterSelectTabsAdd')}</button>
        </div>
      </div>
    `
    const getCheckboxes = () => overlay.querySelectorAll<HTMLInputElement>('.read-later-select-cb')
    let lastClickedIndex = -1

    const selectAll = () => getCheckboxes().forEach((cb) => { cb.checked = true })
    const selectNone = () => getCheckboxes().forEach((cb) => { cb.checked = false })
    const selectInvert = () => getCheckboxes().forEach((cb) => { cb.checked = !cb.checked })

    overlay.querySelector('#rlSelectAllBtn')!.addEventListener('click', selectAll)
    overlay.querySelector('#rlSelectNoneBtn')!.addEventListener('click', selectNone)
    overlay.querySelector('#rlSelectInvertBtn')!.addEventListener('click', selectInvert)

    const handleKeydown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const inInput = document.activeElement && ['INPUT', 'TEXTAREA'].includes((document.activeElement as HTMLElement).tagName)
      if (e.key === 'a' && !e.shiftKey) {
        if (!inInput) { selectAll(); e.preventDefault() }
      } else if (e.key === 'A' && e.shiftKey) {
        selectNone()
        e.preventDefault()
      } else if (e.key === 'I' && e.shiftKey) {
        selectInvert()
        e.preventDefault()
      }
    }
    document.addEventListener('keydown', handleKeydown)
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeSelectOverlay()
    })
    this.selectOverlayCleanup = () => document.removeEventListener('keydown', handleKeydown)
    overlay.querySelector('#rlSelectClose')!.addEventListener('click', () => this.closeSelectOverlay())

    getCheckboxes().forEach((cb) => {
      const row = cb.closest('.read-later-select-row')
      if (!row) return
      row.addEventListener('click', (e) => {
        const idx = Number((cb as HTMLInputElement).dataset.i)
        if ((e as MouseEvent).shiftKey) {
          e.preventDefault()
          const targetState = !cb.checked
          const lo = Math.min(lastClickedIndex >= 0 ? lastClickedIndex : idx, idx)
          const hi = Math.max(lastClickedIndex >= 0 ? lastClickedIndex : idx, idx)
          getCheckboxes().forEach((c, i) => {
            if (i >= lo && i <= hi) (c as HTMLInputElement).checked = targetState
          })
        }
        lastClickedIndex = idx
      })
    })

    overlay.querySelector('#rlSelectAdd')!.addEventListener('click', async () => {
      const checked = overlay.querySelectorAll<HTMLInputElement>('.read-later-select-cb:checked')
      const selected = Array.from(checked)
        .map((cb) => tabs[Number((cb as HTMLInputElement).dataset.i)])
        .filter(Boolean)
      if (selected.length === 0) return
      const nameInput = overlay.querySelector<HTMLInputElement>('#rlSelectGroupName')
      const groupName = (nameInput?.value ?? '').trim() || undefined
      const dedupeInput = overlay.querySelector<HTMLInputElement>('#rlSelectDedupe')
      const dedupe = dedupeInput?.checked ?? true

      let toSave = selected
      if (dedupe) {
        const existingUrls = new Set([
          ...this.data.ungrouped.map((x) => x.url),
          ...this.data.groups.flatMap((g) => g.items.map((x) => x.url)),
        ])
        toSave = selected.filter((t) => !existingUrls.has(t.url))
      }
      // 当前 tabs 去重（总是执行）
      const seenUrls = new Set<string>()
      const dedupedToSave = toSave.filter((t) => {
        if (seenUrls.has(t.url)) return false
        seenUrls.add(t.url)
        return true
      })

      if (dedupedToSave.length === 0) {
        const ids = selected.map((t) => t.id).filter((id): id is number => id != null)
        if (typeof chrome !== 'undefined' && chrome.tabs) {
          if (ids.length > 0) await retryTabOperation(() => chrome.tabs.remove(ids))
          await closeExtraNewTabs()
          const message = t('readLaterNoNewTabsClosed')
          this.options.onToast?.(message)
          const reopenUrls = selected.map(t => t.url).filter(Boolean)
          showUndoToast(message, () => {
            void retryTabOperation(() => Promise.all(reopenUrls.map(url => chrome.tabs.create({ url })))).catch(() => {})
          })
        }
        this.closeSelectOverlay()
        return
      }

      const group: ReadLaterGroup = {
        id: genId(),
        addedAt: Date.now(),
        name: groupName,
        items: dedupedToSave.map((t) => ({ id: genId(), url: t.url, title: t.title || t.url })),
      }
      this.data.groups.push(group)
      await this.persist()
      const ids = selected.map((t) => t.id).filter((id): id is number => id != null)
      if (typeof chrome !== 'undefined' && chrome.tabs) {
        if (ids.length > 0) await retryTabOperation(() => chrome.tabs.remove(ids))
        await closeExtraNewTabs()
      }
      this.closeSelectOverlay()
      this.options.onToast?.(`${t('readLaterSelectSome')} ✓`)
    })
    document.body.appendChild(overlay)
    this.selectOverlay = overlay
    this.selectScope = new DialogFocusScope(
      this.selectOverlay.querySelector<HTMLElement>('[role="dialog"]')!,
      () => this.closeSelectOverlay(),
      () => this.selectOverlay?.querySelector<HTMLElement>('#rlSelectGroupName') ?? null,
    )
    this.selectScope.activate()
  }

  private closeSelectOverlay(): void {
    this.selectScope?.deactivate()
    this.selectScope = null
    this.selectOverlayCleanup?.()
    this.selectOverlayCleanup = null
    this.selectOverlay?.remove()
    this.selectOverlay = null
  }

  private async copyToClipboard(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        return true
      }
    } catch { /* fall back to execCommand */ }
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '-1000px'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { /* ignore */ }
    ta.remove()
    return ok
  }

  private share(items: { url: string; title: string }[], name?: string): void {
    if (items.length === 0) return
    this.showShareOverlay(items, name)
  }

  private shareSelected(groupId: string): void {
    const items = groupId === UNGROUPED_ID
      ? this.data.ungrouped
      : (this.data.groups.find(g => g.id === groupId)?.items ?? [])
    const selected = items
      .filter(x => this.selectedItemIds.has(x.id))
      .map(x => ({ url: x.url, title: x.title }))
    if (selected.length === 0) return
    this.exitSelectMode()
    this.share(selected)
  }

  private showShareOverlay(items: { url: string; title: string }[], name?: string): void {
    this.closeShareOverlay()
    const localIndexes = items
      .map((item, i) => (isLocalOrPrivateUrl(item.url) ? i : -1))
      .filter(i => i >= 0)
    const overlay = document.createElement('div')
    overlay.className = 'read-later-select-overlay'
    overlay.innerHTML = `
      <div class="read-later-select-modal read-later-share-modal" role="dialog" aria-modal="true" aria-labelledby="rlShareTitle">
        <div class="read-later-select-head">
          <span id="rlShareTitle">${t('readLaterShare')}</span>
          <button type="button" class="read-later-select-close" id="rlShareClose" aria-label="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </div>
        <p class="read-later-addall-msg">${t('readLaterShareHint')}</p>
        <div class="read-later-share-bar">
          <div class="read-later-share-format" role="group" aria-label="${escAttr(t('readLaterShareFormatLabel'))}">
            <button type="button" data-format="list" aria-pressed="true">${t('readLaterShareFormatList')}</button>
            <button type="button" data-format="code" aria-pressed="false">${t('readLaterShareFormatCode')}</button>
          </div>
          <span class="read-later-share-count" id="rlShareCount" role="status" aria-live="polite"></span>
          <button type="button" class="read-later-share-all" id="rlShareToggleAll">${t('readLaterSelectNone')}</button>
        </div>
        <div class="read-later-share-list" id="rlShareList"></div>
        <p class="read-later-share-capacity" id="rlShareCapacity" role="status" aria-live="polite" hidden></p>
        <div class="read-later-select-footer">
          <button type="button" class="read-later-share-chip" id="rlShareFilter" aria-pressed="false"
            aria-label="${escAttr(t('readLaterShareExcludeLocal', { count: String(localIndexes.length) }))}"
            title="${escAttr(t('readLaterShareExcludeLocal', { count: String(localIndexes.length) }))}"${localIndexes.length === 0 ? ' hidden' : ''}>
            <i class="ri-filter-off-line" aria-hidden="true"></i>
            <span>${escHtml(t('readLaterShareExcludeLocalShort'))}</span>
            <span class="read-later-share-chip-count">${localIndexes.length}</span>
          </button>
          <button type="button" class="btn-primary" id="rlShareCopy">${t('readLaterShareCopyList')}</button>
        </div>
      </div>
    `
    const listEl = overlay.querySelector<HTMLElement>('#rlShareList')!
    const countEl = overlay.querySelector<HTMLElement>('#rlShareCount')!
    const capacityEl = overlay.querySelector<HTMLElement>('#rlShareCapacity')!
    const allBtn = overlay.querySelector<HTMLButtonElement>('#rlShareToggleAll')!
    const copyBtn = overlay.querySelector<HTMLButtonElement>('#rlShareCopy')!
    const chips = [...overlay.querySelectorAll<HTMLButtonElement>('.read-later-share-format button')]
    const excludeBtn = overlay.querySelector<HTMLButtonElement>('#rlShareFilter')!
    const chosen = new Set(items.map((_, i) => i))
    const rowEls: HTMLElement[] = []
    const isLocalIndex = (index: number): boolean => localIndexes.includes(index)
    let excludeLocal = false
    let format: 'list' | 'code' = 'list'
    let resetTimer = 0

    // Build with DOM APIs: titles/URLs can come from an imported share code.
    items.forEach((item, i) => {
      const row = document.createElement('label')
      row.className = 'read-later-share-item'
      const cb = document.createElement('input')
      cb.type = 'checkbox'
      cb.className = 'read-later-share-cb'
      cb.dataset.index = String(i)
      cb.checked = true
      cb.setAttribute('aria-label', `${item.title || item.url} — ${item.url}`)
      const text = document.createElement('span')
      text.className = 'read-later-share-item-text'
      const title = document.createElement('span')
      title.className = 'read-later-share-item-title'
      title.textContent = item.title || item.url
      const url = document.createElement('span')
      url.className = 'read-later-share-item-url'
      url.textContent = item.url
      text.append(title)
      // A bare-URL entry would otherwise print the same string twice.
      if (item.url !== item.title) text.append(url)
      row.append(cb, text)
      listEl.appendChild(row)
      rowEls.push(row)
    })

    const selectedItems = (): { url: string; title: string }[] => items.filter((_, i) => chosen.has(i))
    const visibleIndexes = (): number[] => items
      .map((_, i) => i)
      .filter(i => !(excludeLocal && isLocalIndex(i)))

    const syncSelection = (): void => {
      const total = excludeLocal ? items.length - localIndexes.length : items.length
      const picked = selectedItems()
      const fit = format === 'code' && picked.length > 0
        ? fitReadLaterShare({ name, items: picked })
        : null
      countEl.textContent = t('readLaterShareCount', { selected: String(chosen.size), count: String(total) })
      allBtn.textContent = chosen.size === total ? t('readLaterSelectNone') : t('readLaterSelectAll')
      copyBtn.disabled = picked.length === 0 || (fit !== null && fit.included === 0)
      copyBtn.classList.remove('is-copied')
      copyBtn.textContent = format === 'list' ? t('readLaterShareCopyList') : t('readLaterShareCopyCode')
      if (fit && fit.included < picked.length) {
        capacityEl.textContent = t('readLaterShareCodeLimit', {
          included: String(fit.included),
          total: String(picked.length),
        })
        capacityEl.hidden = false
      } else {
        capacityEl.textContent = ''
        capacityEl.hidden = true
      }
    }

    const applyFormat = (next: 'list' | 'code'): void => {
      format = next
      for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.format === next))
      syncSelection()
    }

    listEl.addEventListener('change', (e) => {
      const cb = e.target as HTMLInputElement
      if (!cb.matches('.read-later-share-cb')) return
      const index = Number(cb.dataset.index)
      if (cb.checked) chosen.add(index)
      else chosen.delete(index)
      syncSelection()
    })

    allBtn.addEventListener('click', () => {
      const visible = visibleIndexes()
      if (chosen.size === visible.length) chosen.clear()
      else visible.forEach(i => chosen.add(i))
      listEl.querySelectorAll<HTMLInputElement>('.read-later-share-cb').forEach((cb) => {
        cb.checked = chosen.has(Number(cb.dataset.index))
      })
      syncSelection()
    })

    // Opt-in only: a local-only backup is still a valid thing to share with
    // yourself, so nothing is hidden until the chip is pressed.
    // Pressing it off restores exactly what was picked before, so manually
    // unticking a local link survives a round trip through the filter.
    let localWasChosen: Set<number> | null = null
    excludeBtn.addEventListener('click', () => {
      excludeLocal = !excludeLocal
      excludeBtn.setAttribute('aria-pressed', String(excludeLocal))
      if (excludeLocal) {
        localWasChosen = new Set(localIndexes.filter(i => chosen.has(i)))
        localIndexes.forEach(i => chosen.delete(i))
      } else {
        localIndexes.forEach((i) => {
          if (!localWasChosen || localWasChosen.has(i)) chosen.add(i)
        })
        localWasChosen = null
      }
      localIndexes.forEach((i) => {
        rowEls[i].hidden = excludeLocal
        const cb = rowEls[i].querySelector<HTMLInputElement>('.read-later-share-cb')
        if (cb) cb.checked = chosen.has(i)
      })
      syncSelection()
    })

    for (const chip of chips) {
      chip.addEventListener('click', () => applyFormat(chip.dataset.format as 'list' | 'code'))
    }
    applyFormat('list')

    copyBtn.addEventListener('click', async () => {
      const picked = selectedItems()
      if (picked.length === 0) return
      const text = format === 'list'
        ? formatReadableShare(picked)
        : encodeReadLaterShare({ name, items: picked })
      if (!await this.copyToClipboard(text)) return
      this.options.onToast?.(format === 'list' ? t('readLaterShareListCopied') : t('readLaterShareCopied'))
      copyBtn.textContent = t('readLaterShareCopiedInline')
      copyBtn.classList.add('is-copied')
      window.clearTimeout(resetTimer)
      resetTimer = window.setTimeout(() => {
        // The dialog may have been closed (or re-opened) in the meantime.
        if (copyBtn.isConnected) syncSelection()
      }, 1400)
    })

    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closeShareOverlay() })
    overlay.querySelector('#rlShareClose')!.addEventListener('click', () => this.closeShareOverlay())
    document.body.appendChild(overlay)
    this.shareOverlay = overlay
    this.shareScope = new DialogFocusScope(
      this.shareOverlay.querySelector<HTMLElement>('[role="dialog"]')!,
      () => this.closeShareOverlay(),
      // Focus the primary action, not the read-only preview: a focused
      // textarea would show an input ring on something you cannot type into.
      () => this.shareOverlay?.querySelector<HTMLElement>('#rlShareCopy') ?? null,
    )
    this.shareScope.activate()
    // No auto-select: the copy button is the primary action, and a full-width
    // selection highlight makes the dialog look heavier than it is.
  }

  private closeShareOverlay(): void {
    this.shareScope?.deactivate()
    this.shareScope = null
    this.shareOverlay?.remove()
    this.shareOverlay = null
  }

  /** Explain exactly where to enable file access and offer a direct link. */
  private showFileAccessHelp(): void {
    this.closeFileAccessOverlay()
    const overlay = document.createElement('div')
    overlay.className = 'read-later-select-overlay'
    overlay.innerHTML = `
      <div class="read-later-select-modal" role="dialog" aria-modal="true" aria-labelledby="rlFileAccessTitle">
        <div class="read-later-select-head">
          <span id="rlFileAccessTitle">${t('readLaterFileAccessRequired')}</span>
          <button type="button" class="read-later-select-close" id="rlFileAccessClose" aria-label="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </div>
        <p class="read-later-addall-msg">${t('readLaterFileAccessHint')}</p>
        <div class="read-later-file-access-url">${escHtml(extensionDetailsUrl())}</div>
        <div class="read-later-select-footer">
          <button type="button" class="btn-cancel" id="rlFileAccessCancel">${t('cancel')}</button>
          <button type="button" class="btn-primary" id="rlFileAccessOpen">${t('readLaterFileAccessHelp')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closeFileAccessOverlay() })
    overlay.querySelector('#rlFileAccessClose')!.addEventListener('click', () => this.closeFileAccessOverlay())
    overlay.querySelector('#rlFileAccessCancel')!.addEventListener('click', () => this.closeFileAccessOverlay())
    overlay.querySelector('#rlFileAccessOpen')!.addEventListener('click', () => {
      void openExtensionDetails().then((ok) => { if (ok) this.closeFileAccessOverlay() })
    })
    document.body.appendChild(overlay)
    this.fileAccessOverlay = overlay
    this.fileAccessScope = new DialogFocusScope(
      overlay.querySelector<HTMLElement>('[role="dialog"]')!,
      () => this.closeFileAccessOverlay(),
      () => this.fileAccessOverlay?.querySelector<HTMLElement>('#rlFileAccessOpen') ?? null,
    )
    this.fileAccessScope.activate()
  }

  private closeFileAccessOverlay(): void {
    this.fileAccessScope?.deactivate()
    this.fileAccessScope = null
    this.fileAccessOverlay?.remove()
    this.fileAccessOverlay = null
  }

  private openImportOverlay(): void {
    this.closeImportOverlay()
    const overlay = document.createElement('div')
    overlay.className = 'read-later-select-overlay'
    overlay.innerHTML = `
      <div class="read-later-select-modal read-later-import-modal" role="dialog" aria-modal="true" aria-labelledby="rlImportTitle">
        <div class="read-later-select-head">
          <span id="rlImportTitle">${t('readLaterImportTitle')}</span>
          <button type="button" class="read-later-select-close" id="rlImportClose" aria-label="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </div>
        <p class="read-later-addall-msg">${t('readLaterImportHint')}</p>
        <div class="read-later-select-group-name">
          <label class="read-later-select-label" for="rlImportCode">${t('readLaterImportFieldLabel')}</label>
          <textarea class="form-input read-later-import-code" id="rlImportCode" placeholder="${t('readLaterImportPlaceholder')}" aria-describedby="rlImportStatus" spellcheck="false"></textarea>
        </div>
        <p class="read-later-import-status" id="rlImportStatus" role="status" aria-live="polite"></p>
        <details class="read-later-import-links" id="rlImportDetails" hidden>
          <summary class="read-later-import-links-head" id="rlImportListLabel"></summary>
          <div class="read-later-import-tools">
            <button type="button" class="read-later-import-tool" id="rlImportAll">${t('readLaterSelectAll')}</button>
            <button type="button" class="read-later-import-tool" id="rlImportNone">${t('readLaterSelectNone')}</button>
          </div>
          <div class="read-later-import-list" id="rlImportList"></div>
        </details>
        <div class="read-later-select-footer">
          <button type="button" class="btn-cancel" id="rlImportCancel">${t('cancel')}</button>
          <button type="button" class="btn-primary" id="rlImportSave" disabled>${t('readLaterImportSaveSelected')}</button>
          <button type="button" class="btn-cancel" id="rlImportOpen" disabled>${t('readLaterImportOpenSelected')}</button>
        </div>
      </div>
    `
    const codeEl = overlay.querySelector<HTMLTextAreaElement>('#rlImportCode')!
    const statusEl = overlay.querySelector<HTMLElement>('#rlImportStatus')!
    const detailsEl = overlay.querySelector<HTMLDetailsElement>('#rlImportDetails')!
    const labelEl = overlay.querySelector<HTMLElement>('#rlImportListLabel')!
    const listEl = overlay.querySelector<HTMLElement>('#rlImportList')!
    const saveBtn = overlay.querySelector<HTMLButtonElement>('#rlImportSave')!
    const openBtn = overlay.querySelector<HTMLButtonElement>('#rlImportOpen')!
    let payload: ReturnType<typeof parseReadLaterShare> = null
    let checked = new Set<number>()

    const selectedItems = () => payload
      ? payload.items.filter((_, i) => checked.has(i))
      : []

    const updateButtons = () => {
      const total = payload?.items.length ?? 0
      const count = checked.size
      labelEl.textContent = t('readLaterImportLinks', { count: String(total), selected: String(count) })
      saveBtn.disabled = count === 0
      openBtn.disabled = count === 0
    }

    const rebuildList = () => {
      listEl.innerHTML = ''
      detailsEl.hidden = !payload
      // Open the list once something parses: the local-file badges and the
      // default-unchecked rows are only useful if they are visible.
      if (payload && !detailsEl.open) detailsEl.open = true
      if (!payload) return
      // Build with DOM APIs — titles/URLs come from an untrusted share code.
      payload.items.forEach((item, i) => {
        const row = document.createElement('label')
        row.className = 'read-later-import-item'
        const cb = document.createElement('input')
        cb.type = 'checkbox'
        cb.className = 'read-later-import-cb'
        cb.dataset.index = String(i)
        cb.checked = checked.has(i)
        cb.setAttribute('aria-label', `${item.title} — ${item.url}`)
        const text = document.createElement('span')
        text.className = 'read-later-import-item-text'
        const title = document.createElement('button')
        title.type = 'button'
        title.className = 'read-later-import-item-title'
        title.textContent = item.title
        title.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          void this.openUrl(item.url)
        })
        const url = document.createElement('span')
        url.className = 'read-later-import-item-url'
        url.textContent = item.url
        text.append(title)
        // A bare-URL row uses the URL as its title; printing it twice is noise.
        if (item.url !== item.title) text.append(url)
        if (isFileUrl(item.url)) {
          const badge = document.createElement('span')
          badge.className = 'read-later-import-local'
          badge.textContent = t('readLaterLocalFile')
          text.append(badge)
        }
        row.append(cb, text)
        listEl.appendChild(row)
      })
      updateButtons()
    }

    const setAll = (on: boolean) => {
      listEl.querySelectorAll<HTMLInputElement>('.read-later-import-cb').forEach(cb => {
        cb.checked = on
        const i = Number(cb.dataset.index)
        if (on) checked.add(i)
        else checked.delete(i)
      })
      updateButtons()
    }

    const update = () => {
      const raw = codeEl.value.trim()
      payload = raw ? parseReadLaterShare(codeEl.value) : null
      const localCount = payload ? payload.items.filter(item => isFileUrl(item.url)).length : 0
      // Local file paths only resolve on the sender's disk, so they stay
      // listed but unchecked — the receiver opts in explicitly.
      checked = new Set(
        payload
          ? payload.items.map((item, i) => (isFileUrl(item.url) ? -1 : i)).filter(i => i >= 0)
          : [],
      )
      const valid = payload !== null
      statusEl.textContent = !raw
        ? ''
        : valid
          ? t('readLaterImportFound', { count: String(payload!.items.length) })
            + (localCount > 0 ? ` · ${t('readLaterImportLocalNote', { count: String(localCount) })}` : '')
          : t('readLaterImportInvalid')
      statusEl.classList.toggle('is-valid', valid)
      rebuildList()
    }
    codeEl.addEventListener('input', update)

    listEl.addEventListener('change', (e) => {
      const cb = e.target as HTMLInputElement
      if (!cb.matches('.read-later-import-cb')) return
      const i = Number(cb.dataset.index)
      if (cb.checked) checked.add(i)
      else checked.delete(i)
      updateButtons()
    })
    overlay.querySelector('#rlImportAll')!.addEventListener('click', () => setAll(true))
    overlay.querySelector('#rlImportNone')!.addEventListener('click', () => setAll(false))

    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closeImportOverlay() })
    overlay.querySelector('#rlImportClose')!.addEventListener('click', () => this.closeImportOverlay())
    overlay.querySelector('#rlImportCancel')!.addEventListener('click', () => this.closeImportOverlay())

    openBtn.addEventListener('click', async () => {
      const items = selectedItems()
      if (items.length === 0) return
      const count = items.length
      // Opening a whole 500-link share is a tab storm; ask first once the
      // batch is clearly larger than a normal read-later session.
      if (count > 10) {
        const ok = await this.options.confirm({
          title: t('readLaterImportOpenSelected'),
          message: t('readLaterConfirmRestoreMany', { count: String(count) }),
          confirmText: t('confirm'),
          cancelText: t('cancel'),
        })
        if (!ok) return
      }
      const opened = await this.openUrls(items.map(x => x.url))
      this.closeImportOverlay()
      const message = t('readLaterOpened', { count: String(count) })
      this.options.onToast?.(message)
      showUndoToast(message, () => this.closeOpenedTabs(opened))
    })

    saveBtn.addEventListener('click', async () => {
      const items = selectedItems()
      if (items.length === 0) return
      const count = items.length
      this.data.groups.push({
        id: genId(),
        name: payload?.name || t('readLaterImportDefaultName'),
        addedAt: Date.now(),
        items: items.map(x => ({ id: genId(), url: x.url, title: x.title })),
      })
      await this.persist()
      this.closeImportOverlay()
      this.options.onToast?.(t('readLaterImported', { count: String(count) }))
    })

    document.body.appendChild(overlay)
    this.importOverlay = overlay
    this.importScope = new DialogFocusScope(
      this.importOverlay.querySelector<HTMLElement>('[role="dialog"]')!,
      () => this.closeImportOverlay(),
      () => this.importOverlay?.querySelector<HTMLElement>('#rlImportCode') ?? null,
    )
    this.importScope.activate()
  }

  private closeImportOverlay(): void {
    this.importScope?.deactivate()
    this.importScope = null
    this.importOverlay?.remove()
    this.importOverlay = null
  }

  private async deleteGroup(groupId: string): Promise<void> {
    const group = this.data.groups.find((g) => g.id === groupId)
    const label = group?.name || `${t('readLaterUngrouped')} (${group?.items.length ?? 0})`
    const snapshot = this.data
    this.data.groups = this.data.groups.filter((g) => g.id !== groupId)
    await this.persist()
    const message = t('toastGroupDeleted', { name: label })
    this.options.onToast?.(message)
    showUndoToast(message, () => { this.data = snapshot; void this.persist() })
  }

  private async dedupeAll(): Promise<void> {
    const seen = new Set<string>()
    let removed = 0

    const filterItems = <T extends { id: string; url: string }>(items: T[]): T[] =>
      items.filter(item => {
        if (seen.has(item.url)) { removed++; return false }
        seen.add(item.url)
        return true
      })

    const newData: ReadLaterData = {
      ungrouped: filterItems(this.data.ungrouped),
      groups: this.data.groups.map(g => ({ ...g, items: filterItems(g.items) })),
    }

    if (removed === 0) {
      this.options.onToast?.(t('readLaterDedupeNone'))
      return
    }
    const snapshot = this.data
    this.data = newData
    await this.persist()
    const message = t('readLaterDedupeDone', { count: String(removed) })
    this.options.onToast?.(message)
    showUndoToast(message, () => { this.data = snapshot; void this.persist() })
  }

  /** Look an item up across ungrouped and every group. */
  private findItemById(id: string): { id: string; url: string; title: string } | null {
    const own = this.data.ungrouped.find((x) => x.id === id)
    if (own) return own
    for (const group of this.data.groups) {
      const hit = group.items.find((x) => x.id === id)
      if (hit) return hit
    }
    return null
  }

  /**
   * Remove one item, with an undo. Every bulk action in this widget already
   * offers one (restoreAll, restoreGroup, restoreUngrouped, dedupe); the single
   * row delete was the only irreversible path, and it is the easiest to hit by
   * accident.
   */
  private deleteItemWithUndo(id: string): void {
    const removed = this.findItemById(id)
    if (!removed) return
    const snapshot = this.data
    const ungrouped = this.data.ungrouped.filter((x) => x.id !== id)
    const groups: ReadLaterGroup[] = []
    for (const group of this.data.groups) {
      if (!group.items.some((x) => x.id === id)) {
        groups.push(group)
        continue
      }
      const items = group.items.filter((x) => x.id !== id)
      // A group that just lost its last item disappears, as it did before.
      if (items.length > 0) groups.push({ ...group, items })
    }
    this.data = { ungrouped, groups }
    void this.persist()
    const message = t('readLaterItemRemoved', { title: removed.title || removed.url })
    showUndoToast(message, () => {
      this.data = snapshot
      void this.persist()
    })
  }

  private async clearAll(): Promise<void> {
    const ok = await this.options.confirm({
      title: t('readLaterClearAll'),
      message: t('readLaterConfirmClearAll'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      danger: true,
      essential: true,
    })
    if (!ok) return
    this.data = { ungrouped: [], groups: [] }
    await this.persist()
    this.options.onToast?.(t('readLaterClearAll') + ' ✓')
  }

  private static displayHost(url: string): string {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'file:') return 'file'
      return parsed.host.replace(/^www\./, '') || parsed.protocol.replace(/:$/, '')
    } catch {
      return url
    }
  }

  private openFocusView(): void {
    if (this.focusShell.isOpen) return
    const body = this.focusShell.open({
      id: 'rlFocus',
      title: t('readLaterTitle'),
      icon: 'ri-bookmark-3-line',
      dialogClass: 'widget-focus-dialog--read-later',
      initialFocus: (root) => root.querySelector<HTMLElement>('.rl-wb-search-input'),
      beforeEscape: () => {
        if (this.groupMenu) {
          this.closeGroupMenu()
          return true
        }
        if (this.wbSearchInput && document.activeElement === this.wbSearchInput && this.wbQuery) {
          this.wbSearchInput.value = ''
          this.wbQuery = ''
          this.renderWorkbenchList()
          return true
        }
        return false
      },
      onClose: () => {
        if (this.wbKeyHandler) {
          document.removeEventListener('keydown', this.wbKeyHandler)
          this.wbKeyHandler = null
        }
        this.wbSearchInput = null
        this.wbListEl = null
        this.wbQuery = ''
      },
    })
    body.innerHTML = `
      <div class="rl-wb">
        <div class="rl-wb-toolbar">
          <div class="rl-wb-search">
            <i class="ri-search-line" aria-hidden="true"></i>
            <input type="search" class="rl-wb-search-input" placeholder="${escAttr(t('readLaterSearchPlaceholder'))}" aria-label="${escAttr(t('readLaterSearchPlaceholder'))}" title="${escAttr(t('readLaterSearchPlaceholder'))} (Ctrl/⌘+F)" aria-keyshortcuts="Control+F Meta+F" autocomplete="off" spellcheck="false">
          </div>
          <div class="rl-wb-viewtoggle">
            <button type="button" data-wb-view="default" aria-pressed="${String(this.viewMode === 'default')}" title="${escAttr(t('readLaterViewDefault'))} (Ctrl/⌘+Enter)" aria-keyshortcuts="Control+Enter Meta+Enter">${escHtml(t('readLaterViewDefault'))}</button>
            <button type="button" data-wb-view="byDomain" aria-pressed="${String(this.viewMode === 'byDomain')}" title="${escAttr(t('readLaterViewByDomain'))} (Ctrl/⌘+Enter)" aria-keyshortcuts="Control+Enter Meta+Enter">${escHtml(t('readLaterViewByDomain'))}</button>
          </div>
        </div>
        <div class="rl-wb-actions">
          <button type="button" class="rl-wb-action" data-wb-action="addAll">${escHtml(t('readLaterAddAll'))}</button>
          <button type="button" class="rl-wb-action" data-wb-action="selectTabs">${escHtml(t('readLaterSelectSome'))}</button>
          <button type="button" class="rl-wb-action" data-wb-action="import">${escHtml(t('readLaterImport'))}</button>
          <button type="button" class="rl-wb-action" data-wb-action="shareAll">${escHtml(t('readLaterShareAll'))}</button>
          <button type="button" class="rl-wb-action" data-wb-action="restoreAll">${escHtml(t('readLaterRestoreAll'))}</button>
          <button type="button" class="rl-wb-action" data-wb-action="dedupe">${escHtml(t('readLaterDedupe'))}</button>
          <button type="button" class="rl-wb-action rl-wb-action--danger" data-wb-action="clearAll">${escHtml(t('readLaterClearAll'))}</button>
        </div>
        <div class="rl-wb-list" id="rlWbList"></div>
      </div>
    `
    this.wbSearchInput = body.querySelector<HTMLInputElement>('.rl-wb-search-input')
    this.wbListEl = body.querySelector<HTMLElement>('#rlWbList')
    // Document-level so the shortcuts also work after clicking a non-focusable
    // part of the dialog (header, toolbar gap, list background).
    this.wbKeyHandler = (e) => this.onWorkbenchKeydown(e)
    document.addEventListener('keydown', this.wbKeyHandler)
    this.wbSearchInput!.addEventListener('input', () => {
      this.wbQuery = this.wbSearchInput!.value
      this.renderWorkbenchList()
    })
    body.querySelectorAll<HTMLButtonElement>('[data-wb-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setViewMode(btn.dataset.wbView === 'byDomain' ? 'byDomain' : 'default')
      })
    })
    body.querySelectorAll<HTMLButtonElement>('[data-wb-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        switch (btn.dataset.wbAction) {
          case 'addAll': this.openAddAllOverlay(); break
          case 'selectTabs': this.openSelectTabs(); break
          case 'import': this.openImportOverlay(); break
          case 'shareAll': this.shareAll(); break
          case 'restoreAll': void this.restoreAll(); break
          case 'dedupe': void this.dedupeAll(); break
          case 'clearAll': void this.clearAll(); break
        }
      })
    })
    this.renderWorkbench()
  }

  /** Keyboard parity with the Notes workbench: search, view toggle, row arrows. */
  private onWorkbenchKeydown(e: KeyboardEvent): void {
    const body = this.focusShell.body
    const dialog = body?.closest<HTMLElement>('.widget-focus-dialog')
    if (!body || !dialog || getTopmostDialog() !== dialog) return
    if (e.defaultPrevented || e.isComposing || e.repeat) return

    // ArrowDown from the search box moves into the list.
    const active = document.activeElement as HTMLElement | null
    if (e.key === 'ArrowDown' && active?.classList.contains('rl-wb-search-input')) {
      const first = body.querySelector<HTMLElement>('.rl-wb-item .read-later-item-cb, .rl-wb-item .rl-wb-item-title')
      if (first) {
        e.preventDefault()
        first.focus()
      }
      return
    }

    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const key = e.key.toLowerCase()
      if (key === 'f') {
        e.preventDefault()
        this.wbSearchInput?.focus()
        this.wbSearchInput?.select()
        return
      }
      if (key === 'enter') {
        e.preventDefault()
        const next = this.viewMode === 'default' ? 'byDomain' : 'default'
        this.setViewMode(next)
        body.querySelector<HTMLButtonElement>(`[data-wb-view="${next}"]`)?.focus()
        return
      }
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const row = active?.closest<HTMLElement>('.rl-wb-item')
    if (!row) return
    const rows = [...(this.wbListEl?.querySelectorAll<HTMLElement>('.rl-wb-item') ?? [])]
    const index = rows.indexOf(row)
    const next = rows[index + (e.key === 'ArrowDown' ? 1 : -1)]
    if (!next) return
    const focusable = next.querySelector<HTMLElement>('.read-later-item-cb, .rl-wb-item-title')
    if (!focusable) return
    e.preventDefault()
    focusable.focus()
  }

  private renderWorkbench(): void {
    if (!this.focusShell.isOpen) return
    const body = this.focusShell.body
    if (!body) return
    body.querySelectorAll<HTMLButtonElement>('[data-wb-view]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.wbView === this.viewMode))
    })
    this.renderWorkbenchList()
  }

  private renderWorkbenchList(): void {
    const listEl = this.wbListEl
    if (!listEl) return
    const total = this.data.ungrouped.length + this.data.groups.reduce((sum, group) => sum + group.items.length, 0)
    const query = this.wbQuery.trim().toLowerCase()
    listEl.innerHTML = ''

    if (total === 0) {
      this.focusShell.setSummary(t('readLaterWorkbenchSummary', { links: '0', groups: '0' }))
      const empty = document.createElement('div')
      empty.className = 'read-later-empty rl-wb-empty'
      empty.innerHTML = `
        <i class="ri-bookmark-line read-later-empty-icon" aria-hidden="true"></i>
        <p class="read-later-empty-title">${escHtml(t('readLaterEmpty'))}</p>
        <p class="read-later-empty-hint">${escHtml(t('readLaterEmptyHint'))}</p>
      `
      listEl.appendChild(empty)
      return
    }

    if (this.viewMode === 'byDomain') {
      this.renderWorkbenchByDomain(listEl, query, total)
      return
    }

    const textMatch = (text: string) => !query || text.toLowerCase().includes(query)
    const itemMatch = (item: { url: string; title: string }) => textMatch(item.title) || textMatch(item.url)
    let shown = 0
    const sections: HTMLElement[] = []

    if (this.data.ungrouped.length > 0) {
      const name = t('readLaterUngrouped')
      const items = textMatch(name) ? this.data.ungrouped : this.data.ungrouped.filter(itemMatch)
      if (items.length > 0) {
        shown += items.length
        const isSelectMode = this.selectionModeGroupId === UNGROUPED_ID
        sections.push(this.buildWorkbenchSection({
          groupId: UNGROUPED_ID,
          displayName: name,
          items: this.data.ungrouped,
          visibleItems: items,
          isSelectMode,
          collapsed: (this.groupCollapsed.get(UNGROUPED_ID) ?? false) && !isSelectMode,
          ungrouped: true,
        }))
      }
    }

    this.data.groups.forEach((group, gIdx) => {
      const rawName = group.name || this.formatAddedAt(group.addedAt) || `${t('readLaterUngrouped')} ${gIdx + 1}`
      const displayName = group.name || formatRelativeTime(group.addedAt, getLocale())
      const groupHit = textMatch(rawName) || textMatch(displayName)
      const items = groupHit ? group.items : group.items.filter(itemMatch)
      if (items.length === 0) return
      shown += items.length
      const isSelectMode = this.selectionModeGroupId === group.id
      sections.push(this.buildWorkbenchSection({
        groupId: group.id,
        displayName,
        menuName: rawName,
        nameTitle: group.name ? undefined : ` title="${escAttr(this.formatAddedAt(group.addedAt))}"`,
        items: group.items,
        visibleItems: items,
        isSelectMode,
        collapsed: (this.groupCollapsed.get(group.id) ?? false) && !isSelectMode,
        shareName: group.name || undefined,
      }))
    })

    this.focusShell.setSummary(query
      ? t('readLaterSearchCount', { shown: String(shown), total: String(total) })
      : t('readLaterWorkbenchSummary', { links: String(total), groups: String(this.data.groups.length) }))

    if (sections.length === 0) {
      const none = document.createElement('div')
      none.className = 'rl-wb-noresults'
      none.innerHTML = `<i class="ri-search-line" aria-hidden="true"></i><span>${escHtml(t('readLaterSearchEmpty'))}</span>`
      listEl.appendChild(none)
      return
    }
    sections.forEach(section => listEl.appendChild(section))
    this.enableKeyboardButtons(listEl)
  }

  private renderWorkbenchByDomain(listEl: HTMLElement, query: string, total: number): void {
    const textMatch = (text: string) => !query || text.toLowerCase().includes(query)
    const all: { id: string; url: string; title: string }[] = [
      ...this.data.ungrouped.map(item => ({ id: item.id, url: item.url, title: item.title })),
      ...this.data.groups.flatMap(group => group.items.map(item => ({ id: item.id, url: item.url, title: item.title }))),
    ]
    const byDomain = new Map<string, { id: string; url: string; title: string }[]>()
    for (const item of all) {
      let key = item.url
      try { key = ReadLaterWidget.domainKeyFromUrl(new URL(item.url)) } catch { /* keep raw url */ }
      const label = ReadLaterWidget.formatDomainLabel(key)
      if (query && !textMatch(item.title) && !textMatch(item.url) && !textMatch(label)) continue
      if (!byDomain.has(key)) byDomain.set(key, [])
      byDomain.get(key)!.push(item)
    }
    const sorted = [...byDomain.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    const shown = sorted.reduce((sum, [, items]) => sum + items.length, 0)
    this.focusShell.setSummary(query
      ? t('readLaterSearchCount', { shown: String(shown), total: String(total) })
      : t('readLaterWorkbenchSummary', { links: String(total), groups: String(this.data.groups.length) }))

    if (sorted.length === 0) {
      const none = document.createElement('div')
      none.className = 'rl-wb-noresults'
      none.innerHTML = `<i class="ri-search-line" aria-hidden="true"></i><span>${escHtml(t('readLaterSearchEmpty'))}</span>`
      listEl.appendChild(none)
      return
    }

    for (const [domain, items] of sorted) {
      const label = ReadLaterWidget.formatDomainLabel(domain) || t('readLaterLocalFile')
      const collapseKey = `domain:${domain}`
      const collapsed = this.groupCollapsed.get(collapseKey) ?? false
      const section = document.createElement('section')
      section.className = 'rl-wb-section rl-wb-domain'
      section.innerHTML = `
        <div class="rl-wb-group-head">
          <button type="button" class="rl-wb-group-toggle" aria-expanded="${String(!collapsed)}">
            <span class="rl-wb-caret" aria-hidden="true">${collapsed ? '▶' : '▼'}</span>
            <span class="rl-wb-group-name">${escHtml(label)}</span>
            <span class="rl-wb-group-count">${items.length}</span>
          </button>
          <div class="rl-wb-group-actions">
            <button type="button" class="rl-wb-group-btn rl-wb-domain-open" title="${escAttr(t('readLaterRestoreAndRemove'))}">${escHtml(t('readLaterRestoreAndRemove'))}</button>
          </div>
        </div>
        <ul class="rl-wb-items${collapsed ? ' is-collapsed' : ''}"></ul>
      `
      const ul = section.querySelector('ul')!
      items.forEach(item => ul.appendChild(this.buildWorkbenchItem(item)))
      section.querySelector<HTMLButtonElement>('.rl-wb-group-toggle')!.addEventListener('click', () => {
        this.groupCollapsed.set(collapseKey, !collapsed)
        this.render()
      })
      section.querySelector<HTMLButtonElement>('.rl-wb-domain-open')!.addEventListener('click', () => {
        void this.openDomainAndRemove(domain, items)
      })
      listEl.appendChild(section)
    }
    this.enableKeyboardButtons(listEl)
  }

  private buildWorkbenchSection(args: {
    groupId: string
    displayName: string
    menuName?: string
    nameTitle?: string
    items: { id: string; url: string; title: string }[]
    visibleItems: { id: string; url: string; title: string }[]
    isSelectMode: boolean
    collapsed: boolean
    shareName?: string
    ungrouped?: boolean
  }): HTMLElement {
    const { groupId, visibleItems, isSelectMode, collapsed } = args
    const section = document.createElement('section')
    section.className = 'rl-wb-section'
    const count = isSelectMode
      ? `${visibleItems.length} <span class="read-later-selected-count">(${this.selectedItemIds.size})</span>`
      : String(visibleItems.length)
    section.innerHTML = `
      <div class="rl-wb-group-head">
        <button type="button" class="rl-wb-group-toggle" aria-expanded="${String(!collapsed)}">
          <span class="rl-wb-caret" aria-hidden="true">${collapsed ? '▶' : '▼'}</span>
          ${args.ungrouped ? '<i class="ri-inbox-line" aria-hidden="true"></i>' : ''}
          <span class="rl-wb-group-name"${args.nameTitle ?? ''}>${escHtml(args.displayName)}</span>
          <span class="rl-wb-group-count">${count}</span>
        </button>
        <div class="rl-wb-group-actions">${this.workbenchGroupActions(groupId, isSelectMode, visibleItems.length > 0)}</div>
      </div>
      <ul class="rl-wb-items${collapsed ? ' is-collapsed' : ''}"></ul>
    `
    const ul = section.querySelector('ul')!
    visibleItems.forEach(item => {
      ul.appendChild(this.buildWorkbenchItem(item, isSelectMode
        ? { groupId, isSelected: this.selectedItemIds.has(item.id), onToggle: () => this.toggleSelectItem(item.id) }
        : undefined))
    })
    section.querySelector<HTMLButtonElement>('.rl-wb-group-toggle')!.addEventListener('click', () => {
      if (isSelectMode) return
      this.groupCollapsed.set(groupId, !collapsed)
      this.render()
    })
    if (isSelectMode) {
      section.querySelector('.read-later-group-select-cancel')!.addEventListener('click', () => this.exitSelectMode())
      section.querySelector('.read-later-group-share-selected')!.addEventListener('click', () => this.shareSelected(groupId))
      section.querySelector('.read-later-group-move-btn')!.addEventListener('click', () => {
        if (this.selectedItemIds.size === 0) return
        this.showRegroupOverlay(groupId)
      })
    } else {
      section.querySelector('.read-later-group-select-btn')?.addEventListener('click', () => this.enterSelectMode(groupId))
      section.querySelector<HTMLElement>('[data-wb-restore]')?.addEventListener('click', () => {
        if (groupId === UNGROUPED_ID) void this.restoreUngrouped(false)
        else void this.restoreGroup(groupId, false)
      })
      section.querySelector<HTMLElement>('[data-wb-more]')?.addEventListener('click', (e) => {
        const anchor = e.currentTarget as HTMLElement
        this.showGroupMenu(anchor, {
          groupId,
          name: args.menuName ?? args.displayName,
          shareName: args.shareName,
          items: args.items.map(item => ({ url: item.url, title: item.title })),
        })
      })
    }
    return section
  }

  private workbenchGroupActions(groupId: string, isSelectMode: boolean, canSelect: boolean): string {
    const scope = groupId === UNGROUPED_ID ? 'data-ungrouped' : `data-group-id="${escAttr(groupId)}"`
    if (isSelectMode) {
      return `
        <button type="button" class="rl-wb-group-btn read-later-group-select-cancel" ${scope}>${escHtml(t('readLaterSelectModeCancel'))}</button>
        <button type="button" class="rl-wb-group-btn read-later-group-share-selected" ${scope} title="${escAttr(t('readLaterShareSelected'))}">${escHtml(t('readLaterShare'))}</button>
        <button type="button" class="rl-wb-group-btn read-later-group-move-btn" ${scope} title="${escAttr(t('readLaterMoveSelected'))}">${escHtml(t('readLaterMoveSelected'))}</button>
      `
    }
    return `
      ${canSelect ? `<button type="button" class="rl-wb-group-btn read-later-group-select-btn" ${scope} aria-label="${escAttr(t('readLaterSelectMode'))}" title="${escAttr(t('readLaterSelectMode'))}">${escHtml(t('readLaterSelectMode'))}</button>` : ''}
      <button type="button" class="rl-wb-group-btn" data-wb-restore ${scope} title="${escAttr(t('readLaterRestoreKeep'))}">${escHtml(t('readLaterRestore'))}</button>
      <button type="button" class="rl-wb-group-btn rl-wb-more-btn" data-wb-more ${scope} aria-label="${escAttr(t('readLaterGroupMenu'))}" title="${escAttr(t('readLaterGroupMenu'))}" aria-haspopup="menu" aria-expanded="false"><i class="ri-more-2-line" aria-hidden="true"></i></button>
    `
  }

  private buildWorkbenchItem(
    item: { id: string; url: string; title: string },
    selectMode?: { groupId: string; isSelected: boolean; onToggle: () => void },
  ): HTMLLIElement {
    const li = document.createElement('li')
    li.className = 'rl-wb-item' + (selectMode?.isSelected ? ' is-selected' : '')
    li.dataset.id = item.id
    const title = ReadLaterWidget.displayTitle(item.url, item.title)
    const host = ReadLaterWidget.displayHost(item.url)
    if (selectMode) {
      li.innerHTML = `
        <span class="read-later-item-cb" role="button" tabindex="0" aria-pressed="${selectMode.isSelected}"
          aria-label="${escAttr(`${t('readLaterSelectMode')}: ${title}`)}"><i class="ri-${selectMode.isSelected ? 'checkbox' : 'checkbox-blank'}-line" aria-hidden="true"></i></span>
        <div class="rl-wb-item-main">
          <span class="rl-wb-item-title rl-wb-item-title--static">${escHtml(title)}</span>
          <span class="rl-wb-item-host">${escHtml(host)}</span>
        </div>
      `
      li.addEventListener('click', (e) => {
        e.preventDefault()
        selectMode.onToggle()
      })
      li.querySelector<HTMLElement>('.read-later-item-cb')?.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return
        e.preventDefault()
        e.stopPropagation()
        selectMode.onToggle()
      })
    } else {
      li.innerHTML = `
        <div class="rl-wb-item-main">
          <a href="${sanitizeHref(item.url)}" class="rl-wb-item-title" data-url="${escAttr(item.url)}" target="_blank" rel="noopener noreferrer">${escHtml(title)}</a>
          <span class="rl-wb-item-host">${escHtml(host)}</span>
        </div>
        <button type="button" class="rl-wb-item-del" data-id="${escAttr(item.id)}" aria-label="${escAttr(`${t('delete')}: ${title}`)}"><i class="ri-close-line" aria-hidden="true"></i></button>
      `
      li.querySelector('.rl-wb-item-title')!.addEventListener('click', (e) => {
        e.preventDefault()
        // Opening consumes the item, so it takes the same undo path as delete.
        void this.openUrl(item.url).then(ok => { if (ok) this.deleteItemWithUndo(item.id) })
      })
      li.querySelector('.rl-wb-item-del')!.addEventListener('click', (e) => {
        e.stopPropagation()
        this.deleteItemWithUndo(item.id)
      })
    }
    return li
  }

  private async openDomainAndRemove(domain: string, items: { id: string; url: string; title: string }[]): Promise<void> {
    if (items.length === 0) return
    const ids = new Set(items.map(item => item.id))
    const snapshot = this.data
    this.data = {
      ungrouped: this.data.ungrouped.filter(item => !ids.has(item.id)),
      groups: this.data.groups
        .map(group => ({ ...group, items: group.items.filter(item => !ids.has(item.id)) }))
        .filter(group => group.items.length > 0),
    }
    await this.persist()
    const opened = await this.openUrls(items.map(item => item.url))
    const label = ReadLaterWidget.formatDomainLabel(domain) || t('readLaterLocalFile')
    const message = `${t('readLaterRestoreAndRemove')}: ${label} ✓`
    this.options.onToast?.(message)
    showUndoToast(message, () => {
      this.data = snapshot
      void this.persist()
      this.closeOpenedTabs(opened)
    })
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}
