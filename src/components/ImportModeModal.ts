import { t } from '../i18n'

export type ImportMode = 'overwrite' | 'merge'

export class ImportModeModal {
  private el: HTMLElement
  private resolve: ((mode: ImportMode | null) => void) | null = null

  constructor() {
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay import-mode-modal-overlay'
    overlay.id = 'importModeModalOverlay'
    overlay.innerHTML = `
      <div class="modal import-mode-modal" role="dialog" aria-modal="true">
        <div class="modal-title">${t('importData')}</div>
        <p class="import-mode-desc">${t('importPrompt')}</p>
        <div class="import-mode-options">
          <button type="button" class="import-mode-btn" data-mode="overwrite">
            <span class="import-mode-btn-title">${t('overwrite')}</span>
            <span class="import-mode-btn-desc">${t('overwriteDesc')}</span>
          </button>
          <button type="button" class="import-mode-btn" data-mode="merge">
            <span class="import-mode-btn-title">${t('merge')}</span>
            <span class="import-mode-btn-desc">${t('mergeDesc')}</span>
          </button>
        </div>
        <div class="modal-footer">
          <button class="btn-cancel" id="importModeCancelBtn">${t('cancel')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.close(null)
    })
    overlay.querySelector('#importModeCancelBtn')!.addEventListener('click', () => this.close(null))
    overlay.querySelectorAll<HTMLButtonElement>('.import-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode as ImportMode
        this.close(mode)
      })
    })
    return overlay
  }

  open(): Promise<ImportMode | null> {
    this.resolve?.(null)
    this.el.classList.add('visible')
    return new Promise(resolve => { this.resolve = resolve })
  }

  private close(mode: ImportMode | null): void {
    this.el.classList.remove('visible')
    this.resolve?.(mode)
    this.resolve = null
  }
}
