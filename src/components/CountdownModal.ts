import { t } from '../i18n'
import { genId } from '../store/storage'
import type { CountdownItem } from '../types'
import { escAttr } from '../utils/escHtml'
import { focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

export interface CountdownModalOptions {
  onSave: (item: CountdownItem) => void
}

export class CountdownModal {
  private el: HTMLElement
  private options: CountdownModalOptions
  private editingItem: CountdownItem | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor(options: CountdownModalOptions) {
    this.options = options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'

    overlay.innerHTML = `
      <div class="modal-box countdown-modal-box" role="dialog" aria-modal="true" aria-labelledby="cdModalTitle" style="width: 480px;">
        <div class="modal-header">
          <h3 id="cdModalTitle">${t('countdownAdd')}</h3>
          <button type="button" class="modal-close" id="cdModalClose" aria-label="${escAttr(t('close'))}">
            <i class="ri-close-line" aria-hidden="true"></i>
          </button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label for="cdNameInput">${t('countdownName')}</label>
            <input type="text" id="cdNameInput" class="form-input" placeholder="${t('countdownNamePlaceholder')}" aria-describedby="cdNameHint" required />
            <small class="form-hint" id="cdNameHint"></small>
          </div>
          <div class="form-group">
            <label for="cdDateInput">${t('countdownDate')}</label>
            <input type="date" id="cdDateInput" class="form-input" required />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" id="cdModalCancel">${t('cancel')}</button>
          <button type="button" class="btn btn-primary" id="cdModalSave">${t('save')}</button>
        </div>
      </div>
    `

    const nameInput = overlay.querySelector<HTMLInputElement>('#cdNameInput')!
    const nameHint = overlay.querySelector<HTMLElement>('#cdNameHint')!

    nameInput.addEventListener('input', () => {
      const len = nameInput.value.length
      if (len > 10) {
        nameHint.innerHTML = `<i class="ri-alert-line"></i> ${t('countdownNameTooLong')}`
        nameHint.style.color = 'var(--warning)'
      } else if (len > 0) {
        nameHint.textContent = t('countdownNameHint')
        nameHint.style.color = 'var(--text3)'
      } else {
        nameHint.textContent = ''
      }
    })

    overlay.querySelector('#cdModalClose')!.addEventListener('click', () => this.close())
    overlay.querySelector('#cdModalCancel')!.addEventListener('click', () => this.close())
    overlay.querySelector('#cdModalSave')!.addEventListener('click', () => this.save())
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close()
    })

    return overlay
  }

  open(item?: CountdownItem): void {
    this.editingItem = item || null
    
    const title = this.el.querySelector('#cdModalTitle')!
    const nameInput = this.el.querySelector<HTMLInputElement>('#cdNameInput')!
    const dateInput = this.el.querySelector<HTMLInputElement>('#cdDateInput')!

    if (item) {
      title.textContent = t('countdownEdit')
      nameInput.value = item.name
      dateInput.value = item.date
    } else {
      title.textContent = t('countdownAdd')
      nameInput.value = ''
      dateInput.value = ''
    }

    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.classList.add('visible')
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close())
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, nameInput)
  }

  close(): void {
    this.el.classList.remove('visible')
    this.editingItem = null
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
  }

  private save(): void {
    const nameInput = this.el.querySelector<HTMLInputElement>('#cdNameInput')!
    const dateInput = this.el.querySelector<HTMLInputElement>('#cdDateInput')!

    const name = nameInput.value.trim()
    const date = dateInput.value

    if (!name || !date) {
      if (!name) nameInput.focus()
      else dateInput.focus()
      return
    }

    const item: CountdownItem = {
      id: this.editingItem?.id || genId('cd'),
      name,
      date,
    }

    this.options.onSave(item)
    this.close()
  }
}
