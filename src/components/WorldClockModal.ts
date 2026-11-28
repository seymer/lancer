import { t, getTranslatedCity } from '../i18n'
import { escAttr, escHtml } from '../utils/escHtml'
import { genId } from '../store/storage'
import type { TimezoneConfig } from '../types'
import { showUndoToast } from '../utils/toast'
import { focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

export interface WorldClockModalOptions {
  getClocks: () => TimezoneConfig[]
  onReorder: (clocks: TimezoneConfig[]) => void | Promise<void>
  onDelete: (id: string) => void | Promise<void>
  onRestore: (clock: TimezoneConfig, index: number) => void | Promise<void>
  onAdd: (config: TimezoneConfig) => void | Promise<void>
}

/** Compute the offset for the current date so DST is reflected correctly. */
function getDynamicOffset(timezone: string): string {
  try {
    const str = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    }).format(new Date())
    const match = str.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/)
    if (!match) return 'UTC'
    const [, sign, hourRaw, minute] = match
    const hour = parseInt(hourRaw, 10)
    return `UTC${sign}${hour}${minute && minute !== '00' ? `:${minute}` : ''}`
  } catch {
    return 'UTC'
  }
}

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format()
    return true
  } catch {
    return false
  }
}

/**
 * Management surface for the world-clock list. Adding a city deliberately
 * lives in CityPickerModal; this dialog only handles the saved list, like
 * Apple's Edit mode for World Clock / Weather.
 */
