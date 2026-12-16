import { t } from '../i18n'
import { shouldConfirm } from '../utils/confirmPolicy'
import { focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  /** Irreversible / bulk operations still confirm under the "essential" policy. */
  essential?: boolean
}

export class ConfirmModal {
  private el: HTMLElement
  private resolve: ((ok: boolean) => void) | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor() {
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay confirm-modal-overlay'
    overlay.id = 'confirmModalOverlay'
    overlay.innerHTML = `
      <div class="modal confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirmModalTitle" aria-describedby="confirmModalMsg">
        <div class="confirm-modal-title" id="confirmModalTitle">${t('confirm')}</div>
        <p class="confirm-modal-msg" id="confirmModalMsg"></p>
        <div class="modal-footer">
          <button class="btn-cancel" id="confirmCancelBtn">${t('cancel')}</button>
          <button class="btn-primary btn-danger" id="confirmOkBtn">${t('ok')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.close(false)
    })
    overlay.querySelector('#confirmCancelBtn')!.addEventListener('click', () => this.close(false))
    overlay.querySelector('#confirmOkBtn')!.addEventListener('click', () => this.close(true))
    return overlay
  }

  open(options: ConfirmOptions): Promise<boolean> {
    if (!shouldConfirm(options.essential === true)) return Promise.resolve(true)
    const title = this.el.querySelector<HTMLElement>('#confirmModalTitle')!
    const msg = this.el.querySelector<HTMLElement>('#confirmModalMsg')!
    const okBtn = this.el.querySelector<HTMLButtonElement>('#confirmOkBtn')!
    title.textContent = options.title ?? t('confirm')
    msg.textContent = options.message
    okBtn.textContent = options.confirmText ?? t('ok')
    this.el.querySelector('#confirmCancelBtn')!.textContent = options.cancelText ?? t('cancel')
    okBtn.classList.toggle('btn-danger', options.danger === true)
    this.resolve?.(false)
    this.previouslyFocused = document.activeElement as HTMLElement | null
    // Dialogs opened later (for example the widget workbench) are appended to
    // <body> after this overlay. Re-append it so it stays the last visible
    // dialog in DOM order and the focus trap treats it as topmost instead of
    // marking it inert behind the dialog that opened it.
    document.body.appendChild(this.el)
    this.el.classList.add('visible')

    // Focus the safe default (Cancel); Escape cancels only for the topmost dialog.
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close(false))
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, this.el.querySelector<HTMLButtonElement>('#confirmCancelBtn'))
    return new Promise(resolve => { this.resolve = resolve })
  }

  private close(ok: boolean): void {
    this.el.classList.remove('visible')
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
    this.resolve?.(ok)
    this.resolve = null
  }
}
