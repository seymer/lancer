import { t } from '../i18n'
import { genId } from '../store/storage'
import type { CountdownItem } from '../types'

export interface CountdownModalOptions {
  onSave: (item: CountdownItem) => void
}

export class CountdownModal {
  private el: HTMLElement
  private options: CountdownModalOptions
  private editingItem: CountdownItem | null = null

  constructor(options: CountdownModalOptions) {
    this.options = options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'

    overlay.innerHTML = `
      <div class="modal-box countdown-modal-box" style="max-width: 560px;">
        <div class="modal-header">
          <h3 id="cdModalTitle">${t('countdownAdd')}</h3>
          <button type="button" class="modal-close" id="cdModalClose">
            <i class="ri-close-line"></i>
          </button>
        </div>
        <div class="modal-body">
          <div class="countdown-modal-form-grid">
            <div class="form-group">
              <label>${t('countdownName')}</label>
              <input type="text" id="cdNameInput" class="form-input" placeholder="${t('countdownNamePlaceholder')}" required />
            </div>
            <div class="form-group">
              <label>${t('countdownDate')}</label>
              <input type="date" id="cdDateInput" class="form-input" required />
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" id="cdModalCancel">${t('cancel')}</button>
          <button type="button" class="btn btn-primary" id="cdModalSave">${t('save')}</button>
        </div>
      </div>
    `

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

    this.el.classList.add('visible')
    setTimeout(() => nameInput.focus(), 100)
  }

  close(): void {
    this.el.classList.remove('visible')
    this.editingItem = null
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