export class WorldClockModal {
  private el: HTMLElement
  private options: WorldClockModalOptions
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor(options: WorldClockModalOptions) {
    this.options = options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'

    overlay.innerHTML = `
      <div class="modal-box world-clock-manage-modal" role="dialog" aria-modal="true" aria-labelledby="wcManageTitle">
        <div class="modal-header">
          <h3 id="wcManageTitle">${t('worldClockManage')}</h3>
          <button type="button" class="modal-close" id="wcManageClose" aria-label="${escAttr(t('close'))}">
            <i class="ri-close-line" aria-hidden="true"></i>
          </button>
        </div>
        <div class="modal-body">
          <h4 class="wc-manage-heading">${t('worldClockDisplayOrder')}</h4>
          <div class="wc-manage-list" id="wcManageList"></div>

          <form class="wc-custom-form" id="wcCustomForm">
            <button type="button" class="wc-custom-toggle" id="wcCustomToggle" aria-expanded="false">
              <i class="ri-add-line" aria-hidden="true"></i> ${t('worldClockCustomTimezone')}
            </button>
            <div class="wc-custom-fields" id="wcCustomFields" hidden>
              <input type="text" id="wcCustomLabel" aria-label="${escAttr(t('worldClockCity'))}" placeholder="${escAttr(t('worldClockCustomLabel'))}" />
              <input type="text" id="wcCustomTimezone" aria-label="${escAttr(t('worldClockTimezone'))}" placeholder="${escAttr(t('worldClockTimezonePlaceholder'))}" />
              <div class="wc-custom-actions">
                <button type="submit" class="btn btn-primary wc-custom-submit">${t('worldClockAdd')}</button>
                <span class="wc-custom-error" id="wcCustomError" role="alert"></span>
              </div>
            </div>
          </form>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-primary" id="wcManageDone">${t('close')}</button>
        </div>
      </div>
    `

    overlay.querySelector('#wcManageClose')!.addEventListener('click', () => this.close())
    overlay.querySelector('#wcManageDone')!.addEventListener('click', () => this.close())
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close()
    })

    const list = overlay.querySelector<HTMLElement>('#wcManageList')!
    list.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('.wc-manage-btn')
      if (!button || button.disabled) return
      const clocks = this.options.getClocks()
      const index = Number(button.dataset.index)
      const clock = clocks[index]
      if (!Number.isInteger(index) || !clock) return

      if (button.dataset.action === 'remove') {
        void this.options.onDelete(clock.id)
        showUndoToast(`${getTranslatedCity(clock.label) || clock.timezone} ${t('delete')} ✓`, () => {
          void this.options.onRestore(clock, index)
        })
        this.render()
        const remaining = this.el.querySelectorAll<HTMLButtonElement>('.wc-manage-remove')
        if (remaining.length) remaining[Math.min(index, remaining.length - 1)].focus()
        else overlay.querySelector<HTMLButtonElement>('#wcCustomToggle')?.focus()
        return
      }

      const to = index + (button.dataset.action === 'up' ? -1 : 1)
      if (to < 0 || to >= clocks.length) return
      const reordered = [...clocks]
      const [moved] = reordered.splice(index, 1)
      reordered.splice(to, 0, moved)
      void this.options.onReorder(reordered)
      this.render()
      const buttons = this.el.querySelectorAll<HTMLButtonElement>(`.wc-manage-btn[data-action="${button.dataset.action}"]`)
      buttons[to]?.focus()
    })

    const toggle = overlay.querySelector<HTMLButtonElement>('#wcCustomToggle')!
    const fields = overlay.querySelector<HTMLElement>('#wcCustomFields')!
    toggle.addEventListener('click', () => {
      const open = fields.hidden
      fields.hidden = !open
      toggle.setAttribute('aria-expanded', String(open))
      if (open) overlay.querySelector<HTMLInputElement>('#wcCustomLabel')?.focus()
    })

    const form = overlay.querySelector<HTMLFormElement>('#wcCustomForm')!
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      this.addCustomClock()
    })

    return overlay
  }

  open(): void {
    this.render()
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.style.display = 'flex'
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close())
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, this.el.querySelector<HTMLElement>('#wcManageClose'))
  }

  close(): void {
    this.el.style.display = 'none'
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    this.resetCustomForm()
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
  }

  private resetCustomForm(): void {
    const form = this.el.querySelector<HTMLFormElement>('#wcCustomForm')!
    form.reset()
    this.el.querySelector<HTMLElement>('#wcCustomFields')!.hidden = true
    this.el.querySelector<HTMLElement>('#wcCustomError')!.textContent = ''
    this.el.querySelector<HTMLButtonElement>('#wcCustomToggle')!.setAttribute('aria-expanded', 'false')
  }

  private addCustomClock(): void {
    const labelInput = this.el.querySelector<HTMLInputElement>('#wcCustomLabel')!
    const timezoneInput = this.el.querySelector<HTMLInputElement>('#wcCustomTimezone')!
    const error = this.el.querySelector<HTMLElement>('#wcCustomError')!
    const label = labelInput.value.trim()
    const timezone = timezoneInput.value.trim()
    error.textContent = ''

    if (!label || !timezone) {
      error.textContent = t('worldClockCustomRequired')
      return
    }
    if (!isValidTimezone(timezone)) {
      error.textContent = t('worldClockInvalidTimezone')
      return
    }
    if (this.options.getClocks().some(c => c.label === label)) {
      error.textContent = t('worldClockAlreadyAdded')
      return
    }

    void this.options.onAdd({ id: genId('tz'), label, timezone })
    this.resetCustomForm()
    this.render()
  }

  private render(): void {
    const list = this.el.querySelector<HTMLElement>('#wcManageList')!
    const clocks = this.options.getClocks()
    if (clocks.length === 0) {
      list.innerHTML = `<div class="city-picker-empty">${t('worldClockNoClocks')}</div>`
      return
    }

    list.innerHTML = clocks.map((clock, index) => {
      const label = getTranslatedCity(clock.label) || clock.timezone
      const title = escAttr(`${label}, ${clock.timezone}`)
      const upLabel = escAttr(`${t('moveUp')}: ${label}`)
      const downLabel = escAttr(`${t('moveDown')}: ${label}`)
      const removeLabel = escAttr(`${t('delete')}: ${label}`)
      return `
        <div class="wc-manage-item">
          <span class="wc-manage-label" title="${title}">${escHtml(label)}</span>
          <span class="wc-manage-offset">${escHtml(getDynamicOffset(clock.timezone))}</span>
          <div class="wc-manage-actions">
            <button type="button" class="wc-manage-btn" data-action="up" data-index="${index}" title="${escAttr(t('moveUp'))}" aria-label="${upLabel}" ${index === 0 ? 'disabled' : ''}>
              <i class="ri-arrow-up-line" aria-hidden="true"></i>
            </button>
            <button type="button" class="wc-manage-btn" data-action="down" data-index="${index}" title="${escAttr(t('moveDown'))}" aria-label="${downLabel}" ${index === clocks.length - 1 ? 'disabled' : ''}>
              <i class="ri-arrow-down-line" aria-hidden="true"></i>
            </button>
            <button type="button" class="wc-manage-btn wc-manage-remove" data-action="remove" data-index="${index}" title="${escAttr(t('delete'))}" aria-label="${removeLabel}">
              <i class="ri-close-line" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      `
    }).join('')
  }
}
