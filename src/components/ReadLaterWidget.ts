import type { ReadLaterData, ReadLaterGroup, ReadLaterItem } from '../types'
import { genId, getReadLaterData, saveReadLaterData, subscribeReadLaterStorage } from '../store/storage'
import { t } from '../i18n'
import { escHtml, escAttr, sanitizeHref, validateUrl } from '../utils/escHtml'

type OpenLinkIn = 'newTab' | 'currentTab'

/** Sentinel for selection mode when source is ungrouped items */
const UNGROUPED_ID = '__ungrouped__'

export interface ReadLaterWidgetOptions {
  getOpenLinkIn: () => OpenLinkIn
  confirm: (opts: { title: string; message: string; confirmText: string; cancelText: string; danger?: boolean }) => Promise<boolean>
  onToast?: (msg: string) => void
}

export class ReadLaterWidget {
  private el: HTMLElement
  private data: ReadLaterData = { ungrouped: [], groups: [] }
  private options: ReadLaterWidgetOptions
  private selectOverlay: HTMLElement | null = null
  private selectOverlayCleanup: (() => void) | null = null
  private addAllOverlay: HTMLElement | null = null
  private regroupOverlay: HTMLElement | null = null
  private groupCollapsed = new Map<string, boolean>()
  /** Group id currently in selection mode */
  private selectionModeGroupId: string | null = null
  /** Selected item ids */
  private selectedItemIds = new Set<string>()
  private unsubscribeStorage: () => void = () => {}

  constructor(options: ReadLaterWidgetOptions) {
    this.options = options
    this.el = this.build()
    this.load()
    this.unsubscribeStorage = subscribeReadLaterStorage(() => this.load())
  }

  destroy(): void {
    this.unsubscribeStorage()
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-read-later'
    el.innerHTML = `
      <div class="widget-header">
        <span class="widget-title">// ${t('readLaterTitle')}</span>
        <button type="button" class="widget-action widget-action-danger" id="rlClearAll">${t('readLaterClearAll')}</button>
      </div>
      <div class="widget-actions-row">
        <button type="button" class="widget-action" id="rlAddAll">${t('readLaterAddAll')}</button>
        <button type="button" class="widget-action" id="rlSelectSome">${t('readLaterSelectSome')}</button>
        <button type="button" class="widget-action" id="rlRestoreAll">${t('readLaterRestoreAll')}</button>
      </div>
      <div class="read-later-list" id="rlList"></div>
    `
    el.querySelector('#rlAddAll')!.addEventListener('click', () => this.openAddAllOverlay())
    el.querySelector('#rlRestoreAll')!.addEventListener('click', () => this.restoreAll())
    el.querySelector('#rlSelectSome')!.addEventListener('click', () => this.openSelectTabs())
    el.querySelector('#rlClearAll')!.addEventListener('click', () => this.clearAll())
    return el
  }

  private async load(): Promise<void> {
    this.data = await getReadLaterData()
    this.render()
  }

  private async persist(): Promise<void> {
    await saveReadLaterData(this.data)
    this.render()
  }

  private openUrl(url: string): void {
    const safeUrl = validateUrl(url)
    if (!safeUrl) return
    const mode = this.options.getOpenLinkIn()
    if (mode === 'newTab') window.open(safeUrl, '_blank', 'noopener,noreferrer')
    else window.location.href = safeUrl
  }

