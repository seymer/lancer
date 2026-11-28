import type { Workspace } from '../types'
import { t } from '../i18n'
import { genId } from '../store/storage'
import { escHtml, escAttr } from '../utils/escHtml'
import { shouldConfirm } from '../utils/confirmPolicy'
import { escAttr as escapeAttr } from '../utils/escHtml'
import { DialogFocusScope, focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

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
  private editOverlay: HTMLElement | null = null
  private editScope: DialogFocusScope | null = null
  private confirmOverlay: HTMLElement | null = null
  private confirmScope: DialogFocusScope | null = null

  constructor(options: WorkspaceModalOptions) {
    this.options = options
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.render()
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay && this.overlay.classList.contains('visible')) this.close()
    })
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
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-labelledby', 'workspaceCreateTitle')

    const iconStyle = this.options.getIconStyle?.() || 'line'
    const iconButtons = iconOptions.map(name => 
      `<button type="button" class="icon-option" data-icon="${name}" title="${name}" aria-label="${name}" aria-pressed="false">
        <i class="ri-${name}-${iconStyle}" aria-hidden="true"></i>
      </button>`
    ).join('')
    
    modal.innerHTML = `
      <div class="modal-header">
        <h3 id="workspaceCreateTitle">${t('workspace.createTitle')}</h3>
        <button type="button" class="modal-close" aria-label="${escapeAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label for="workspaceCreateName">${t('workspace.name')}</label>
          <input type="text" id="workspaceCreateName" class="workspace-name-input" placeholder="${t('workspace.namePlaceholder')}" maxlength="20"
            aria-invalid="false" aria-describedby="workspaceCreateNameError" />
          <span class="form-error" id="workspaceCreateNameError" role="alert" hidden></span>
        </div>
        <div class="form-group">
          <label>${t('workspace.icon')}</label>
          <div class="icon-options">
            ${iconButtons}
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-cancel">${t('cancel')}</button>
        <button type="button" class="btn-primary">${t('save')}</button>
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

    // Icon selection
    modal.querySelectorAll<HTMLButtonElement>('.icon-option').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll<HTMLButtonElement>('.icon-option').forEach(b => {
          const active = b === btn
          b.classList.toggle('selected', active)
          b.setAttribute('aria-pressed', String(active))
        })
        selectedIcon = btn.dataset.icon!
      })
    })

    const showNameError = () => {
      const error = document.getElementById(`${nameInput.id}Error`)!
      nameInput.classList.add('input-error')
      nameInput.setAttribute('aria-invalid', 'true')
      error.textContent = t('workspace.nameRequired')
      error.hidden = false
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
          nameInput.setAttribute('aria-invalid', 'false')
          document.getElementById(`${nameInput.id}Error`)!.hidden = true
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
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-labelledby', 'workspaceManageTitle')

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
            <button type="button" class="btn-icon btn-rename" data-id="${escAttr(ws.id)}" title="${escapeAttr(t('renameGroup'))}" aria-label="${escapeAttr(`${t('renameGroup')}: ${ws.name}`)}">
              <i class="ri-edit-line" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn-icon btn-delete" data-id="${escAttr(ws.id)}" title="${escapeAttr(t('delete'))}" aria-label="${escapeAttr(`${t('delete')}: ${ws.name}`)}" ${this.options.workspaces.length === 1 ? 'disabled' : ''}>
              <i class="ri-delete-bin-line" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      `
    }).join('')

    modal.innerHTML = `
      <div class="modal-header">
        <h3 id="workspaceManageTitle">${t('workspace.manageTitle')}</h3>
        <button type="button" class="modal-close" aria-label="${escapeAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
      </div>
      <div class="modal-body">
        <div class="workspace-manage-toolbar">
          <button type="button" class="btn-create-workspace"><i class="ri-add-line" aria-hidden="true"></i> ${t('workspace.createTitle') || 'New Workspace'}</button>
        </div>
        ${workspaceItems || `<div class="empty-state">${t('workspace.empty')}</div>`}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-cancel">${t('close')}</button>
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
    this.closeEditOverlay()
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
      `<button type="button" class="icon-option ${name === currentIconName ? 'selected' : ''}" data-icon="${name}" title="${name}"
        aria-label="${name}" aria-pressed="${name === currentIconName}">
        <i class="ri-${name}-${iconStyle}" aria-hidden="true"></i>
      </button>`
    ).join('')
    
    const editModal = document.createElement('div')
    editModal.className = 'modal workspace-modal'
    editModal.setAttribute('role', 'dialog')
    editModal.setAttribute('aria-modal', 'true')
    editModal.setAttribute('aria-labelledby', 'workspaceEditTitle')
    editModal.innerHTML = `
      <div class="modal-header">
        <h3 id="workspaceEditTitle">${t('workspace.editTitle') || 'Edit Workspace'}</h3>
        <button type="button" class="modal-close" aria-label="${escapeAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label for="workspaceEditName">${t('workspace.name')}</label>
          <input type="text" id="workspaceEditName" class="workspace-name-input" value="${escAttr(workspace.name)}" maxlength="20"
            aria-invalid="false" aria-describedby="workspaceEditNameError" />
          <span class="form-error" id="workspaceEditNameError" role="alert" hidden></span>
        </div>
        <div class="form-group">
          <label>${t('workspace.icon')}</label>
          <div class="icon-options">
            ${iconButtons}
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-cancel">${t('cancel')}</button>
        <button type="button" class="btn btn-primary">${t('save')}</button>
      </div>
    `

    const editOverlay = document.createElement('div')
    editOverlay.className = 'modal-overlay'
    editOverlay.appendChild(editModal)
    document.body.appendChild(editOverlay)
    editOverlay.classList.add('visible')
    this.editOverlay = editOverlay

    const nameInput = editModal.querySelector('.workspace-name-input') as HTMLInputElement
    let selectedIcon = currentIconName

    const MAX_LEN = MAX_WIDTH
    nameInput.maxLength = MAX_LEN * 2
    const counter = document.createElement('div')
    counter.className = 'name-counter'
    counter.textContent = `${strWidth(nameInput.value)} / ${MAX_LEN}`
    nameInput.insertAdjacentElement('afterend', counter)

    this.editScope = new DialogFocusScope(editModal, () => this.closeEditOverlay(), () => nameInput)
    this.editScope.activate()
    requestAnimationFrame(() => nameInput.select())

    editModal.querySelectorAll<HTMLButtonElement>('.icon-option').forEach(btn => {
      btn.addEventListener('click', () => {
        editModal.querySelectorAll<HTMLButtonElement>('.icon-option').forEach(b => {
          const active = b === btn
          b.classList.toggle('selected', active)
          b.setAttribute('aria-pressed', String(active))
        })
        selectedIcon = btn.dataset.icon!
      })
    })
    
    const saveBtn = editModal.querySelector('.btn-primary') as HTMLButtonElement
    const cancelBtn = editModal.querySelector('.btn-cancel') as HTMLButtonElement
    const closeBtn = editModal.querySelector('.modal-close') as HTMLButtonElement
    
    const closeEditModal = () => this.closeEditOverlay()
    
    const showNameError = () => {
      const error = document.getElementById(`${nameInput.id}Error`)!
      nameInput.classList.add('input-error')
      nameInput.setAttribute('aria-invalid', 'true')
      error.textContent = t('workspace.nameRequired')
      error.hidden = false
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
          nameInput.setAttribute('aria-invalid', 'false')
          document.getElementById(`${nameInput.id}Error`)!.hidden = true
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
      this.focusManageAction('btn-rename', workspace.id)
    })
    
    cancelBtn.addEventListener('click', closeEditModal)
    closeBtn.addEventListener('click', closeEditModal)
    editOverlay.addEventListener('click', (e) => {
      if (e.target === editOverlay) closeEditModal()
    })
  }

  private showDeleteConfirm(workspace: Workspace): void {
    this.closeConfirmOverlay()
    if (!shouldConfirm(true)) {
      this.options.onDelete?.(workspace.id)
      this.focusManageAction('btn-create-workspace')
      return
    }
    const confirmModal = document.createElement('div')
    confirmModal.className = 'modal confirm-modal'
    confirmModal.setAttribute('role', 'dialog')
    confirmModal.setAttribute('aria-modal', 'true')
    confirmModal.setAttribute('aria-labelledby', 'workspaceDeleteTitle')
    confirmModal.setAttribute('aria-describedby', 'workspaceDeleteDesc')
    confirmModal.innerHTML = `
      <div class="modal-header">
        <h3 id="workspaceDeleteTitle">${t('delete')}</h3>
        <button type="button" class="modal-close" aria-label="${escapeAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
      </div>
      <div class="modal-body">
        <p id="workspaceDeleteDesc">${t('workspace.deleteConfirm').replace('{name}', `<strong>${escHtml(workspace.name)}</strong>`)}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-cancel">${t('cancel')}</button>
        <button type="button" class="btn btn-delete">${t('delete')}</button>
      </div>
    `
    
    const confirmOverlay = document.createElement('div')
    confirmOverlay.className = 'modal-overlay'
    confirmOverlay.appendChild(confirmModal)
    document.body.appendChild(confirmOverlay)
    confirmOverlay.classList.add('visible')
    this.confirmOverlay = confirmOverlay

    const deleteBtn = confirmModal.querySelector('.btn-delete') as HTMLButtonElement
    const cancelBtn = confirmModal.querySelector('.btn-cancel') as HTMLButtonElement
    const closeBtn = confirmModal.querySelector('.modal-close') as HTMLButtonElement

    this.confirmScope = new DialogFocusScope(confirmModal, () => this.closeConfirmOverlay(), () => cancelBtn)
    this.confirmScope.activate()

    const closeConfirmModal = () => this.closeConfirmOverlay()
    
    deleteBtn.addEventListener('click', () => {
      this.options.onDelete?.(workspace.id)
      closeConfirmModal()
      this.focusManageAction('btn-create-workspace')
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
    const dialog = this.overlay.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close())
    document.addEventListener('keydown', this.onKeyDown, true)
    const preferred = this.options.mode === 'create'
      ? this.overlay.querySelector<HTMLElement>('#workspaceCreateName')
      : this.overlay.querySelector<HTMLElement>('.btn-create-workspace')
    focusDialog(dialog, preferred)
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
            <button type="button" class="btn-icon btn-rename" data-id="${escAttr(ws.id)}" title="${escapeAttr(t('renameGroup'))}" aria-label="${escapeAttr(`${t('renameGroup')}: ${ws.name}`)}">
              <i class="ri-edit-line" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn-icon btn-delete" data-id="${escAttr(ws.id)}" title="${escapeAttr(t('delete'))}" aria-label="${escapeAttr(`${t('delete')}: ${ws.name}`)}" ${this.options.workspaces.length === 1 ? 'disabled' : ''}>
              <i class="ri-delete-bin-line" aria-hidden="true"></i>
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
    this.closeNestedDialogs()
    this.overlay.classList.remove('visible')
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
    this.overlay.remove()
  }

  /** Restore focus to the refreshed manage row (or a stable toolbar target). */
  private focusManageAction(className: string, id?: string): void {
    requestAnimationFrame(() => {
      const target = Array.from(this.manageModal?.querySelectorAll<HTMLElement>(`.${className}`) ?? [])
        .find(el => !id || el.dataset.id === id)
      if (target && !target.hasAttribute('disabled')) target.focus()
    })
  }

  private closeNestedDialogs(): void {
    this.closeEditOverlay()
    this.closeConfirmOverlay()
  }

  private closeEditOverlay(): void {
    this.editScope?.deactivate()
    this.editScope = null
    this.editOverlay?.remove()
    this.editOverlay = null
  }

  private closeConfirmOverlay(): void {
    this.confirmScope?.deactivate()
    this.confirmScope = null
    this.confirmOverlay?.remove()
    this.confirmOverlay = null
  }
}
