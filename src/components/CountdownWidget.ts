import { t, getLocale } from '../i18n'
import type { CountdownItem } from '../types'
import { countdownDays, countdownNextDate } from '../utils/countdown'
import { escAttr, escHtml } from '../utils/escHtml'
import { attachArrowReorder } from './reorderA11y'
import Sortable from 'sortablejs'

export interface CountdownWidgetOptions {
  countdowns: CountdownItem[]
  viewMode: 'grid' | 'list'
  sortMode: 'date' | 'manual'
  onAdd?: () => void
  onEdit?: (item: CountdownItem) => void
  onDelete?: (id: string) => void
  onClearExpired?: () => void
  onViewModeChange?: (mode: 'grid' | 'list') => void
  onSortModeChange?: (mode: 'date' | 'manual') => void
  onReorder?: (items: CountdownItem[]) => void
}

export class CountdownWidget {
  private el!: HTMLElement
  private options: CountdownWidgetOptions
  private timer: ReturnType<typeof setTimeout> | null = null
  private viewMode: 'grid' | 'list'
  private sortMode: 'date' | 'manual'
  private sortable: Sortable | null = null
  private editMode = false
  private dateFormatter = new Intl.DateTimeFormat(getLocale(), { month: 'numeric', day: 'numeric' })

  constructor(options: CountdownWidgetOptions) {
    this.options = options
    this.viewMode = options.viewMode
    this.sortMode = options.sortMode || 'date'
    this.build()
    this.scheduleNextMidnight()
  }

  private build(): void {
    const el = document.createElement('div')
    el.className = 'widget-countdown'

    const header = document.createElement('div')
    header.className = 'widget-header'
    header.innerHTML = `
      <h2 class="widget-title">${t('countdownTitle')}</h2>
      <div class="widget-header-actions">
        <button type="button" class="widget-action" id="cdSortModeBtn" aria-label="${this.sortMode === 'date' ? t('countdownSortModeDate') : t('countdownSortModeManual')}" title="${this.sortMode === 'date' ? t('countdownSortModeDate') : t('countdownSortModeManual')}">
          <i class="ri-${this.sortMode === 'date' ? 'calendar-line' : 'sort-desc'}"></i>
        </button>
        <button type="button" class="widget-action" id="cdViewModeBtn" aria-label="${t('countdownViewMode')}" title="${t('countdownViewMode')}">
          <i class="ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}"></i>
        </button>
        ${this.options.onClearExpired ? `<button type="button" class="widget-action widget-action-danger" id="cdClearExpiredBtn" aria-label="${t('countdownClearExpired')}" title="${t('countdownClearExpired')}"><i class="ri-alarm-warning-line"></i></button>` : ''}
        ${this.options.onDelete ? `<button type="button" class="widget-action" id="cdEditModeBtn" aria-label="${t('edit')}" title="${t('edit')}"><i class="ri-edit-line"></i></button>` : ''}
        ${this.options.onAdd ? `<button type="button" class="widget-action" id="cdAddBtn" aria-label="${t('countdownAdd')}" title="${t('countdownAdd')}"><i class="ri-add-line"></i></button>` : ''}
      </div>
    `
    el.appendChild(header)

    const viewModeBtn = header.querySelector('#cdViewModeBtn')
    if (viewModeBtn && this.options.onViewModeChange) {
      viewModeBtn.addEventListener('click', () => {
        this.viewMode = this.viewMode === 'grid' ? 'list' : 'grid'
        this.options.onViewModeChange!(this.viewMode)
        this.syncModeButtons()
        this.render()
      })
    }

    const sortModeBtn = header.querySelector('#cdSortModeBtn')
    if (sortModeBtn && this.options.onSortModeChange) {
      sortModeBtn.addEventListener('click', () => {
        this.sortMode = this.sortMode === 'date' ? 'manual' : 'date'
        this.options.onSortModeChange!(this.sortMode)
        this.syncModeButtons()
        this.render()
      })
    }

    const addBtn = header.querySelector('#cdAddBtn')
    if (addBtn && this.options.onAdd) {
      addBtn.addEventListener('click', () => this.options.onAdd!())
    }

    const editModeBtn = header.querySelector('#cdEditModeBtn')
    if (editModeBtn && this.options.onDelete) {
      editModeBtn.addEventListener('click', () => {
        this.editMode = !this.editMode
        editModeBtn.classList.toggle('is-active', this.editMode)
        this.render()
      })
    }

    const clearExpiredBtn = header.querySelector('#cdClearExpiredBtn')
    if (clearExpiredBtn && this.options.onClearExpired) {
      clearExpiredBtn.addEventListener('click', () => this.options.onClearExpired!())
    }

    const container = document.createElement('div')
    container.id = 'countdownContainer'
    el.appendChild(container)

    this.el = el
    this.render()
  }

  /** Keep header icons/tooltips in sync after a toggle or a remote settings change. */
  private syncModeButtons(): void {
    const sortBtn = this.el.querySelector('#cdSortModeBtn')
    if (sortBtn) {
      const icon = sortBtn.querySelector('i')
      if (icon) icon.className = `ri-${this.sortMode === 'date' ? 'calendar-line' : 'sort-desc'}`
      sortBtn.setAttribute('title', this.sortMode === 'date' ? t('countdownSortModeDate') : t('countdownSortModeManual'))
    }
    const viewBtn = this.el.querySelector('#cdViewModeBtn')
    const icon = viewBtn?.querySelector('i')
    if (icon) icon.className = `ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}`
  }

  private render(): void {
    const container = this.el.querySelector('#countdownContainer') as HTMLElement
    container.className = this.viewMode === 'grid' ? 'countdown-grid' : 'countdown-list'

    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }

