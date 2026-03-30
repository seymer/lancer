import type { Workspace } from '../types'
import { t } from '../i18n'
import { genId } from '../store/storage'

interface WorkspaceModalOptions {
  mode: 'create' | 'manage'
  workspaces: Workspace[]
  currentId: string
  getIconStyle?: () => 'line' | 'fill'
  onSave?: (workspace: Workspace) => void
  onDelete?: (id: string) => void
  onRename?: (id: string, name: string, icon: string) => void
}

export class WorkspaceModal {
  private overlay: HTMLElement
  private options: WorkspaceModalOptions

  constructor(options: WorkspaceModalOptions) {
    this.options = options
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.render()
  }

  private render(): void {
    if (this.options.mode === 'create') {
      this.renderCreateMode()
    } else {
      this.renderManageMode()
    }
  }

  private renderCreateMode(): void {
    const iconOptions = [
      'home',
      'briefcase',
      'book',
      'palette',
      'code',
      'team',
      'database',
      'settings',
      'inbox',
      'bookmark',
      'star',
      'folder'
    ]
    
    const modal = document.createElement('div')
    modal.className = 'modal workspace-modal'
    
    const iconStyle = this.options.getIconStyle?.() || 'line'
    const iconButtons = iconOptions.map(name => 
      `<button class="icon-option" data-icon="${name}" title="${name}">
        <i class="ri-${name}-${iconStyle}"></i>
      </button>`
    ).join('')
    
    modal.innerHTML = `
      <div class="modal-header">
        <h3>${t('workspace.createTitle')}</h3>
        <button class="modal-close"><i class="ri-close-line"></i></button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label>${t('workspace.name')}</label>
          <input type="text" class="workspace-name-input" placeholder="${t('workspace.namePlaceholder')}" />
        </div>
        <div class="form-group">
          <label>${t('workspace.icon')}</label>
          <div class="icon-options">
            ${iconButtons}
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn-cancel">${t('cancel')}</button>
        <button class="btn-primary">${t('save')}</button>
      </div>
    `

    this.overlay.appendChild(modal)

    const nameInput = modal.querySelector('.workspace-name-input') as HTMLInputElement
    let selectedIcon = 'folder'
    
    const saveBtn = modal.querySelector('.btn-primary') as HTMLButtonElement
    const cancelBtn = modal.querySelector('.btn-cancel') as HTMLButtonElement
    const closeBtn = modal.querySelector('.modal-close') as HTMLButtonElement

    nameInput.focus()

    // Icon selection
    modal.querySelectorAll('.icon-option').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.icon-option').forEach(b => b.classList.remove('selected'))
        btn.classList.add('selected')
        selectedIcon = (btn as HTMLElement).dataset.icon!
      })
    })

    saveBtn.addEventListener('click', () => {
      const name = nameInput.value.trim()
      if (!name) return
      const icon = `ri-${selectedIcon}-${iconStyle}`
      const workspace: Workspace = {
        id: genId('ws'),
        name,
        icon,
        createdAt: Date.now()
      }
      this.options.onSave?.(workspace)
      this.close()
    })

    cancelBtn.addEventListener('click', () => this.close())
    closeBtn.addEventListener('click', () => this.close())
  }

  private renderManageMode(): void {
    const modal = document.createElement('div')
    modal.className = 'modal workspace-modal manage-mode'
    
    const workspaceItems = this.options.workspaces.map(ws => {
      const isCurrent = ws.id === this.options.currentId
      const icon = ws.icon?.startsWith('ri-') 
        ? `<i class="${ws.icon}"></i>` 
        : (ws.icon || '📁')
      return `
        <div class="workspace-manage-item ${isCurrent ? 'current' : ''}" data-id="${ws.id}">
          <span class="workspace-icon">${icon}</span>
          <span class="workspace-name">${ws.name}</span>
          ${isCurrent ? `<span class="current-badge">${t('workspace.current')}</span>` : ''}
          <div class="workspace-actions">
            <button class="btn-icon btn-rename" data-id="${ws.id}" title="${t('renameGroup')}">
              <i class="ri-edit-line"></i>
            </button>
            <button class="btn-icon btn-delete" data-id="${ws.id}" title="${t('delete')}" ${this.options.workspaces.length === 1 ? 'disabled' : ''}>
              <i class="ri-delete-bin-line"></i>
            </button>
          </div>
        </div>
      `
    }).join('')

    modal.innerHTML = `
      <div class="modal-header">
        <h3>${t('workspace.manageTitle')}</h3>
        <button class="modal-close"><i class="ri-close-line"></i></button>
      </div>
      <div class="modal-body">
        ${workspaceItems || `<div class="empty-state">${t('workspace.empty')}</div>`}
      </div>
      <div class="modal-footer">
        <button class="btn-cancel">${t('close')}</button>
      </div>
    `

    this.overlay.appendChild(modal)

    // Delete buttons
    modal.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!
        const ws = this.options.workspaces.find(w => w.id === id)
        if (!ws) return
        if (confirm(t('workspace.deleteConfirm').replace('{name}', ws.name))) {
          this.options.onDelete?.(id)
          this.close()
        }
      })
    })

    // Rename buttons
    modal.querySelectorAll('.btn-rename').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!
        const ws = this.options.workspaces.find(w => w.id === id)
        if (!ws) return
        this.showRenameDialog(ws)
      })
    })

    modal.querySelector('.btn-cancel')?.addEventListener('click', () => this.close())
    modal.querySelector('.modal-close')?.addEventListener('click', () => this.close())
  }

  private showRenameDialog(workspace: Workspace): void {
    const name = prompt(t('workspace.name'), workspace.name)
    if (!name || name === workspace.name) return
    const icon = prompt(t('workspace.icon') + ' (ri-xxx-line)', workspace.icon || 'ri-folder-line')
    this.options.onRename?.(workspace.id, name, icon || workspace.icon || 'ri-folder-line')
    this.close()
  }

  show(): void {
    document.body.appendChild(this.overlay)
    this.overlay.classList.add('visible')
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close()
    })
  }

  close(): void {
    this.overlay.classList.remove('visible')
    setTimeout(() => this.overlay.remove(), 200)
  }
}
