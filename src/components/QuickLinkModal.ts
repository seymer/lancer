import type { QuickLink } from '../types'
import { t } from '../i18n'
import { matchIconFromName } from '../utils/icon'
import { genId } from '../store/storage'
import { focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

export class QuickLinkModal {
  private el: HTMLElement
  private resolve: ((result: QuickLink | null) => void) | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor() {
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay quick-link-modal-overlay'
    overlay.id = 'quickLinkModalOverlay'
    overlay.innerHTML = `
      <div class="modal quick-link-modal" role="dialog" aria-modal="true" aria-labelledby="quickLinkModalTitle">
        <div class="modal-title" id="quickLinkModalTitle">${t('quickLinkAddTitle')}</div>
        <div class="form-row">
          <label class="form-label" for="quickLinkName">${t('nameLabel')}</label>
          <input class="form-input" id="quickLinkName" placeholder="${t('namePlaceholder')}" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label" for="quickLinkUrl">${t('urlLabel')}</label>
          <input class="form-input" id="quickLinkUrl" placeholder="${t('urlPlaceholder')}" autocomplete="off" type="url">
        </div>
        <div class="form-row">
          <label class="form-label" for="quickLinkIcon">${t('iconLabel')}</label>
          <input class="form-input" id="quickLinkIcon" placeholder="${t('quickLinkIconPlaceholder')}" autocomplete="off">
        </div>
        <div class="modal-footer">
          <button class="btn-cancel" id="quickLinkCancelBtn">${t('cancel')}</button>
          <button class="btn-primary" id="quickLinkSaveBtn">${t('save')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.close(null) })
    overlay.querySelector('#quickLinkCancelBtn')!.addEventListener('click', () => this.close(null))
    overlay.querySelector('#quickLinkSaveBtn')!.addEventListener('click', () => this.save())
    const nameInput = overlay.querySelector('#quickLinkName') as HTMLInputElement
    nameInput.addEventListener('input', () => {
      const name = nameInput.value.trim()
      const icon = matchIconFromName(name)
      if (icon) {
        const iconInput = overlay.querySelector('#quickLinkIcon') as HTMLInputElement
        iconInput.value = icon.replace(/^ri-/, '')
      }
    })
    return overlay
  }

  open(prefill?: Partial<QuickLink>): Promise<QuickLink | null> {
    const nameEl = this.el.querySelector('#quickLinkName') as HTMLInputElement
    const urlEl = this.el.querySelector('#quickLinkUrl') as HTMLInputElement
    const iconEl = this.el.querySelector('#quickLinkIcon') as HTMLInputElement
    nameEl.value = prefill?.name ?? ''
    urlEl.value = prefill?.url ?? ''
    iconEl.value = prefill?.icon ?? ''
    this.resolve?.(null)
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.classList.add('visible')
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close(null))
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, nameEl)
    return new Promise((resolve) => { this.resolve = resolve })
  }

  private save(): void {
    const nameEl = this.el.querySelector('#quickLinkName') as HTMLInputElement
    const urlEl = this.el.querySelector('#quickLinkUrl') as HTMLInputElement
    const iconEl = this.el.querySelector('#quickLinkIcon') as HTMLInputElement
    const name = nameEl.value.trim()
    const url = urlEl.value.trim()
    let icon = iconEl.value.trim()
    if (!icon) icon = 'link-line'
    if (!icon.startsWith('ri-')) icon = icon.includes('-') ? icon : `${icon}-line`
    if (!name) { nameEl.classList.add('shake'); setTimeout(() => nameEl.classList.remove('shake'), 400); return }
    if (!url) { urlEl.classList.add('shake'); setTimeout(() => urlEl.classList.remove('shake'), 400); return }
    const link: QuickLink = {
      id: genId(),
      name,
      url: url.startsWith('http://') || url.startsWith('https://') ? url : `https://${url}`,
      icon: icon.replace(/^ri-/, ''),
      favorite: false,
    }
    // Final safety check: only allow http(s) URLs
    if (!/^https?:\/\//i.test(link.url)) { urlEl.classList.add('shake'); setTimeout(() => urlEl.classList.remove('shake'), 400); return }
    this.close(link)
  }

  private close(result: QuickLink | null): void {
    this.el.classList.remove('visible')
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
    this.resolve?.(result)
    this.resolve = null
  }
}
