import type { Workspace } from '../types'
import { t } from '../i18n'
import { escHtml, escAttr } from '../utils/escHtml'

interface WorkspaceSelectorOptions {
  workspaces: Workspace[]
  currentId: string
  onSwitch: (id: string) => void
  onCreate: () => void
  onManage: () => void
}

export class WorkspaceSelector {
  private container: HTMLElement
  private options: WorkspaceSelectorOptions
  private dropdown: HTMLElement | null = null

  constructor(options: WorkspaceSelectorOptions) {
    this.options = options
    this.container = document.createElement('div')
    this.container.className = 'workspace-selector'
    this.render()
  }

  getElement(): HTMLElement {
    return this.container
  }

  update(workspaces: Workspace[], currentId: string): void {
    this.options.workspaces = workspaces
    this.options.currentId = currentId
    this.render()
  }

  private render(): void {
    const current = this.options.workspaces.find(w => w.id === this.options.currentId)
    const icon = current?.icon?.startsWith('ri-') 
      ? `<i class="${escAttr(current.icon)}"></i>` 
      : escHtml(current?.icon || '📁')
    const displayName = current ? `${icon} ${escHtml(current.name)}` : t('workspace.default')

    this.container.innerHTML = `
      <button class="workspace-selector-btn" type="button">
        <span class="workspace-name">${displayName}</span>
        <i class="ri-arrow-down-s-line"></i>
      </button>
    `

    const btn = this.container.querySelector('.workspace-selector-btn') as HTMLButtonElement
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.toggleDropdown()
      })
    }
  }

  private toggleDropdown(): void {
    if (this.dropdown) {
      this.closeDropdown()
      return
    }

    this.dropdown = document.createElement('div')
    this.dropdown.className = 'workspace-dropdown'

    const items = this.options.workspaces.map(ws => {
      const isActive = ws.id === this.options.currentId
      const icon = ws.icon?.startsWith('ri-') 
        ? `<i class="${escAttr(ws.icon)}"></i>` 
        : escHtml(ws.icon || '📁')
      return `
        <div class="workspace-item ${isActive ? 'active' : ''}" data-id="${escAttr(ws.id)}">
          <span class="workspace-icon">${icon}</span>
          <span class="workspace-label">${escHtml(ws.name)}</span>
          ${isActive ? '<i class="ri-check-line"></i>' : ''}
        </div>
      `
    }).join('')

    this.dropdown.innerHTML = `
      ${items}
      <div class="workspace-divider"></div>
      <div class="workspace-item workspace-action" data-action="create">
        <i class="ri-add-line"></i>
        <span>${t('workspace.create')}</span>
      </div>
      <div class="workspace-item workspace-action" data-action="manage">
        <i class="ri-settings-3-line"></i>
        <span>${t('workspace.manage')}</span>
      </div>
    `

    this.container.appendChild(this.dropdown)

    // Event listeners
    this.dropdown.querySelectorAll('.workspace-item[data-id]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation()
        const id = (item as HTMLElement).dataset.id!
        if (id !== this.options.currentId) {
          this.options.onSwitch(id)
        }
        this.closeDropdown()
      })
    })

    this.dropdown.querySelectorAll('.workspace-action').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation()
        const action = (item as HTMLElement).dataset.action!
        if (action === 'create') this.options.onCreate()
        else if (action === 'manage') this.options.onManage()
        this.closeDropdown()
      })
    })

    // Close on outside click
    setTimeout(() => {
      document.addEventListener('click', this.handleOutsideClick)
    }, 0)
  }

  private handleOutsideClick = (): void => {
    this.closeDropdown()
  }

  private closeDropdown(): void {
    if (this.dropdown) {
      this.dropdown.remove()
      this.dropdown = null
      document.removeEventListener('click', this.handleOutsideClick)
    }
  }

  destroy(): void {
    this.closeDropdown()
  }
}
