import type { Workspace } from '../types'
import { t } from '../i18n'
import { genId } from '../store/storage'
import { escHtml, escAttr } from '../utils/escHtml'
import { shouldConfirm } from '../utils/confirmPolicy'

const MAX_WIDTH = 20
const strWidth = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2E7F ? 2 : 1), 0)
const truncateToWidth = (s: string, max: number) => {
  let w = 0, i = 0
  for (const c of s) { const cw = c.charCodeAt(0) > 0x2E7F ? 2 : 1; if (w + cw > max) break; w += cw; i += c.length }
  return s.slice(0, i)
}

interface WorkspaceModalOptions {
  mode: 'create' | 'manage'
  workspaces: Workspace[]
  currentId: string
  getIconStyle?: () => 'line' | 'fill'
  onSave?: (workspace: Workspace) => void
  onDelete?: (id: string) => void
  onRename?: (id: string, name: string, icon: string) => void
  onCreateClick?: () => void
}

export class WorkspaceModal {
  private overlay: HTMLElement
  public options: WorkspaceModalOptions
  private manageModal: HTMLElement | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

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
          <input type="text" class="workspace-name-input" placeholder="${t('workspace.namePlaceholder')}" maxlength="20" />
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

    const MAX_LEN = MAX_WIDTH
    nameInput.maxLength = MAX_LEN * 2 // allow browser input, we enforce width manually
    const counter = document.createElement('div')
    counter.className = 'name-counter'
    counter.textContent = `0 / ${MAX_LEN}`
    nameInput.insertAdjacentElement('afterend', counter)

    nameInput.focus()