    if (this.options.countdowns.length === 0) {
      container.className = ''
      container.innerHTML = `<div class="countdown-empty">${t('countdownEmpty')}</div>`
      return
    }

    let renderedItems = this.options.countdowns
    if (this.sortMode === 'date') {
      renderedItems = [...this.options.countdowns].sort((a, b) => {
        const da = this.calculateDays(a)
        const db = this.calculateDays(b)
        const fa = da >= 0 ? da : 1e9 + Math.abs(da)
        const fb = db >= 0 ? db : 1e9 + Math.abs(db)
        return fa - fb
      })
    }

    container.innerHTML = renderedItems.map(item => {
      const days = this.calculateDays(item)
      const isPast = days < 0
      const isToday = days === 0
      const absDays = Math.abs(days)

      let numberText = ''
      let unitText = ''
      let fullText = ''

      if (isToday) {
        numberText = '0'
        unitText = t('countdownFutureUnit')
        fullText = t('countdownToday')
      } else if (days > 0) {
        numberText = String(days)
        unitText = t('countdownFutureUnit')
        fullText = t('countdownFuture').replace('{days}', String(days))
      } else {
        numberText = String(absDays)
        unitText = t('countdownPastUnit')
        fullText = t('countdownPast').replace('{days}', String(absDays))
      }

      // Today gets its own accent treatment; amber is reserved for the coming week.
      const isUrgent = days > 0 && days <= 7

      return `
        <div class="countdown-item ${isPast ? 'is-past' : ''} ${isToday ? 'is-today' : ''} ${isUrgent ? 'is-urgent' : ''} ${this.editMode ? 'is-edit-mode' : ''}" data-cd-id="${escAttr(item.id)}">
          ${this.editMode ? `<button type="button" class="countdown-delete-badge" data-cd-del="${escAttr(item.id)}" aria-label="${t('delete')}" title="${t('delete')}"><i class="ri-subtract-line"></i></button>` : ''}
          <div class="countdown-content">
            <button type="button" class="countdown-name" title="${escAttr(item.name)}" aria-label="${escAttr(t('edit'))}: ${escAttr(item.name)}">${escHtml(item.name)}</button>
            <div class="countdown-date">${this.formatDate(countdownNextDate(item))}${item.recurring === 'yearly' ? ` <i class="ri-repeat-line countdown-repeat" title="${escAttr(t('countdownRecurring'))}"></i>` : ''}</div>
          </div>
          <div class="countdown-days">${numberText}</div>
          <div class="countdown-unit">${unitText}</div>
          <div class="countdown-full-text">${fullText}</div>
        </div>
      `
    }).join('')

    // 事件监听
    container.querySelectorAll('.countdown-name').forEach(el => {
      el.addEventListener('click', () => {
        if (this.editMode) return
        const id = (el.parentElement?.parentElement as HTMLElement)?.dataset.cdId!
        const item = this.options.countdowns.find(c => c.id === id)
        if (item && this.options.onEdit) this.options.onEdit(item)
      })
    })
    container.querySelectorAll<HTMLButtonElement>('.countdown-delete-badge').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        this.options.onDelete!(btn.dataset.cdDel!)
      })
    })

    if (this.sortMode === 'manual' && this.options.onReorder) {
      // Keyboard equivalent for the drag-only manual order, attached to the
      // existing name button so no visible handle needs to be added back.
      const nameButtons = () => [...container.querySelectorAll<HTMLButtonElement>('.countdown-name')]
      nameButtons().forEach(btn => {
        const id = (btn.parentElement?.parentElement as HTMLElement)?.dataset.cdId!
        const item = this.options.countdowns.find(c => c.id === id)
        attachArrowReorder(btn, {
          label: `${t('edit')}: ${item?.name ?? ''} — ${t('dragToReorder')}`,
          getIndex: () => nameButtons().indexOf(btn),
          getCount: () => nameButtons().length,
          onMove: (from, to) => {
            const [moved] = this.options.countdowns.splice(from, 1)
            this.options.countdowns.splice(to, 0, moved)
            this.options.onReorder!(this.options.countdowns)
            this.render()
            const movedBtn = [...container.querySelectorAll<HTMLElement>('.countdown-item')]
              .find(el => el.dataset.cdId === moved.id)
              ?.querySelector<HTMLButtonElement>('.countdown-name')
            movedBtn?.focus()
          },
        })
      })

      this.sortable = Sortable.create(container, {
        animation: 150,
        forceFallback: true,
        fallbackTolerance: 6,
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

  private calculateDays(item: CountdownItem): number {
    return countdownDays(countdownNextDate(item))
  }

  private formatDate(dateStr: string): string {
    return this.dateFormatter.format(new Date(dateStr + 'T00:00:00'))
  }

  private scheduleNextMidnight(): void {
    const now = new Date()
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const delay = Math.max(1, nextMidnight.getTime() - now.getTime())
    this.timer = setTimeout(() => {
      this.tick()
      this.scheduleNextMidnight()
    }, delay)
  }

  private tick(): void {
    this.render()
  }

  /** Redraw in place after the shared countdown list (or settings) changes. */
  refresh(
    countdowns: CountdownItem[],
    viewMode?: 'grid' | 'list',
    sortMode?: 'date' | 'manual',
  ): void {
    this.options.countdowns = countdowns
    if (viewMode && viewMode !== this.viewMode) {
      this.viewMode = viewMode
      this.syncModeButtons()
    }
    if (sortMode && sortMode !== this.sortMode) {
      this.sortMode = sortMode
      this.syncModeButtons()
    }
    this.render()
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }

  destroy(): void {
    if (this.sortable) {
      this.sortable.destroy()
      this.sortable = null
    }
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
