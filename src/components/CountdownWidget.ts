import { t } from '../i18n'
import type { CountdownItem } from '../types'
import Sortable from 'sortablejs'

export interface CountdownWidgetOptions {
  countdowns: CountdownItem[]
  viewMode: 'grid' | 'list'
  onAdd?: () => void
  onEdit?: (item: CountdownItem) => void
  onDelete?: (id: string) => void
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

    container.innerHTML = sorted.map(item => {
      const days = this.calculateDays(item.date)
      const isPast = days < 0
      const isToday = days === 0

      let daysText = ''
      if (isToday) {
        daysText = t('countdownToday')
      } else if (days > 0) {
        daysText = t('countdownFuture').replace('{days}', String(days))
      } else {
        daysText = t('countdownPast').replace('{days}', String(Math.abs(days)))
      }

      return `
        <div class="countdown-item ${isPast ? 'is-past' : ''}" data-cd-id="${item.id}">
          <div class="countdown-content">
            <div class="countdown-name">${item.name}</div>
            <div class="countdown-date">${this.formatDate(item.date)}</div>
          </div>
          <div class="countdown-days">${daysText}</div>
          ${this.options.onDelete ? `<button type="button" class="countdown-delete" data-cd-id="${item.id}" title="${t('delete')}"><i class="ri-close-line"></i></button>` : ''}
        </div>
      `
    }).join('')

    // 事件监听
    container.querySelectorAll('.countdown-name').forEach(el => {
      el.addEventListener('click', () => {
        const id = (el.parentElement?.parentElement as HTMLElement)?.dataset.cdId!
        const item = this.options.countdowns.find(c => c.id === id)
        if (item && this.options.onEdit) this.options.onEdit(item)
      })
    })

    if (this.options.onDelete) {
      container.querySelectorAll('.countdown-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation()
          const id = (btn as HTMLElement).dataset.cdId!
          this.options.onDelete!(id)
        })
      })
    }

    if (this.options.onReorder) {
      this.sortable = Sortable.create(container, {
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