    // Icon selection
    modal.querySelectorAll('.icon-option').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.icon-option').forEach(b => b.classList.remove('selected'))
        btn.classList.add('selected')
        selectedIcon = (btn as HTMLElement).dataset.icon!
      })
    })

    const showNameError = () => {
      nameInput.classList.add('input-error')
      if (!counter.classList.contains('field-error')) {
        counter.classList.add('field-error')
        counter.textContent = t('workspace.nameRequired')
      }
    }
    nameInput.addEventListener('input', () => {
          const truncated = truncateToWidth(nameInput.value, MAX_LEN)
          if (truncated !== nameInput.value) {
            nameInput.value = truncated
            nameInput.classList.add('shake')
            counter.classList.add('at-limit')
            setTimeout(() => { nameInput.classList.remove('shake'); counter.classList.remove('at-limit') }, 400)
          }
          nameInput.classList.remove('input-error')
          counter.classList.remove('field-error')
          counter.textContent = `${strWidth(nameInput.value)} / ${MAX_LEN}`
        })

    saveBtn.addEventListener('click', () => {
      const name = nameInput.value.trim()
      if (!name) {
        showNameError()
        nameInput.focus()
        return
      }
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
        ? `<i class="${escAttr(ws.icon)}"></i>` 
        : escHtml(ws.icon || '📁')
      return `
        <div class="workspace-manage-item ${isCurrent ? 'current' : ''}" data-id="${escAttr(ws.id)}">
          <span class="workspace-icon">${icon}</span>
          <span class="workspace-name">${escHtml(ws.name)}</span>
          ${isCurrent ? `<span class="current-badge">${t('workspace.current')}</span>` : ''}
          <div class="workspace-actions">
            <button class="btn-icon btn-rename" data-id="${escAttr(ws.id)}" title="${t('renameGroup')}">
              <i class="ri-edit-line"></i>
            </button>
            <button class="btn-icon btn-delete" data-id="${escAttr(ws.id)}" title="${t('delete')}" ${this.options.workspaces.length === 1 ? 'disabled' : ''}>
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
        <div class="workspace-manage-toolbar">
          <button class="btn-create-workspace"><i class="ri-add-line"></i> ${t('workspace.createTitle') || 'New Workspace'}</button>
        </div>
        ${workspaceItems || `<div class="empty-state">${t('workspace.empty')}</div>`}
      </div>
      <div class="modal-footer">
        <button class="btn-cancel">${t('close')}</button>
      </div>
    `

    this.overlay.appendChild(modal)
    this.manageModal = modal

    // Delete buttons
    modal.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!
        const ws = this.options.workspaces.find(w => w.id === id)
        if (!ws) return
        this.showDeleteConfirm(ws)
      })
    })

    // Rename buttons
    modal.querySelectorAll('.btn-rename').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!
        const ws = this.options.workspaces.find(w => w.id === id)
        if (!ws) return
        this.showEditDialog(ws)
      })
    })

    // Create button
    modal.querySelector('.btn-create-workspace')?.addEventListener('click', () => {
      this.options.onCreateClick?.()
    })

    modal.querySelector('.btn-cancel')?.addEventListener('click', () => this.close())
    modal.querySelector('.modal-close')?.addEventListener('click', () => this.close())
  }

  private showEditDialog(workspace: Workspace): void {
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
    
    const iconStyle = this.options.getIconStyle?.() || 'line'
    const currentIconName = workspace.icon?.replace(`-${iconStyle}`, '').replace('ri-', '') || 'folder'
    
    const iconButtons = iconOptions.map(name => 
      `<button class="icon-option ${name === currentIconName ? 'selected' : ''}" data-icon="${name}" title="${name}">
        <i class="ri-${name}-${iconStyle}"></i>
      </button>`
    ).join('')
    
    const editModal = document.createElement('div')
    editModal.className = 'modal workspace-modal'
    editModal.innerHTML = `
      <div class="modal-header">
        <h3>${t('workspace.editTitle') || 'Edit Workspace'}</h3>
        <button class="modal-close"><i class="ri-close-line"></i></button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label>${t('workspace.name')}</label>
          <input type="text" class="workspace-name-input" value="${escAttr(workspace.name)}" maxlength="20" />
        </div>
        <div class="form-group">
          <label>${t('workspace.icon')}</label>
          <div class="icon-options">
            ${iconButtons}
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-cancel">${t('cancel')}</button>
        <button class="btn btn-primary">${t('save')}</button>
      </div>
    `
    
    const editOverlay = document.createElement('div')
    editOverlay.className = 'modal-overlay'
    editOverlay.appendChild(editModal)
    document.body.appendChild(editOverlay)
    editOverlay.classList.add('visible')
    
    const nameInput = editModal.querySelector('.workspace-name-input') as HTMLInputElement
    let selectedIcon = currentIconName

    const MAX_LEN = MAX_WIDTH
    nameInput.maxLength = MAX_LEN * 2
    const counter = document.createElement('div')
    counter.className = 'name-counter'
    counter.textContent = `${strWidth(nameInput.value)} / ${MAX_LEN}`
    nameInput.insertAdjacentElement('afterend', counter)

    nameInput.focus()
    nameInput.select()
    
    editModal.querySelectorAll('.icon-option').forEach(btn => {
      btn.addEventListener('click', () => {
        editModal.querySelectorAll('.icon-option').forEach(b => b.classList.remove('selected'))
        btn.classList.add('selected')
        selectedIcon = (btn as HTMLElement).dataset.icon!
      })
    })
    
    const saveBtn = editModal.querySelector('.btn-primary') as HTMLButtonElement
    const cancelBtn = editModal.querySelector('.btn-cancel') as HTMLButtonElement
    const closeBtn = editModal.querySelector('.modal-close') as HTMLButtonElement
    
    const closeEditModal = () => {
      editOverlay.classList.remove('visible')
      setTimeout(() => editOverlay.remove(), 200)
    }
    
    const showNameError = () => {
      nameInput.classList.add('input-error')
      if (!counter.classList.contains('field-error')) {
        counter.classList.add('field-error')
        counter.textContent = t('workspace.nameRequired')
      }
    }
    nameInput.addEventListener('input', () => {
          const truncated = truncateToWidth(nameInput.value, MAX_LEN)
          if (truncated !== nameInput.value) {
            nameInput.value = truncated
            nameInput.classList.add('shake')
            counter.classList.add('at-limit')
            setTimeout(() => { nameInput.classList.remove('shake'); counter.classList.remove('at-limit') }, 400)
          }
          nameInput.classList.remove('input-error')
          counter.classList.remove('field-error')
          counter.textContent = `${strWidth(nameInput.value)} / ${MAX_LEN}`
        })

    saveBtn.addEventListener('click', () => {
      const name = nameInput.value.trim()
      if (!name) {
        showNameError()
        nameInput.focus()
        return
      }
      const icon = `ri-${selectedIcon}-${iconStyle}`
      this.options.onRename?.(workspace.id, name, icon)
      closeEditModal()
    })
    
    cancelBtn.addEventListener('click', closeEditModal)
    closeBtn.addEventListener('click', closeEditModal)
    editOverlay.addEventListener('click', (e) => {
      if (e.target === editOverlay) closeEditModal()
    })
  }

  private showDeleteConfirm(workspace: Workspace): void {
    if (!shouldConfirm(true)) {
      this.options.onDelete?.(workspace.id)
      return
    }
    const confirmModal = document.createElement('div')
    confirmModal.className = 'modal confirm-modal'
    confirmModal.innerHTML = `
      <div class="modal-header">
        <h3>${t('delete')}</h3>
        <button class="modal-close"><i class="ri-close-line"></i></button>
      </div>
      <div class="modal-body">
        <p>${t('workspace.deleteConfirm').replace('{name}', `<strong>${escHtml(workspace.name)}</strong>`)}</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-cancel">${t('cancel')}</button>
        <button class="btn btn-delete">${t('delete')}</button>
      </div>
    `
    
    const confirmOverlay = document.createElement('div')
    confirmOverlay.className = 'modal-overlay'
    confirmOverlay.appendChild(confirmModal)
    document.body.appendChild(confirmOverlay)
    confirmOverlay.classList.add('visible')
    
    const deleteBtn = confirmModal.querySelector('.btn-delete') as HTMLButtonElement
    const cancelBtn = confirmModal.querySelector('.btn-cancel') as HTMLButtonElement
    const closeBtn = confirmModal.querySelector('.modal-close') as HTMLButtonElement
    
    const closeConfirmModal = () => {
      confirmOverlay.classList.remove('visible')
      setTimeout(() => confirmOverlay.remove(), 200)
    }
    
    deleteBtn.addEventListener('click', () => {
      this.options.onDelete?.(workspace.id)
      closeConfirmModal()
    })
    
    cancelBtn.addEventListener('click', closeConfirmModal)
    closeBtn.addEventListener('click', closeConfirmModal)
    confirmOverlay.addEventListener('click', (e) => {
      if (e.target === confirmOverlay) closeConfirmModal()
    })
  }

  show(): void {
    document.body.appendChild(this.overlay)
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.overlay.classList.add('visible')
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown)
    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.overlay.classList.contains('visible')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        this.close()
      }
    }
    document.addEventListener('keydown', this.onKeyDown)
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close()
    })
  }

  refreshManageList(): void {
    if (this.options.mode !== 'manage' || !this.manageModal) return
    
    const workspaceItems = this.options.workspaces.map(ws => {
      const isCurrent = ws.id === this.options.currentId
      const icon = ws.icon?.startsWith('ri-') 
        ? `<i class="${escAttr(ws.icon)}"></i>` 
        : escHtml(ws.icon || '📁')
      return `
        <div class="workspace-manage-item ${isCurrent ? 'current' : ''}" data-id="${escAttr(ws.id)}">
          <span class="workspace-icon">${icon}</span>
          <span class="workspace-name">${escHtml(ws.name)}</span>
          ${isCurrent ? `<span class="current-badge">${t('workspace.current')}</span>` : ''}
          <div class="workspace-actions">
            <button class="btn-icon btn-rename" data-id="${escAttr(ws.id)}" title="${t('renameGroup')}">
              <i class="ri-edit-line"></i>
            </button>
            <button class="btn-icon btn-delete" data-id="${escAttr(ws.id)}" title="${t('delete')}" ${this.options.workspaces.length === 1 ? 'disabled' : ''}>
              <i class="ri-delete-bin-line"></i>
            </button>
          </div>
        </div>
      `
    }).join('')
    
    const body = this.manageModal.querySelector('.modal-body')
    if (body) {
      body.innerHTML = workspaceItems || `<div class="empty-state">${t('workspace.empty')}</div>`
    }
    
    // Re-attach event listeners
    this.manageModal.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!
        const ws = this.options.workspaces.find(w => w.id === id)
        if (!ws) return
        this.showDeleteConfirm(ws)
      })
    })

    this.manageModal.querySelectorAll('.btn-rename').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id!
        const ws = this.options.workspaces.find(w => w.id === id)
        if (!ws) return
        this.showEditDialog(ws)
      })
    })

    // Create button
    this.manageModal.querySelector('.btn-create-workspace')?.addEventListener('click', () => {
      this.options.onCreateClick?.()
    })
  }

  close(): void {
    this.overlay.classList.remove('visible')
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown)
      this.onKeyDown = null
    }
    this.previouslyFocused?.focus()
    this.previouslyFocused = null
    setTimeout(() => this.overlay.remove(), 200)
  }
}
