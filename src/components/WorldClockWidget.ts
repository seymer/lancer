import Sortable from 'sortablejs'
import { t, getTranslatedCity } from '../i18n'
import { escHtml as escapeHtml } from '../utils/escHtml'
import { createReorderHandle } from './reorderA11y'
import type { TimezoneConfig } from '../types'

export interface WorldClockWidgetOptions {
    clocks: TimezoneConfig[]
    onManage?: () => void
    onReorder?: (clocks: TimezoneConfig[]) => void
    onDelete?: (id: string) => void
    onAdd?: () => void
    viewMode?: 'grid' | 'list'
    onViewModeChange?: (mode: 'grid' | 'list') => void
    getIconStyle?: () => 'line' | 'fill'
}

export class WorldClockWidget {
    private el: HTMLElement
    private timer: ReturnType<typeof setInterval> | null = null
    private options: WorldClockWidgetOptions
    private sortable: Sortable | null = null
    private viewMode: 'grid' | 'list'
    private formatters = new Map<string, { time: Intl.DateTimeFormat; date: Intl.DateTimeFormat }>()
    /** Per-clock element refs captured in build(), keyed by clock id.
     *  Using refs (instead of building querySelector strings from a user-controlled
     *  id) avoids both invalid-selector exceptions and any selector injection. */
    private clockRefs = new Map<string, { timeEl: HTMLElement; dateEl: HTMLElement; iconEl: HTMLElement; clockItem: HTMLElement }>()

    constructor(options: WorldClockWidgetOptions) {
        this.options = options
        this.viewMode = options.viewMode || 'grid'
        this.el = this.build()
        this.tick()
        // Align to the start of the next minute, then tick every 60s
        const msToNextMinute = (60 - new Date().getSeconds()) * 1000
        this.timer = setTimeout(() => {
            this.tick()
            this.timer = setInterval(() => this.tick(), 60000)
        }, msToNextMinute)
    }

