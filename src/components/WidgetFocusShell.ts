import { t } from '../i18n'
import { escAttr, escHtml } from '../utils/escHtml'
import { DialogFocusScope } from './dialogA11y'

export interface WidgetFocusOpenOptions {
  /** Prefix for the dialog title/summary ids, e.g. 'noteFocus'. */
  id: string
  title: string
  icon?: string
  /** Preferred element to focus on open; falls back to the close button. */
  initialFocus?: (body: HTMLElement) => HTMLElement | null
  /** Extra class on the dialog for per-widget sizing. */
  dialogClass?: string
  /** Return true to consume Escape without closing (for example an open menu). */
  beforeEscape?: () => boolean
  /** Called after the overlay has been removed. */
  onClose?: () => void
}

/**
 * Shared centered surface for an expanded sidebar widget. Owns the overlay,
 * dialog semantics, focus trap/restore and close affordances; the widget only
 * renders into `body`.
 */
export class WidgetFocusShell {
  private overlay: HTMLElement | null = null
  private scope: DialogFocusScope | null = null
  private bodyEl: HTMLElement | null = null
  private summaryEl: HTMLElement | null = null
  private titleEl: HTMLElement | null = null
  private onCloseCb: (() => void) | null = null

  get isOpen(): boolean {
    return this.overlay !== null
  }

  get body(): HTMLElement | null {
    return this.bodyEl
  }

  open(options: WidgetFocusOpenOptions): HTMLElement {
    if (this.overlay) this.close()
    const overlay = document.createElement('div')
    overlay.className = 'widget-focus-overlay'
    overlay.innerHTML = `
      <div class="widget-focus-dialog${options.dialogClass ? ` ${escAttr(options.dialogClass)}` : ''}" role="dialog" aria-modal="true" aria-labelledby="${escAttr(options.id)}Title">
        <header class="widget-focus-head">
          <div class="widget-focus-heading">
            ${options.icon ? `<i class="${escAttr(options.icon)} widget-focus-icon" aria-hidden="true"></i>` : ''}
            <h2 class="widget-focus-title" id="${escAttr(options.id)}Title">${escHtml(options.title)}</h2>
            <span class="widget-focus-summary"></span>
          </div>
          <button type="button" class="widget-focus-close" aria-label="${escAttr(t('close'))}" title="${escAttr(t('close'))}"><i class="ri-close-line" aria-hidden="true"></i></button>
        </header>
        <div class="widget-focus-body"></div>
      </div>
    `
    const dialog = overlay.querySelector<HTMLElement>('.widget-focus-dialog')!
    const body = overlay.querySelector<HTMLElement>('.widget-focus-body')!
    const closeBtn = overlay.querySelector<HTMLButtonElement>('.widget-focus-close')!
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close()
    })
    closeBtn.addEventListener('click', () => this.close())
    document.body.appendChild(overlay)
    this.overlay = overlay
    this.bodyEl = body
    this.summaryEl = overlay.querySelector<HTMLElement>('.widget-focus-summary')
    this.titleEl = overlay.querySelector<HTMLElement>('.widget-focus-title')
    this.onCloseCb = options.onClose ?? null
    this.scope = new DialogFocusScope(
      dialog,
      () => {
        if (options.beforeEscape?.()) return
        this.close()
      },
      () => options.initialFocus?.(body) ?? closeBtn,
    )
    this.scope.activate()
    return body
  }

  setSummary(text: string): void {
    if (this.summaryEl) this.summaryEl.textContent = text
  }

  setTitle(text: string): void {
    if (this.titleEl) this.titleEl.textContent = text
  }

  close(): void {
    if (!this.overlay) return
    const done = this.onCloseCb
    this.scope?.deactivate()
    this.scope = null
    this.overlay.remove()
    this.overlay = null
    this.bodyEl = null
    this.summaryEl = null
    this.titleEl = null
    this.onCloseCb = null
    done?.()
  }
}
