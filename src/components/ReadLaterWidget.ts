import type { ReadLaterData, ReadLaterGroup, ReadLaterItem } from '../types'
import { genId, getReadLaterData, saveReadLaterData } from '../store/storage'
import { t } from '../i18n'

type OpenLinkIn = 'newTab' | 'currentTab'

export interface ReadLaterWidgetOptions {
  getOpenLinkIn: () => OpenLinkIn
  confirm: (opts: { title: string; message: string; confirmText: string; cancelText: string; danger?: boolean }) => Promise<boolean>
  onToast?: (msg: string) => void
}

function escHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export class ReadLaterWidget {
  private el: HTMLElement
  private data: ReadLaterData = { ungrouped: [], groups: [] }
  private options: ReadLaterWidgetOptions
  private selectOverlay: HTMLElement | null = null
  private groupCollapsed = new Map<string, boolean>()

  constructor(options: ReadLaterWidgetOptions) {
    this.options = options
    this.el = this.build()
    this.load()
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
      </div>
      <div class="read-later-list" id="rlList"></div>
    `
    el.querySelector('#rlAddAll')!.addEventListener('click', () => this.addAll())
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
    const mode = this.options.getOpenLinkIn()
    if (mode === 'newTab') window.open(url, '_blank', 'noopener,noreferrer')
    else window.location.href = url
  }

  private render(): void {
    const list = this.el.querySelector('#rlList')!
    list.innerHTML = ''

    const total = this.data.ungrouped.length + this.data.groups.reduce((s, g) => s + g.items.length, 0)
    if (total === 0) {
      list.innerHTML = `<p class="read-later-empty">${t('readLaterEmpty')}</p>`
      return
    }

    // 未分组
    if (this.data.ungrouped.length > 0) {
      const section = document.createElement('div')
      section.className = 'read-later-section'
      section.innerHTML = `<div class="read-later-section-title">${t('readLaterUngrouped')}</div>`
      const ul = document.createElement('ul')
      ul.className = 'read-later-items'
      this.data.ungrouped.forEach((item) => {
        ul.appendChild(this.renderItem(item, (id) => {
          this.data.ungrouped = this.data.ungrouped.filter((x) => x.id !== id)
          this.persist()
        }))
      })
      section.appendChild(ul)
      list.appendChild(section)
    }

    // 分组
    this.data.groups.forEach((group, gIdx) => {
      const section = document.createElement('div')
      section.className = 'read-later-section read-later-group'
      const name = group.name || `${t('readLaterUngrouped')} ${gIdx + 1}`
      const collapsed = this.groupCollapsed.get(group.id) ?? false
      section.innerHTML = `
        <div class="read-later-section-head" data-group-id="${group.id}">
          <span class="read-later-section-title read-later-group-toggle">${collapsed ? '▶' : '▼'} ${escHtml(name)}</span>
          <span class="read-later-group-del" data-group-id="${group.id}" role="button"><i class="ri-close-line" aria-hidden="true"></i></span>
        </div>
        <ul class="read-later-items ${collapsed ? 'is-collapsed' : ''}" data-group-id="${group.id}"></ul>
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
            }
          )
        )
      })
      section.querySelector('.read-later-group-toggle')!.addEventListener('click', () => {
        this.groupCollapsed.set(group.id, !collapsed)
        this.render()
      })
      section.querySelector('.read-later-group-del')!.addEventListener('click', (e) => {
        e.stopPropagation()
        this.deleteGroup(group.id)
      })
      list.appendChild(section)
    })
  }

  private renderItem(
    item: ReadLaterItem | { id: string; url: string; title: string; addedAt: number },
    onDelete: (id: string) => void
  ): HTMLLIElement {
    const li = document.createElement('li')
    li.className = 'read-later-item'
    const title = item.title || item.url || '—'
    li.innerHTML = `
      <a href="${escHtml(item.url)}" class="read-later-link" data-url="${escHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escHtml(title)}</a>
      <span class="read-later-item-del" data-id="${item.id}" role="button"><i class="ri-close-line" aria-hidden="true"></i></span>
    `
    li.querySelector('.read-later-link')!.addEventListener('click', (e) => {
      e.preventDefault()
      this.openUrl(item.url)
    })
    li.querySelector('.read-later-item-del')!.addEventListener('click', (e) => {
      e.stopPropagation()
      onDelete(item.id)
    })
    return li
  }

  private async addAll(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.tabs) return
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const valid = tabs.filter((t) => t.url && !t.url.startsWith('chrome://'))
    if (valid.length === 0) return
    const group: ReadLaterGroup = {
      id: genId(),
      addedAt: Date.now(),
      items: valid.map((t) => ({ id: genId(), url: t.url!, title: t.title || t.url! })),
    }
    this.data.groups.push(group)
    await this.persist()
    const ids = valid.map((t) => t.id).filter((id): id is number => id != null)
    if (ids.length > 0) await chrome.tabs.remove(ids)
    this.options.onToast?.(`${t('readLaterAddAll')} ✓`)
  }

  private openSelectTabs(): void {
    if (typeof chrome === 'undefined' || !chrome.tabs) return
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      const valid = tabs.filter((t) => t.url && !t.url.startsWith('chrome://'))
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
        <div class="read-later-select-list">${list}</div>
        <div class="read-later-select-footer">
          <button type="button" class="widget-action" id="rlSelectAdd">${t('readLaterSelectTabsAdd')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeSelectOverlay()
    })
    overlay.querySelector('#rlSelectClose')!.addEventListener('click', () => this.closeSelectOverlay())
    overlay.querySelector('#rlSelectAdd')!.addEventListener('click', () => {
      const checked = overlay.querySelectorAll<HTMLInputElement>('.read-later-select-cb:checked')
      const selected = Array.from(checked)
        .map((cb) => tabs[Number((cb as HTMLInputElement).dataset.i)])
        .filter(Boolean)
      if (selected.length === 0) return
      const group: ReadLaterGroup = {
        id: genId(),
        addedAt: Date.now(),
        items: selected.map((t) => ({ id: genId(), url: t.url, title: t.title || t.url })),
      }
      this.data.groups.push(group)
      this.persist()
      this.closeSelectOverlay()
      this.options.onToast?.(`${t('readLaterSelectSome')} ✓`)
    })
    document.body.appendChild(overlay)
    this.selectOverlay = overlay
  }

  private closeSelectOverlay(): void {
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