    private build(): HTMLElement {
        const el = document.createElement('div')
        el.className = 'widget-world-clock'

        // Header
        const header = document.createElement('div')
        header.className = 'widget-header'
        header.innerHTML = `
          <span class="widget-title">// ${t('worldClockTitle')}</span>
          <div class="widget-header-actions">
            <button type="button" class="widget-action" id="wcViewModeBtn" title="${t('worldClockViewMode')}">
              <i class="ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}"></i>
            </button>
            ${this.options.onAdd ? `<button type="button" class="widget-action" id="wcAddBtn" title="${t('worldClockAdd')}"><i class="ri-add-line"></i></button>` : ''}
          </div>
        `
        el.appendChild(header)

        const viewModeBtn = header.querySelector('#wcViewModeBtn')
        if (viewModeBtn) {
            viewModeBtn.addEventListener('click', () => this.toggleViewMode())
        }

        const addBtn = header.querySelector('#wcAddBtn')
        if (addBtn && this.options.onAdd) {
            addBtn.addEventListener('click', () => this.options.onAdd!())
        }

        // Clocks container
        const clocksContainer = document.createElement('div')
        clocksContainer.className = `world-clocks-container world-clocks-${this.viewMode}`

        this.options.clocks.forEach((tz, index) => {
            const clockItem = document.createElement('div')
            clockItem.className = 'world-clock-item'
            clockItem.dataset.tzId = tz.id
            clockItem.dataset.index = String(index)

            clockItem.innerHTML = `
        <div class="world-clock-info">
          <i class="world-clock-icon ri-sun-line" id="world-clock-icon-${escapeHtml(tz.id)}"></i>
          <span class="world-clock-label">${escapeHtml(getTranslatedCity(tz.label))}</span>
        </div>
        <div class="world-clock-time-container">
            <span class="world-clock-time" id="world-clock-time-${escapeHtml(tz.id)}">--:--</span>
            <span class="world-clock-date" id="world-clock-date-${escapeHtml(tz.id)}">---</span>
        </div>
        ${this.options.onDelete ? `<button type="button" class="world-clock-delete" data-tz-id="${escapeHtml(tz.id)}" title="${t('delete')}"><i class="ri-close-line"></i></button>` : ''}
      `
            if (this.options.onReorder) {
                clockItem.prepend(createReorderHandle('world-clock-drag-handle', t('dragToReorder'), {
                    getIndex: () => index,
                    getCount: () => this.options.clocks.length,
                    onMove: (from, to) => {
                        const [moved] = this.options.clocks.splice(from, 1)
                        this.options.clocks.splice(to, 0, moved)
                        const parent = clockItem.parentElement
                        if (parent) {
                            const items = Array.from(parent.querySelectorAll<HTMLElement>('.world-clock-item'))
                            const reference = to > from ? items[to + 1] ?? null : items[to]
                            parent.insertBefore(clockItem, reference)
                            Array.from(parent.children).forEach((node, i) => {
                                (node as HTMLElement).dataset.index = String(i)
                            })
                        }
                        this.options.onReorder!(this.options.clocks)
                        clockItem.querySelector<HTMLElement>('.world-clock-drag-handle')?.focus()
                    },
                }))
            }

            clocksContainer.appendChild(clockItem)

            // Capture element refs via constant class selectors (no user data in the
            // selector), so tick() never has to build a selector from tz.id.
            this.clockRefs.set(tz.id, {
                clockItem,
                timeEl: clockItem.querySelector<HTMLElement>('.world-clock-time')!,
                dateEl: clockItem.querySelector<HTMLElement>('.world-clock-date')!,
                iconEl: clockItem.querySelector<HTMLElement>('.world-clock-icon')!,
            })
        })

        el.appendChild(clocksContainer)

        // 删除按钮事件
        if (this.options.onDelete) {
            el.querySelectorAll('.world-clock-delete').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation()
                    const tzId = (btn as HTMLElement).dataset.tzId!
                    // Synchronize internal state BEFORE notifying parent
                    this.options.clocks = this.options.clocks.filter(c => c.id !== tzId)
                    this.options.onDelete!(tzId)
                })
            })
        }

        if (this.options.onReorder) {
            this.sortable = Sortable.create(clocksContainer, {
                draggable: '.world-clock-item',
                // Prevent dragging world-clock items into other Sortable containers.
                group: { name: 'world-clock-items', pull: false, put: false },
                animation: 150,
                forceFallback: true,
                fallbackTolerance: 6,
                ghostClass: 'sortable-ghost',
                chosenClass: 'sortable-chosen',
                dragClass: 'sortable-drag',
                onStart: () => {
                    document.documentElement.classList.add('is-dragging')
                },
                onEnd: (evt) => {
                    document.documentElement.classList.remove('is-dragging')

                    if (evt.oldIndex == null || evt.newIndex == null) return
                    const [item] = this.options.clocks.splice(evt.oldIndex, 1)
                    this.options.clocks.splice(evt.newIndex, 0, item)

                    // Update indices
                    Array.from(clocksContainer.children).forEach((node, i) => {
                        (node as HTMLElement).dataset.index = String(i)
                    })

                    this.options.onReorder!(this.options.clocks)
                }
            })
        }

        return el
    }

    private tick(): void {
        const now = new Date()

        this.options.clocks.forEach(tz => {
            // Look up cached refs instead of querying by a selector built from the
            // user-controlled id (which can be malformed and produce invalid selectors).
            const refs = this.clockRefs.get(tz.id)
            if (!refs) return
            const { timeEl, dateEl, clockItem, iconEl } = refs

            if (timeEl && dateEl) {
                try {
                    let formatter = this.formatters.get(tz.timezone)
                    if (!formatter) {
                        formatter = {
                            time: new Intl.DateTimeFormat(undefined, {
                                timeZone: tz.timezone,
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                            }),
                            date: new Intl.DateTimeFormat(undefined, {
                                timeZone: tz.timezone,
                                month: 'short',
                                day: 'numeric',
                            }),
                        }
                        this.formatters.set(tz.timezone, formatter)
                    }
                    const timeStr = formatter.time.format(now)
                    const dateStr = formatter.date.format(now)

                    timeEl.textContent = timeStr
                    dateEl.textContent = dateStr

                    // 判断白天/夜晚
                    if (clockItem && iconEl) {
                        const hour = parseInt(timeStr.split(':')[0], 10)
                        const isNight = hour < 6 || hour >= 18
                        clockItem.classList.toggle('is-night', isNight)
                        
                        // 获取图标样式
                        const iconStyle = this.options.getIconStyle?.() || 'line'
                        const suffix = iconStyle === 'fill' ? '-fill' : '-line'
                        
                        // 更新图标
                        if (isNight) {
                            iconEl.className = `world-clock-icon ri-moon${suffix}`
                        } else {
                            iconEl.className = `world-clock-icon ri-sun${suffix}`
                        }
                    }
                } catch (e) {
                    console.error(`Failed to format time for timezone ${tz.timezone}`, e)
                    timeEl.textContent = '--:--'
                    dateEl.textContent = '---'
                }
            }
        })
    }

    mount(parent: HTMLElement): void {
        parent.appendChild(this.el)

        // Call tick immediately after mount to ensure it's up to date
        // Important because the first interval tick happens 60s later
        this.tick()
    }

    private toggleViewMode(): void {
        this.viewMode = this.viewMode === 'grid' ? 'list' : 'grid'
        
        const container = this.el.querySelector('.world-clocks-container')
        if (container) {
            container.className = `world-clocks-container world-clocks-${this.viewMode}`
        }

        const icon = this.el.querySelector('#wcViewModeBtn i')
        if (icon) {
            icon.className = `ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}`
        }

        if (this.options.onViewModeChange) {
            this.options.onViewModeChange(this.viewMode)
        }
    }

    destroy(): void {
        if (this.timer) clearInterval(this.timer)
        if (this.sortable) {
            this.sortable.destroy()
            this.sortable = null
        }
    }
}
