import { t } from '../i18n'
import { focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

export class GroupModal {
  private el: HTMLElement
  private resolve: ((name: string | null) => void) | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor() {
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay group-modal-overlay'
    overlay.id = 'groupModalOverlay'
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="groupModalTitle">
        <div class="modal-title" id="groupModalTitle">${t('newGroup')}</div>
        <div class="form-row">
          <label class="form-label" for="groupNameInput">${t('groupName')}</label>
          <input class="form-input" id="groupNameInput" placeholder="${t('groupNamePlaceholder')}" autocomplete="off"
            aria-invalid="false" aria-describedby="groupModalError">
          <span class="form-error" id="groupModalError" role="alert" hidden></span>
        </div>
        <div class="modal-footer">
          <button class="btn-cancel" id="groupModalCancelBtn">${t('cancel')}</button>
          <button class="btn-primary" id="groupModalOkBtn">${t('ok')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.close(null)
    })
    overlay.querySelector('#groupModalCancelBtn')!.addEventListener('click', () => this.close(null))
    overlay.querySelector('#groupModalOkBtn')!.addEventListener('click', () => this.save())
    overlay.querySelector('#groupNameInput')!.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent).key === 'Enter') this.save()
    })
    overlay.querySelector('#groupNameInput')!.addEventListener('input', (e) => {
      const field = e.currentTarget as HTMLInputElement
      field.setAttribute('aria-invalid', 'false')
      overlay.querySelector<HTMLElement>('#groupModalError')!.hidden = true
    })
    return overlay
  }

  open(mode: 'add' | 'rename', currentName = ''): Promise<string | null> {
    const title = this.el.querySelector<HTMLElement>('#groupModalTitle')!
    const input = this.el.querySelector<HTMLInputElement>('#groupNameInput')!
    const error = this.el.querySelector<HTMLElement>('#groupModalError')!
    title.textContent = mode === 'add' ? t('newGroup') : t('renameGroupTitle')
    input.value = currentName
    input.setAttribute('aria-invalid', 'false')
    error.textContent = ''
    error.hidden = true
    this.resolve?.(null)
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.classList.add('visible')
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close(null))
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, input)
    requestAnimationFrame(() => input.select())
    return new Promise(resolve => { this.resolve = resolve })
  }

  private save(): void {
    const input = this.el.querySelector<HTMLInputElement>('#groupNameInput')!
    const error = this.el.querySelector<HTMLElement>('#groupModalError')!
    const name = input.value.trim()
    if (!name) {
      input.classList.add('shake')
      input.setAttribute('aria-invalid', 'true')
      error.textContent = t('validationNameRequired')
      error.hidden = false
      input.focus()
      setTimeout(() => input.classList.remove('shake'), 400)
      return
    }
    this.close(name)
  }

  private close(name: string | null): void {
    this.el.classList.remove('visible')
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
    this.resolve?.(name)
    this.resolve = null
  }
}
