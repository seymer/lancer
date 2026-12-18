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
  private returnFocus: HTMLElement | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null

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
    this.closeDropdown()
    const current = this.options.workspaces.find(w => w.id === this.options.currentId)
    const icon = current?.icon?.startsWith('ri-') 
      ? `<i class="${escAttr(current.icon)}"></i>` 
      : escHtml(current?.icon || '📁')
    const displayName = current ? escHtml(current.name) : t('workspace.default')
    const label = t('workspaceAriaLabel', { name: current ? current.name : t('workspace.default') })

    this.container.innerHTML = `
      <button class="workspace-selector-btn" type="button" aria-label="${escAttr(label)}" aria-haspopup="menu" aria-expanded="false" aria-controls="workspaceDropdownMenu">
        <span class="workspace-name">${icon} <span class="workspace-name-text">${displayName}</span></span>
        <i class="ri-arrow-down-s-line" aria-hidden="true"></i>
      </button>
    `

    const btn = this.container.querySelector('.workspace-selector-btn') as HTMLButtonElement
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.toggleDropdown()
      })
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && !this.dropdown) {
          e.preventDefault()
          this.toggleDropdown()
        }
      })
    }
  }

  private toggleDropdown(): void {
    if (this.dropdown) {
      this.closeDropdown()
      return
    }

    this.returnFocus = document.activeElement as HTMLElement | null
    this.dropdown = document.createElement('div')
    this.dropdown.className = 'workspace-dropdown'
    this.dropdown.id = 'workspaceDropdownMenu'
    this.dropdown.setAttribute('role', 'menu')
    this.dropdown.setAttribute('aria-label', t('workspace.manage'))

    const items = this.options.workspaces.map(ws => {
      const isActive = ws.id === this.options.currentId
      const icon = ws.icon?.startsWith('ri-') 
        ? `<i class="${escAttr(ws.icon)}"></i>` 
        : escHtml(ws.icon || '📁')
      return `
        <div class="workspace-item ${isActive ? 'active' : ''}" data-id="${escAttr(ws.id)}" role="menuitemradio" aria-checked="${isActive}" tabindex="0" aria-label="${escAttr(ws.name)}">
          <span class="workspace-icon" aria-hidden="true">${icon}</span>
          <span class="workspace-label">${escHtml(ws.name)}</span>
          ${isActive ? '<i class="ri-check-line" aria-hidden="true"></i>' : ''}
        </div>
      `
    }).join('')

    this.dropdown.innerHTML = `
      ${items}
      <div class="workspace-divider" role="separator"></div>
      <div class="workspace-item workspace-action" data-action="create" role="menuitem" tabindex="0" aria-label="${escAttr(t('workspace.create'))}">
        <i class="ri-add-line" aria-hidden="true"></i>
        <span>${t('workspace.create')}</span>
      </div>
      <div class="workspace-item workspace-action" data-action="manage" role="menuitem" tabindex="0" aria-label="${escAttr(t('workspace.manage'))}">
        <i class="ri-settings-3-line" aria-hidden="true"></i>
        <span>${t('workspace.manage')}</span>
      </div>
    `

    this.container.appendChild(this.dropdown)
    this.container.querySelector('.workspace-selector-btn')?.setAttribute('aria-expanded', 'true')

    // Event listeners
    this.dropdown.querySelectorAll<HTMLElement>('.workspace-item[data-id]').forEach(item => {
      const activate = (e: Event): void => {
        e.stopPropagation()
        const id = item.dataset.id!
        if (id !== this.options.currentId) this.options.onSwitch(id)
        this.closeDropdown()
      }
      item.addEventListener('click', activate)
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault()
          activate(e)
        }
      })
    })

    this.dropdown.querySelectorAll<HTMLElement>('.workspace-action').forEach(item => {
      const activate = (e: Event): void => {
        e.stopPropagation()
        const action = item.dataset.action!
        if (action === 'create') this.options.onCreate()
        else if (action === 'manage') this.options.onManage()
        this.closeDropdown()
      }
      item.addEventListener('click', activate)
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault()
          activate(e)
        }
      })
    })

    this.onKeyDown = (e: KeyboardEvent) => {
      const items = Array.from(this.dropdown?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [])
      if (e.key === 'Escape') {
        e.preventDefault()
        this.closeDropdown(true)
        return
      }
      if (e.key === 'Tab') {
        this.closeDropdown()
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        if (items.length === 0) return
        const current = items.indexOf(document.activeElement as HTMLElement)
        const next = e.key === 'Home' ? 0
          : e.key === 'End' ? items.length - 1
            : e.key === 'ArrowDown' ? (current + 1) % items.length
              : (current - 1 + items.length) % items.length
        items[next]?.focus()
      }
    }

    // Close on outside click
    const keydownHandler = this.onKeyDown
    setTimeout(() => {
      if (!this.dropdown || keydownHandler !== this.onKeyDown) return
      document.addEventListener('click', this.handleOutsideClick)
      document.addEventListener('keydown', keydownHandler)
    }, 0)
    requestAnimationFrame(() => this.dropdown?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')?.focus())
  }

  private handleOutsideClick = (): void => {
    this.closeDropdown()
  }

  private closeDropdown(restoreTrigger = false): void {
    if (this.dropdown) {
      this.dropdown.remove()
      this.dropdown = null
      document.removeEventListener('click', this.handleOutsideClick)
      if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown)
      this.onKeyDown = null
      this.container.querySelector('.workspace-selector-btn')?.setAttribute('aria-expanded', 'false')
      const target = this.returnFocus
      this.returnFocus = null
      if (restoreTrigger && target?.isConnected) target.focus()
    }
  }

  destroy(): void {
    this.closeDropdown()
  }
}
