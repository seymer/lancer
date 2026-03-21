import { t } from '../i18n'
import type { CountdownItem } from '../types'
import Sortable from 'sortablejs'

export interface CountdownWidgetOptions {
  countdowns: CountdownItem[]
  viewMode: 'grid' | 'list'
  onAdd?: () => void
  onEdit?: (item: CountdownItem) => void
  /** Remove all expired countdown items (days < 0). */
  onClearExpired?: () => void
  /** Optional confirm dialog, used for destructive actions. */
  confirm?: (opts: { title?: string; message: string; confirmText?: string; cancelText?: string; danger?: boolean }) => Promise<boolean>
  onReorder?: (items: CountdownItem[]) => void
  onViewModeChange?: (mode: 'grid' | 'list') => void
}

export class CountdownWidget {
  private el!: HTMLElement
  private options: CountdownWidgetOptions
  private sortable: Sortable | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private viewMode: 'grid' | 'list'

  constructor(options: CountdownWidgetOptions) {
    this.options = options
    this.viewMode = options.viewMode
    this.build()
    this.timer = setInterval(() => this.tick(), 60000 * 60) // 每小时更新
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-countdown'

    const header = document.createElement('div')
    header.className = 'widget-header'
    header.innerHTML = `
      <span class="widget-title">// ${t('countdownTitle')}</span>
      <div class="widget-header-actions">
        <button type="button" class="widget-action" id="cdViewModeBtn" title="${t('countdownViewMode')}">
          <i class="ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}"></i>
        </button>
        ${
          this.options.onClearExpired
            ? `<button type="button" class="widget-action widget-action-danger" id="cdClearExpiredBtn" title="${t('countdownClearExpired')}">
                <i class="ri-alarm-warning-line" aria-hidden="true"></i>
              </button>`
            : ''
        }
        ${this.options.onAdd ? `<button type="button" class="widget-action" id="cdAddBtn" title="${t('countdownAdd')}"><i class="ri-add-line"></i></button>` : ''}
      </div>
    `
    el.appendChild(header)

    const viewModeBtn = header.querySelector('#cdViewModeBtn')
    if (viewModeBtn && this.options.onViewModeChange) {
      viewModeBtn.addEventListener('click', () => {
        this.viewMode = this.viewMode === 'grid' ? 'list' : 'grid'
        this.options.onViewModeChange!(this.viewMode)
        const icon = viewModeBtn.querySelector('i')!
        icon.className = `ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}`
        this.render()
      })
    }

    const addBtn = header.querySelector('#cdAddBtn')
    if (addBtn && this.options.onAdd) {
      addBtn.addEventListener('click', () => this.options.onAdd!())
    }

    const clearExpiredBtn = header.querySelector('#cdClearExpiredBtn')
    if (clearExpiredBtn && this.options.onClearExpired) {
      clearExpiredBtn.addEventListener('click', async () => {
        const expiredCount = this.options.countdowns.filter(c => this.calculateDays(c.date) < 0).length
        if (expiredCount === 0) return

        if (this.options.confirm) {
          const ok = await this.options.confirm({
            title: t('countdownClearExpired'),
            message: t('countdownClearExpiredConfirm').replace('{count}', String(expiredCount)),
            confirmText: t('delete'),
            cancelText: t('cancel'),
            danger: true,
          })
          if (!ok) return
        }
        this.options.onClearExpired!()
      })
    }

    const container = document.createElement('div')
    container.id = 'countdownContainer'
    el.appendChild(container)

    // 先赋值 this.el，再调用 render
    this.el = el
    this.render()
    return el
  }

  private render(): void {
    const container = this.el.querySelector('#countdownContainer') as HTMLElement
    container.className = this.viewMode === 'grid' ? 'countdown-grid' : 'countdown-list'
    
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }

    if (this.options.countdowns.length === 0) {
      container.innerHTML = `<div class="countdown-empty">${t('countdownEmpty')}</div>`
      return
    }

    const sorted = [...this.options.countdowns].sort((a, b) => {
      const da = this.calculateDays(a.date)
      const db = this.calculateDays(b.date)
      const fa = da >= 0 ? da : 1e9 + Math.abs(da)
      const fb = db >= 0 ? db : 1e9 + Math.abs(db)
      return fa - fb
    })

