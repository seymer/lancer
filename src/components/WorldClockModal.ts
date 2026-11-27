import Sortable from 'sortablejs'
import { t, getTranslatedCity } from '../i18n'
import type { TimezoneConfig } from '../types'
import { genId } from '../store/storage'
import { escHtml as escapeHtml } from '../utils/escHtml'
import { showUndoToast } from '../utils/toast'

export interface WorldClockModalOptions {
    onSave: (clocks: TimezoneConfig[]) => void
    confirm?: (opts: { title: string; message: string; confirmText: string; cancelText: string; danger?: boolean }) => Promise<boolean>
}

export class WorldClockModal {
    private el: HTMLElement
    private clocks: TimezoneConfig[] = []
    private options: WorldClockModalOptions
    private sortable: Sortable | null = null
    private supportedTimezones: string[] = []

    constructor(options: WorldClockModalOptions) {
        this.options = options
        try {
            this.supportedTimezones = (Intl as any).supportedValuesOf('timeZone')
        } catch {
            this.supportedTimezones = ['UTC', 'Europe/London', 'Asia/Tokyo', 'America/New_York', 'Europe/Paris', 'Asia/Shanghai']
        }
        this.el = this.build()
        document.body.appendChild(this.el)
    }

    private build(): HTMLElement {
        const overlay = document.createElement('div')
        overlay.className = 'modal-overlay quotes-modal-overlay'

        // Create datalist options
        const datalistOptions = this.supportedTimezones.map(tz => `<option value="${escapeHtml(tz)}">`).join('')

        overlay.innerHTML = `
      <div class="modal-box quotes-modal-box">
        <div class="modal-header">
          <h3>${t('worldClockManage')}</h3>
          <button type="button" class="modal-close" id="wcModalClose">
            <i class="remix-icon ri-close-line"></i>
          </button>
        </div>
        <div class="modal-body">
          <datalist id="supportedTimezonesList">${datalistOptions}</datalist>
          <div class="quotes-list" id="wcList"></div>
          
          <div class="quotes-actions-row" style="margin-top: 16px;">
            <button type="button" class="btn btn-secondary" id="wcAddBtn">
              <i class="remix-icon ri-add-line"></i> ${t('worldClockAdd')}
            </button>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="wcModalCancel">${t('cancel')}</button>
          <button type="button" class="btn btn-primary" id="wcModalSave">${t('save')}</button>
        </div>
      </div>
    `

        overlay.querySelector('#wcModalClose')!.addEventListener('click', () => this.close())
        overlay.querySelector('#wcModalCancel')!.addEventListener('click', () => this.close())
        overlay.querySelector('#wcModalSave')!.addEventListener('click', () => this.save())
        overlay.querySelector('#wcAddBtn')!.addEventListener('click', () => this.addClock())

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) this.close()
        })

        return overlay
    }

    open(clocks: TimezoneConfig[]): void {
        this.clocks = JSON.parse(JSON.stringify(clocks))
        this.render()
        this.el.style.display = 'flex'
    }

    close(): void {
        this.el.style.display = 'none'
        if (this.sortable) {
            this.sortable.destroy()
            this.sortable = null
        }
    }

    private render(): void {
        const list = this.el.querySelector('#wcList') as HTMLElement
        list.style.display = 'flex'

        list.innerHTML = this.clocks.map((c, i) => `
      <div class="quote-item" data-index="${i}">
        <span class="quote-drag-handle" aria-hidden="true"><i class="remix-icon ri-draggable"></i></span>
        <div class="quote-item-content" style="flex-direction:row; align-items:center; gap:8px;">
          <input type="text" class="form-input wc-label" placeholder="${t('worldClockCity')}" value="${escapeHtml(getTranslatedCity(c.label))}" style="flex:1" required>
          <input type="text" list="supportedTimezonesList" class="form-input wc-timezone" placeholder="${t('worldClockTimezonePlaceholder')}" aria-label="${t('worldClockTimezone')}" value="${escapeHtml(c.timezone)}" style="flex:1" required>
        </div>
        <button type="button" class="btn-icon btn-danger" data-action="delete" data-index="${i}" title="${t('delete')}">
          <i class="remix-icon ri-delete-bin-line"></i>
        </button>
      </div>
    `).join('')

        list.querySelectorAll('.wc-label').forEach((el) => {
            el.addEventListener('input', (e) => {
                const idx = parseInt((e.target as HTMLElement).closest('.quote-item')?.getAttribute('data-index') ?? '0', 10)
                this.clocks[idx].label = (e.target as HTMLInputElement).value
            })
        })

        list.querySelectorAll('.wc-timezone').forEach((el) => {
            el.addEventListener('input', (e) => {
                const idx = parseInt((e.target as HTMLElement).closest('.quote-item')?.getAttribute('data-index') ?? '0', 10)
                this.clocks[idx].timezone = (e.target as HTMLInputElement).value
            })
        })

        list.querySelectorAll('[data-action="delete"]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const index = parseInt((btn as HTMLElement).dataset.index!, 10)
                const removed = this.clocks.splice(index, 1)[0]
                this.render()
                const message = t('delete') + ' ✓'
                showUndoToast(message, () => {
                    this.clocks.splice(Math.min(index, this.clocks.length), 0, removed)
                    this.render()
                    this.options.onSave(this.clocks)
                })
                // Keep the save callback in sync with the in-memory list.
                this.options.onSave(this.clocks)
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
                const [item] = this.clocks.splice(evt.oldIndex, 1)
                this.clocks.splice(evt.newIndex, 0, item)
                list.querySelectorAll('.quote-item').forEach((node, i) => {
                    (node as HTMLElement).dataset.index = String(i)
                })
            },
        })
    }

    private addClock(): void {
        this.clocks.push({ id: genId('tz'), label: '', timezone: '' })
        this.render()
        const list = this.el.querySelector('#wcList')!
        const last = list.lastElementChild
        if (last) last.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }

    private save(): void {
        // Basic validation to ensure both label and timezone are filled
        const valid = this.clocks.filter(c => c.label.trim() && c.timezone.trim())
        // Additional validation could check if timezone is valid via Intl, but browser forms handles invalid softly
        this.options.onSave(valid.map(c => ({ id: c.id, label: c.label.trim(), timezone: c.timezone.trim() })))
        this.close()
    }
}