  private formatAddedAt(ts: number): string {
    const d = new Date(ts)
    return d.toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  private render(): void {
    const list = this.el.querySelector('#rlList')!
    list.innerHTML = ''

    const total = this.data.ungrouped.length + this.data.groups.reduce((s, g) => s + g.items.length, 0)
    if (total === 0) {
      list.innerHTML = `<p class="read-later-empty">${t('readLaterEmpty')}</p>`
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
          <span class="read-later-group-move-btn" data-ungrouped role="button" tabindex="0" title="${t('readLaterMoveSelected')}"><i class="ri-arrow-right-up-line" aria-hidden="true"></i> ${t('readLaterMoveSelected')}</span>
        `
        : (canUngroupedSelect
          ? `<span class="read-later-group-select-btn" data-ungrouped role="button" tabindex="0" title="${t('readLaterSelectMode')}"><i class="ri-checkbox-multiple-line" aria-hidden="true"></i></span>`
          : '') + `
          <span class="read-later-group-restore" data-ungrouped role="button" tabindex="0" title="${t('readLaterRestoreKeep')}"><i class="ri-restart-line" aria-hidden="true"></i></span>
          <span class="read-later-group-restore-remove" data-ungrouped role="button" tabindex="0" title="${t('readLaterRestoreAndRemove')}"><i class="ri-external-link-line" aria-hidden="true"></i></span>
          <span class="read-later-group-del" data-ungrouped role="button" tabindex="0" title="${t('delete')}"><i class="ri-close-line" aria-hidden="true"></i></span>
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
            (id) => {
              this.data.ungrouped = this.data.ungrouped.filter((x) => x.id !== id)
              this.persist()
            },
            isUngroupedSelectMode ? { groupId: UNGROUPED_ID, isSelected: this.selectedItemIds.has(item.id), onToggle: () => this.toggleSelectItem(item.id) } : undefined
          )
        )
      })
      if (isUngroupedSelectMode) {
        section.querySelector('.read-later-group-select-cancel[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.exitSelectMode()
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
          this.restoreUngrouped(false)
        })
        section.querySelector('.read-later-group-restore-remove[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.restoreUngrouped(true)
        })
        section.querySelector('.read-later-group-del[data-ungrouped]')!.addEventListener('click', (e) => {
          e.stopPropagation()
          this.clearUngrouped()
        })
      }
      list.appendChild(section)
    }

    // Groups
    this.data.groups.forEach((group, gIdx) => {
      const section = document.createElement('div')
      section.className = 'read-later-section read-later-group'
      const name = group.name || this.formatAddedAt(group.addedAt) || `${t('readLaterUngrouped')} ${gIdx + 1}`
      const collapsed = this.groupCollapsed.get(group.id) ?? false
      const isSelectMode = this.selectionModeGroupId === group.id
      const canSelectMode = group.items.length > 0
      const headActions = isSelectMode
        ? `
          <span class="read-later-group-select-cancel" data-group-id="${escAttr(group.id)}" role="button" tabindex="0">${t('readLaterSelectModeCancel')}</span>
          <span class="read-later-group-move-btn" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" title="${t('readLaterMoveSelected')}"><i class="ri-arrow-right-up-line" aria-hidden="true"></i> ${t('readLaterMoveSelected')}</span>
        `
        : (canSelectMode
          ? `<span class="read-later-group-select-btn" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" title="${t('readLaterSelectMode')}"><i class="ri-checkbox-multiple-line" aria-hidden="true"></i></span>`
          : '') + `
          <span class="read-later-group-restore" data-group-id="${escAttr(group.id)}" data-remove="false" role="button" tabindex="0" title="${t('readLaterRestoreKeep')}"><i class="ri-restart-line" aria-hidden="true"></i></span>
          <span class="read-later-group-restore-remove" data-group-id="${escAttr(group.id)}" data-remove="true" role="button" tabindex="0" title="${t('readLaterRestoreAndRemove')}"><i class="ri-external-link-line" aria-hidden="true"></i></span>
          <span class="read-later-group-del" data-group-id="${escAttr(group.id)}" role="button" tabindex="0" title="${t('delete')}"><i class="ri-close-line" aria-hidden="true"></i></span>
        `
      section.innerHTML = `
        <div class="read-later-section-head ${isSelectMode ? 'is-select-mode' : ''}" data-group-id="${escAttr(group.id)}">
          <span class="read-later-section-title read-later-group-toggle">${collapsed && !isSelectMode ? '▶' : '▼'} ${escHtml(name)}${isSelectMode ? ` <span class="read-later-selected-count">(${this.selectedItemIds.size})</span>` : ''}</span>
          <span class="read-later-group-actions">${headActions}</span>
        </div>
        <ul class="read-later-items ${collapsed && !isSelectMode ? 'is-collapsed' : ''}" data-group-id="${escAttr(group.id)}"></ul>
      `
      const ul = section.querySelector('ul')!
      group.items.forEach((item) => {
        ul.appendChild(
          this.renderItem(
            { id: item.id, url: item.url, title: item.title, addedAt: 0 },
            (id) => {
              const g = this.data.groups.find((x) => x.id === group.id)
              if (g) {
                g.items = g.items.filter((x) => x.id !== id)
                if (g.items.length === 0) this.data.groups = this.data.groups.filter((x) => x.id !== group.id)
              }
              this.persist()
            },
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
        this.restoreGroup(group.id, false)
      })
      section.querySelector('.read-later-group-restore-remove')?.addEventListener('click', (e) => {
        e.stopPropagation()
        this.restoreGroup(group.id, true)
      })
      section.querySelector('.read-later-group-del')?.addEventListener('click', (e) => {
        e.stopPropagation()
        this.deleteGroup(group.id)
      })
      list.appendChild(section)
    })
  }

  private enterSelectMode(groupId: string): void {
    this.selectionModeGroupId = groupId
    this.selectedItemIds.clear()
    this.groupCollapsed.set(groupId, false)
    this.render()
  }

  private exitSelectMode(): void {
    this.selectionModeGroupId = null
    this.selectedItemIds.clear()
    this.closeRegroupOverlay()
    this.render()
  }

  private toggleSelectItem(itemId: string): void {
    if (this.selectedItemIds.has(itemId)) this.selectedItemIds.delete(itemId)
    else this.selectedItemIds.add(itemId)
    this.render()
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
      <div class="read-later-select-modal read-later-regroup-modal">
        <div class="read-later-select-head">
          <span>${t('readLaterRegroupTitle')}</span>
          <button type="button" class="read-later-select-close" id="rlRegroupClose"><i class="ri-close-line"></i></button>
        </div>
        <div class="read-later-regroup-new">
          <label class="read-later-select-label">${t('readLaterNewGroupName')}</label>
          <input type="text" class="form-input read-later-select-input" id="rlRegroupNewName" placeholder="${t('readLaterGroupNamePlaceholder')}" autocomplete="off">
          <button type="button" class="widget-action read-later-regroup-new-btn" id="rlRegroupToNew">${t('readLaterMoveToNewGroup')}</button>
        </div>
        ${otherGroups.length > 0 ? `
        <div class="read-later-regroup-existing">
          <label class="read-later-select-label">${t('readLaterMoveToGroup')}</label>
          <div class="read-later-regroup-list">${otherGroupsOptions}</div>
        </div>
        ` : ''}
        <div class="read-later-select-footer">
          <button type="button" class="btn-cancel" id="rlRegroupCancel">${t('cancel')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closeRegroupOverlay() })
    overlay.querySelector('#rlRegroupClose')!.addEventListener('click', () => this.closeRegroupOverlay())
    overlay.querySelector('#rlRegroupCancel')!.addEventListener('click', () => this.closeRegroupOverlay())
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
  }

  private closeRegroupOverlay(): void {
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
    onDelete: (id: string) => void,
    selectMode?: { groupId: string; isSelected: boolean; onToggle: () => void }
  ): HTMLLIElement {
    const li = document.createElement('li')
    li.className = 'read-later-item' + (selectMode?.isSelected ? ' is-selected' : '')
    const title = item.title || item.url || '—'
    if (selectMode) {
      li.innerHTML = `
        <span class="read-later-item-cb" role="button" tabindex="0" aria-pressed="${selectMode.isSelected}"><i class="ri-${selectMode.isSelected ? 'checkbox' : 'checkbox-blank'}-line" aria-hidden="true"></i></span>
        <span class="read-later-link read-later-link-static">${escHtml(title)}</span>
      `
      li.addEventListener('click', (e) => {
        e.preventDefault()
        selectMode.onToggle()
      })
    } else {
      li.innerHTML = `
        <a href="${sanitizeHref(item.url)}" class="read-later-link" data-url="${escHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escHtml(title)}</a>
        <span class="read-later-item-del" data-id="${escAttr(item.id)}" role="button" tabindex="0"><i class="ri-close-line" aria-hidden="true"></i></span>
      `
      li.querySelector('.read-later-link')!.addEventListener('click', (e) => {
        e.preventDefault()
        this.openUrl(item.url)
        onDelete(item.id)
      })
      li.querySelector('.read-later-item-del')!.addEventListener('click', (e) => {
        e.stopPropagation()
        onDelete(item.id)
      })
    }
    return li
  }

  private static isSafeUrl(url: string): boolean {
    return validateUrl(url) !== null
  }

  private static async retryTabOperation<T>(fn: () => Promise<T>, maxRetries = 3, delay = 100): Promise<T> {
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fn()
      } catch (err) {
        const msg = (err as Error).message || ''
        if (msg.includes('user may be dragging') && i < maxRetries - 1) {
          await new Promise(resolve => setTimeout(resolve, delay * (i + 1)))
          continue
        }
        throw err
      }
    }
    throw new Error('Tab operation failed after retries')
  }

  private async openUrls(urls: string[]): Promise<void> {
    const safe = urls.filter(u => ReadLaterWidget.isSafeUrl(u))
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      await ReadLaterWidget.retryTabOperation(() => Promise.all(safe.map(url => chrome.tabs.create({ url, active: false }))))
    } else {
      for (const url of safe) window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  private async restoreAll(): Promise<void> {
    const urls: string[] = [
      ...this.data.ungrouped.map((x) => x.url),
      ...this.data.groups.flatMap((g) => g.items.map((x) => x.url)),
    ]
    if (urls.length === 0) return
    const ok = await this.options.confirm({
      title: t('readLaterRestoreAll'),
      message: t('readLaterConfirmRestoreAll'),
      confirmText: t('ok'),
      cancelText: t('cancel'),
    })
    if (!ok) return
    this.data = { ungrouped: [], groups: [] }
    await this.persist()
    await this.openUrls(urls)
    this.options.onToast?.(`${t('readLaterRestoreAll')} ✓`)
  }

  private async restoreGroup(groupId: string, removeAfter: boolean): Promise<void> {
    const group = this.data.groups.find((g) => g.id === groupId)
    if (!group || group.items.length === 0) return
    const urls = group.items.map((x) => x.url)
    const threshold = 15
    if (urls.length > threshold) {
      const ok = await this.options.confirm({
        title: t('readLaterRestore'),
        message: t('readLaterConfirmRestoreMany', { count: String(urls.length) }),
        confirmText: t('ok'),
        cancelText: t('cancel'),
      })
      if (!ok) return
    }
    const label = group.name || this.formatAddedAt(group.addedAt)
    if (removeAfter) {
      this.data.groups = this.data.groups.filter((g) => g.id !== groupId)
      await this.persist()
    }
    await this.openUrls(urls)
    if (removeAfter) {
      this.options.onToast?.(`${t('readLaterRestoreAndRemove')}: ${label} ✓`)
    } else {
      this.options.onToast?.(`${t('readLaterRestoreKeep')}: ${label} ✓`)
    }
  }

  private async restoreUngrouped(removeAfter: boolean): Promise<void> {
    if (this.data.ungrouped.length === 0) return
    const urls = this.data.ungrouped.map((x) => x.url)
    const threshold = 15
    if (urls.length > threshold) {
      const ok = await this.options.confirm({
        title: t('readLaterRestore'),
        message: t('readLaterConfirmRestoreMany', { count: String(urls.length) }),
        confirmText: t('ok'),
        cancelText: t('cancel'),
      })
      if (!ok) return
    }
    const label = t('readLaterUngrouped')
    if (removeAfter) {
      this.data.ungrouped = []
      await this.persist()
    }
    await this.openUrls(urls)
    if (removeAfter) {
      this.options.onToast?.(`${t('readLaterRestoreAndRemove')}: ${label} ✓`)
    } else {
      this.options.onToast?.(`${t('readLaterRestoreKeep')}: ${label} ✓`)
    }
  }

  private async clearUngrouped(): Promise<void> {
    const ok = await this.options.confirm({
      title: t('readLaterClearAll'),
      message: t('readLaterConfirmClearUngrouped'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      danger: true,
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
      <div class="read-later-select-modal read-later-addall-modal">
        <div class="read-later-select-head">
          <span>${t('readLaterAddAll')}</span>
          <button type="button" class="read-later-select-close" id="rlAddAllClose"><i class="ri-close-line"></i></button>
        </div>
        <p class="read-later-addall-msg">${t('readLaterAddAllConfirmMessage', { count: String(tabs.length) })}</p>
        <div class="read-later-select-group-name">
          <label class="read-later-select-label">${t('readLaterGroupName')}</label>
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
        const shouldClose = await this.options.confirm({
          title: t('readLaterNoNewConfirmTitle'),
          message: t('readLaterNoNewConfirmMessage'),
          confirmText: t('readLaterNoNewConfirmClose'),
          cancelText: t('cancel'),
        })
        if (shouldClose && typeof chrome !== 'undefined' && chrome.tabs) {
          const newtabUrl = chrome.runtime.getURL('src/pages/newtab/index.html')
          const allWindowTabs = await chrome.tabs.query({ currentWindow: true })
          const newtabTabs = allWindowTabs.filter(wt => wt.url?.startsWith(newtabUrl))
          if (newtabTabs.length === 0) {
            await ReadLaterWidget.retryTabOperation(() => chrome.tabs.create({ url: newtabUrl }))
          }
          const keepId = newtabTabs.length > 0 ? newtabTabs[0].id : undefined
          const idsToClose = allWindowTabs
            .filter(wt => wt.id !== keepId && wt.url && !ReadLaterWidget.BLOCKED_SCHEMES.some(s => wt.url!.startsWith(s)))
            .map(wt => wt.id)
            .filter((id): id is number => id != null)
          if (idsToClose.length > 0) await ReadLaterWidget.retryTabOperation(() => chrome.tabs.remove(idsToClose))
          this.options.onToast?.(t('readLaterNoNewTabsClosed'))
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
          await ReadLaterWidget.retryTabOperation(() => chrome.tabs.create({ url: newtabUrl }))
        }
        const keepId = newtabTabs.length > 0 ? newtabTabs[0].id : undefined
        const idsToClose = allWindowTabs
          .filter(wt => wt.id !== keepId)
          .map(wt => wt.id)
          .filter((id): id is number => id != null)
        if (idsToClose.length > 0) await ReadLaterWidget.retryTabOperation(() => chrome.tabs.remove(idsToClose))
      }
      this.closeAddAllOverlay()
      this.options.onToast?.(`${t('readLaterAddAll')} ✓`)
    })
    document.body.appendChild(overlay)
    this.addAllOverlay = overlay
  }

  private closeAddAllOverlay(): void {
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
            <input type="checkbox" class="read-later-select-cb" data-i="${i}" checked>
            <span class="read-later-select-title">${escHtml(tab.title || tab.url || '—')}</span>
          </label>`
      )
      .join('')
    overlay.innerHTML = `
      <div class="read-later-select-modal">
        <div class="read-later-select-head">
          <span>${t('readLaterSelectTabsTitle')}</span>
          <button type="button" class="read-later-select-close" id="rlSelectClose"><i class="ri-close-line"></i></button>
        </div>
        <div class="read-later-select-group-name">
          <label class="read-later-select-label">${t('readLaterGroupName')}</label>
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
      if (e.key === 'Escape') {
        this.closeSelectOverlay()
        e.preventDefault()
        return
      }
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
        const shouldClose = await this.options.confirm({
          title: t('readLaterNoNewConfirmTitle'),
          message: t('readLaterNoNewConfirmMessage'),
          confirmText: t('readLaterNoNewConfirmClose'),
          cancelText: t('cancel'),
        })
        if (shouldClose) {
          const ids = selected.map((t) => t.id).filter((id): id is number => id != null)
          if (typeof chrome !== 'undefined' && chrome.tabs && ids.length > 0) {
            await ReadLaterWidget.retryTabOperation(() => chrome.tabs.remove(ids))
          }
          this.options.onToast?.(t('readLaterNoNewTabsClosed'))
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
      if (typeof chrome !== 'undefined' && chrome.tabs && ids.length > 0) {
        await ReadLaterWidget.retryTabOperation(() => chrome.tabs.remove(ids))
      }
      this.closeSelectOverlay()
      this.options.onToast?.(`${t('readLaterSelectSome')} ✓`)
    })
    document.body.appendChild(overlay)
    this.selectOverlay = overlay
  }

  private closeSelectOverlay(): void {
    this.selectOverlayCleanup?.()
    this.selectOverlayCleanup = null
    this.selectOverlay?.remove()
    this.selectOverlay = null
  }

  private async deleteGroup(groupId: string): Promise<void> {
    const group = this.data.groups.find((g) => g.id === groupId)
    const label = group?.name || `${t('readLaterUngrouped')} (${group?.items.length ?? 0})`
    const ok = await this.options.confirm({
      title: t('deleteGroup'),
      message: t('deleteCardConfirmShort', { name: label }),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      danger: true,
    })
    if (!ok) return
    this.data.groups = this.data.groups.filter((g) => g.id !== groupId)
    await this.persist()
    this.options.onToast?.(t('toastGroupDeleted', { name: label }))
  }

  private async clearAll(): Promise<void> {
    const ok = await this.options.confirm({
      title: t('readLaterClearAll'),
      message: t('readLaterConfirmClearAll'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      danger: true,
    })
    if (!ok) return
    this.data = { ungrouped: [], groups: [] }
    await this.persist()
    this.options.onToast?.(t('readLaterClearAll') + ' ✓')
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}