    const extractUnitFromTemplate = (template: string): string => {
      // Templates contain `{days}` placeholder. We show the "right/bottom unit"
      // part (typically after `{days}`) for a more compact grid layout.
      const parts = template.split('{days}')
      if (parts.length >= 2) return parts.slice(1).join('{days}').trim()
      return template.trim()
    }

    container.innerHTML = sorted.map(item => {
      const days = this.calculateDays(item.date)
      const isPast = days < 0
      const isToday = days === 0
      const absDays = Math.abs(days)

      if (isToday) {
        const fullText = t('countdownToday')
        const unitText = fullText
        return `
          <div class="countdown-item is-today" data-cd-id="${item.id}">
            <div class="countdown-content">
              <div class="countdown-name">${item.name}</div>
              <div class="countdown-date">${this.formatDate(item.date)}</div>
            </div>
            <div class="countdown-days">
              <span class="countdown-days-grid-number"></span>
              <span class="countdown-days-list-text">${fullText}</span>
            </div>
            <div class="countdown-unit">${unitText}</div>
          </div>
        `
      } else if (days > 0) {
        const fullText = t('countdownFuture').replace('{days}', String(days))
        const unitText = extractUnitFromTemplate(t('countdownFuture'))
        return `
          <div class="countdown-item ${isPast ? 'is-past' : ''}" data-cd-id="${item.id}">
            <div class="countdown-content">
              <div class="countdown-name">${item.name}</div>
              <div class="countdown-date">${this.formatDate(item.date)}</div>
            </div>
            <div class="countdown-days">
              <span class="countdown-days-grid-number">${days}</span>
              <span class="countdown-days-list-text">${fullText}</span>
            </div>
            <div class="countdown-unit">${unitText}</div>
          </div>
        `
      } else {
        const fullText = t('countdownPast').replace('{days}', String(absDays))
        const unitText = extractUnitFromTemplate(t('countdownPast'))
        return `
          <div class="countdown-item is-past" data-cd-id="${item.id}">
            <div class="countdown-content">
              <div class="countdown-name">${item.name}</div>
              <div class="countdown-date">${this.formatDate(item.date)}</div>
            </div>
            <div class="countdown-days">
              <span class="countdown-days-grid-number">${absDays}</span>
              <span class="countdown-days-list-text">${fullText}</span>
            </div>
            <div class="countdown-unit">${unitText}</div>
          </div>
        `
      }
    }).join('')

    // 事件监听
    container.querySelectorAll('.countdown-name').forEach(el => {
      el.addEventListener('click', () => {
        const id = (el.parentElement?.parentElement as HTMLElement)?.dataset.cdId!
        const item = this.options.countdowns.find(c => c.id === id)
        if (item && this.options.onEdit) this.options.onEdit(item)
      })
    })

    if (this.options.onReorder) {
      this.sortable = Sortable.create(container, {
        draggable: '.countdown-item',
        // Prevent dragging countdown items into other Sortable containers.
        // Local reordering still works because it's within the same list.
        group: { name: 'countdown-items', pull: false, put: false },
        animation: 150,
        forceFallback: true,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        dragClass: 'sortable-drag',
        onStart: () => { document.documentElement.classList.add('is-dragging') },
        onEnd: (evt) => {
          document.documentElement.classList.remove('is-dragging')
          if (evt.oldIndex == null || evt.newIndex == null) return
          const [item] = this.options.countdowns.splice(evt.oldIndex, 1)
          this.options.countdowns.splice(evt.newIndex, 0, item)
          this.options.onReorder!(this.options.countdowns)
        }
      })
    }
  }

  private calculateDays(dateStr: string): number {
    const target = new Date(dateStr + 'T00:00:00')
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const diff = target.getTime() - today.getTime()
    return Math.round(diff / (1000 * 60 * 60 * 24))
  }

  private formatDate(dateStr: string): string {
    const d = new Date(dateStr + 'T00:00:00')
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  private tick(): void {
    this.render()
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }

  destroy(): void {
    if (this.sortable) this.sortable.destroy()
    if (this.timer) clearInterval(this.timer)
  }
}
