import Sortable from 'sortablejs'
import { t } from '../i18n'
import { escAttr, escHtml as escapeHtml } from '../utils/escHtml'
import { cleanString, IMPORT_LIMITS } from '../validation'
import { pickIndexByDate } from '../data/dailyWisdom'
import { showUndoToast } from '../utils/toast'
import type { ConfirmOptions } from './ConfirmModal'
import { DialogFocusScope, focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

const MAX_IMPORTED_QUOTES = 500

export interface Quote {
  text: string
  author?: string
}

export interface QuotesModalOptions {
  onSave: (quotes: Quote[]) => void
  getDefaultQuotes?: () => Quote[]
  confirm?: (opts: ConfirmOptions) => Promise<boolean>
}

export class QuotesModal {
  private el: HTMLElement
  private quotes: Quote[] = []
  private options: QuotesModalOptions
  private sortable: Sortable | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null
  private importChoiceOverlay: HTMLElement | null = null
  private importChoiceScope: DialogFocusScope | null = null

  constructor(options: QuotesModalOptions | ((quotes: Quote[]) => void)) {
    this.options = typeof options === 'function' ? { onSave: options } : options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay quotes-modal-overlay'
    overlay.innerHTML = `
      <div class="modal-box quotes-modal-box" role="dialog" aria-modal="true" aria-labelledby="quotesModalTitle">
        <div class="modal-header">
          <h3 id="quotesModalTitle">${t('quotesManagement')}</h3>
          <button type="button" class="modal-close" id="quotesModalClose" aria-label="${escAttr(t('close'))}">
            <i class="remix-icon ri-close-line" aria-hidden="true"></i>
          </button>
        </div>
        <div class="modal-body">
          <div class="quotes-today-preview" id="quotesTodayPreview"></div>
          <div class="quotes-list" id="quotesList"></div>
          <p class="quotes-empty-hint" id="quotesEmptyHint" style="display:none">${t('quotesEmptyHint')}</p>
          <div class="quotes-actions-row">
            <button type="button" class="btn btn-secondary" id="addQuoteBtn">
              <i class="remix-icon ri-add-line"></i> ${t('add')}
            </button>
            ${this.options.getDefaultQuotes ? `<button type="button" class="btn btn-secondary" id="quotesRestoreDefaultsBtn">${t('quotesRestoreDefaults')}</button>` : ''}
            <button type="button" class="btn btn-secondary" id="quotesExportBtn">${t('quotesExport')}</button>
            <button type="button" class="btn btn-secondary" id="quotesImportBtn">${t('quotesImport')}</button>
            <button type="button" class="btn btn-secondary btn-danger" id="quotesClearAllBtn">${t('quotesClearAll')}</button>
          </div>
          <input type="file" accept=".json,application/json" id="quotesFileInput" style="display:none">
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="quotesModalCancel">${t('cancel')}</button>
          <button type="button" class="btn btn-primary" id="quotesModalSave">${t('save')}</button>
        </div>
      </div>
    `
    
    overlay.querySelector('#quotesModalClose')!.addEventListener('click', () => this.close())
    overlay.querySelector('#quotesModalCancel')!.addEventListener('click', () => this.close())
    overlay.querySelector('#quotesModalSave')!.addEventListener('click', () => this.save())
    overlay.querySelector('#addQuoteBtn')!.addEventListener('click', () => this.addQuote())
    overlay.querySelector('#quotesExportBtn')!.addEventListener('click', () => this.exportQuotes())
    overlay.querySelector('#quotesImportBtn')!.addEventListener('click', () => (overlay.querySelector('#quotesFileInput') as HTMLInputElement).click())
    overlay.querySelector('#quotesClearAllBtn')!.addEventListener('click', () => this.clearAll())
    overlay.querySelector('#quotesFileInput')!.addEventListener('change', (e) => this.onImportFile(e))
    const restoreBtn = overlay.querySelector('#quotesRestoreDefaultsBtn')
    if (restoreBtn) {
      restoreBtn.addEventListener('click', () => this.restoreDefaults())
    }
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close()
    })
    
    return overlay
  }

  open(quotes: Quote[]): void {
    this.quotes = JSON.parse(JSON.stringify(quotes))
    this.render()
    this.updateTodayPreview()
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.style.display = 'flex'
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close())
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, this.el.querySelector<HTMLElement>('#addQuoteBtn'))
  }

  close(): void {
    this.closeImportChoice()
    this.el.style.display = 'none'
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
  }

  private updateTodayPreview(): void {
    const el = this.el.querySelector('#quotesTodayPreview') as HTMLElement
    if (!el) return
    const valid = this.quotes.filter(q => q.text.trim())
    if (valid.length === 0) {
      el.style.display = 'none'
      return
    }
    el.style.display = 'block'
    const i = pickIndexByDate(valid.length)
    const q = valid[i]
    el.innerHTML = `<span class="quotes-today-label">${t('quotesTodayPreview')}</span> <span class="quotes-today-text">« ${escapeHtml(q.text)}${q.author ? ` » — ${escapeHtml(q.author)}` : ' »'}</span>`
  }

  private render(): void {
    const list = this.el.querySelector('#quotesList') as HTMLElement
    const emptyHint = this.el.querySelector('#quotesEmptyHint') as HTMLElement
    if (this.quotes.length === 0) {
      list.innerHTML = ''
      list.style.display = 'none'
      if (emptyHint) emptyHint.style.display = 'block'
      this.updateTodayPreview()
      if (this.sortable) {
        this.sortable.destroy()
        this.sortable = null
      }
      return
    }
    if (emptyHint) emptyHint.style.display = 'none'
    list.style.display = 'flex'

    list.innerHTML = this.quotes.map((q, i) => `
      <div class="quote-item" data-index="${i}">
        <span class="quote-drag-handle" aria-hidden="true"><i class="remix-icon ri-draggable"></i></span>
        <div class="quote-item-content">
          <textarea class="form-input quote-text" placeholder="${t('quoteText')}" rows="2">${escapeHtml(q.text)}</textarea>
          <input type="text" class="form-input quote-author" placeholder="${t('quoteAuthor')}" value="${escapeHtml(q.author || '')}">
        </div>
        <button type="button" class="btn-icon" data-action="duplicate" data-index="${i}" title="${t('quoteDuplicate')}" aria-label="${escAttr(t('quoteDuplicate'))}">
          <i class="remix-icon ri-file-copy-line" aria-hidden="true"></i>
        </button>
        <button type="button" class="btn-icon btn-danger" data-action="delete" data-index="${i}" title="${t('delete')}" aria-label="${escAttr(t('delete'))}">
          <i class="remix-icon ri-delete-bin-line" aria-hidden="true"></i>
        </button>
      </div>
    `).join('')

    list.querySelectorAll('.quote-text').forEach((el) => {
      el.addEventListener('input', (e) => {
        const idx = parseInt((e.target as HTMLElement).closest('.quote-item')?.getAttribute('data-index') ?? '0', 10)
        this.quotes[idx].text = (e.target as HTMLTextAreaElement).value
      })
    })

    list.querySelectorAll('.quote-author').forEach((el) => {
      el.addEventListener('input', (e) => {
        const idx = parseInt((e.target as HTMLElement).closest('.quote-item')?.getAttribute('data-index') ?? '0', 10)
        this.quotes[idx].author = (e.target as HTMLInputElement).value || undefined
      })
    })

    list.querySelectorAll('[data-action="delete"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const index = parseInt((btn as HTMLElement).dataset.index!, 10)
        const removed = this.quotes.splice(index, 1)[0]
        this.render()
        this.updateTodayPreview()
        const message = t('delete') + ' ✓'
        showUndoToast(message, () => {
          this.quotes.splice(Math.min(index, this.quotes.length), 0, removed)
          this.render()
          this.updateTodayPreview()
        })
      })
    })

    list.querySelectorAll('[data-action="duplicate"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const index = parseInt((btn as HTMLElement).dataset.index!, 10)
        const copy = { text: this.quotes[index].text, author: this.quotes[index].author }
        this.quotes.splice(index + 1, 0, copy)
        this.render()
        this.updateTodayPreview()
      })
    })

    if (this.sortable) this.sortable.destroy()
    this.sortable = Sortable.create(list, {
      handle: '.quote-drag-handle',
      forceFallback: true,
      fallbackTolerance: 6,
      animation: 150,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      onStart: () => { document.documentElement.classList.add('is-dragging') },
      onEnd: (evt) => {
        document.documentElement.classList.remove('is-dragging')
        if (evt.oldIndex == null || evt.newIndex == null) return
        const [item] = this.quotes.splice(evt.oldIndex, 1)
        this.quotes.splice(evt.newIndex, 0, item)
        list.querySelectorAll('.quote-item').forEach((node, i) => {
          (node as HTMLElement).dataset.index = String(i)
        })
        this.updateTodayPreview()
      },
    })
    this.updateTodayPreview()
  }

  private addQuote(): void {
    this.quotes.push({ text: '', author: '' })
    this.render()
    const list = this.el.querySelector('#quotesList')!
    const last = list.lastElementChild
    if (last) last.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  private exportQuotes(): void {
    const valid = this.quotes.filter(q => q.text.trim())
    const blob = new Blob([JSON.stringify(valid, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `lancer-quotes-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  private closeImportChoice(): void {
    this.importChoiceScope?.deactivate()
    this.importChoiceScope = null
    this.importChoiceOverlay?.remove()
    this.importChoiceOverlay = null
  }

  private showImportChoice(parsed: Quote[]): void {
    this.closeImportChoice()
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay quotes-import-choice-overlay'
    overlay.innerHTML = `
      <div class="modal-box quotes-import-choice" role="dialog" aria-modal="true" aria-labelledby="quotesImportChoiceTitle">
        <div class="modal-header">
          <h3 id="quotesImportChoiceTitle">${t('quotesImport')}</h3>
          <button type="button" class="modal-close" data-action="cancel" aria-label="${escAttr(t('close'))}"><i class="remix-icon ri-close-line" aria-hidden="true"></i></button>
        </div>
        <div class="modal-body">
          <p>${t('quotesImportChoiceMessage', { count: String(parsed.length) })}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="cancel">${t('cancel')}</button>
          <button type="button" class="btn btn-secondary" data-action="replace">${t('quotesImportReplace')}</button>
          <button type="button" class="btn btn-primary" data-action="merge">${t('quotesImportMerge')}</button>
        </div>
      </div>
    `
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) { this.closeImportChoice(); return }
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
      if (!button) return
      const action = button.dataset.action
      this.closeImportChoice()
      if (action === 'merge') this.quotes.push(...parsed)
      else if (action === 'replace') this.quotes = [...parsed]
      else return
      this.render()
      this.updateTodayPreview()
    })
    document.body.appendChild(overlay)
    this.importChoiceOverlay = overlay
    requestAnimationFrame(() => overlay.classList.add('visible'))
    this.importChoiceScope = new DialogFocusScope(
      overlay,
      () => this.closeImportChoice(),
      () => overlay.querySelector<HTMLElement>('.modal-footer [data-action="cancel"]'),
    )
    this.importChoiceScope.activate()
  }

  private onImportFile(e: Event): void {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const raw = reader.result as string
        const data = JSON.parse(raw) as unknown
        const arr = Array.isArray(data) ? data : [data]
        const parsed: Quote[] = arr
          .filter((x): x is Record<string, unknown> => x != null && typeof x === 'object')
          .map(x => ({
            text: cleanString(x.text, IMPORT_LIMITS.text) ?? '',
            author: x.author == null ? undefined : cleanString(x.author, IMPORT_LIMITS.title) || undefined,
          }))
          .filter(q => !!q.text)
          .slice(0, MAX_IMPORTED_QUOTES)
        if (parsed.length === 0) return
        this.showImportChoice(parsed)
      } catch {
        // ignore invalid JSON
      }
    }
    reader.readAsText(file)
  }

  private async clearAll(): Promise<void> {
    if (this.options.confirm) {
      const ok = await this.options.confirm({
        title: t('quotesClearAll'),
        message: t('quotesClearAllConfirm'),
        confirmText: t('delete'),
        cancelText: t('cancel'),
        danger: true,
        essential: true,
      })
      if (!ok) return
    }
    this.quotes = []
    this.render()
    this.updateTodayPreview()
  }

  private async restoreDefaults(): Promise<void> {
    if (!this.options.getDefaultQuotes) return
    if (this.options.confirm) {
      const ok = await this.options.confirm({
        title: t('quotesRestoreDefaults'),
        message: t('quotesRestoreConfirmMessage'),
        confirmText: t('confirm'),
        cancelText: t('cancel'),
        danger: true,
        essential: true,
      })
      if (!ok) return
    }
    const defaults = this.options.getDefaultQuotes()
    this.options.onSave(defaults)
    this.close()
  }

  private save(): void {
    const valid = this.quotes.filter(q => q.text.trim())
    this.options.onSave(valid)
    this.close()
  }
}

