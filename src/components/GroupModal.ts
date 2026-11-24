import { t } from '../i18n'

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
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-title" id="groupModalTitle">${t('newGroup')}</div>
        <div class="form-row">
          <label class="form-label" for="groupNameInput">${t('groupName')}</label>
          <input class="form-input" id="groupNameInput" placeholder="${t('groupNamePlaceholder')}" autocomplete="off">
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
      const ke = e as KeyboardEvent
      if (ke.key === 'Enter') this.save()
      if (ke.key === 'Escape') this.close(null)
    })
    return overlay
  }

  open(mode: 'add' | 'rename', currentName = ''): Promise<string | null> {
    const title = this.el.querySelector<HTMLElement>('#groupModalTitle')!
    const input = this.el.querySelector<HTMLInputElement>('#groupNameInput')!
    title.textContent = mode === 'add' ? t('newGroup') : t('renameGroupTitle')
    input.value = currentName
    this.resolve?.(null)
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.classList.add('visible')
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown)
    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.el.classList.contains('visible')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        this.close(null)
      }
    }
    document.addEventListener('keydown', this.onKeyDown)
    setTimeout(() => {
      input.focus()
      input.select()
    }, 80)
    return new Promise(resolve => { this.resolve = resolve })
  }

  private save(): void {
    const input = this.el.querySelector<HTMLInputElement>('#groupNameInput')!
    const name = input.value.trim()
    if (!name) {
      input.classList.add('shake')
      setTimeout(() => input.classList.remove('shake'), 400)
      return
    }
    this.close(name)
  }

  private close(name: string | null): void {
    this.el.classList.remove('visible')
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown)
      this.onKeyDown = null
    }
    this.previouslyFocused?.focus()
    this.previouslyFocused = null
    this.resolve?.(name)
    this.resolve = null
  }
}
