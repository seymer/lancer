import { t, getTranslatedCity } from '../i18n'
import { escHtml as escapeHtml } from '../utils/escHtml'
import type { TimezoneConfig } from '../types'

export interface WorldClockWidgetOptions {
    clocks: TimezoneConfig[]
    onManage?: () => void
    onAdd?: () => void
    viewMode?: 'grid' | 'list'
    onViewModeChange?: (mode: 'grid' | 'list') => void
    getIconStyle?: () => 'line' | 'fill'
}

export class WorldClockWidget {
    private el: HTMLElement
    private timer: ReturnType<typeof setInterval> | null = null
    private options: WorldClockWidgetOptions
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
          <h2 class="widget-title">${t('worldClockTitle')}</h2>
          <div class="widget-header-actions">
            <button type="button" class="widget-action" id="wcViewModeBtn" title="${t('worldClockViewMode')}" aria-label="${t('worldClockViewMode')}">
              <i class="ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}"></i>
            </button>
            ${this.options.onManage ? `<button type="button" class="widget-action" id="wcManageBtn" title="${t('worldClockManage')}" aria-label="${t('worldClockManage')}"><i class="ri-settings-3-line" aria-hidden="true"></i></button>` : ''}
            ${this.options.onAdd ? `<button type="button" class="widget-action" id="wcAddBtn" title="${t('worldClockAdd')}" aria-label="${t('worldClockAdd')}"><i class="ri-add-line" aria-hidden="true"></i></button>` : ''}
          </div>
        `
        el.appendChild(header)

        const viewModeBtn = header.querySelector('#wcViewModeBtn')
        if (viewModeBtn) {
            viewModeBtn.addEventListener('click', () => this.toggleViewMode())
        }

        const manageBtn = header.querySelector('#wcManageBtn')
        if (manageBtn && this.options.onManage) {
            manageBtn.addEventListener('click', () => this.options.onManage!())
        }

        const addBtn = header.querySelector('#wcAddBtn')
        if (addBtn && this.options.onAdd) {
            addBtn.addEventListener('click', () => this.options.onAdd!())
        }

        el.appendChild(this.buildClocks())

        return el
    }

    private buildClocks(): HTMLElement {
        const container = document.createElement('div')
        container.className = `world-clocks-container world-clocks-${this.viewMode}`

        this.clockRefs.clear()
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
      `
            container.appendChild(clockItem)

            // Capture element refs via constant class selectors (no user data in the
            // selector), so tick() never has to build a selector from tz.id.
            this.clockRefs.set(tz.id, {
                clockItem,
                timeEl: clockItem.querySelector<HTMLElement>('.world-clock-time')!,
                dateEl: clockItem.querySelector<HTMLElement>('.world-clock-date')!,
                iconEl: clockItem.querySelector<HTMLElement>('.world-clock-icon')!,
            })
        })

        return container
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

    /** Redraw only the clock list in place after the shared clocks/settings change. */
    refresh(clocks: TimezoneConfig[], viewMode?: 'grid' | 'list'): void {
        this.options.clocks = clocks
        if (viewMode && viewMode !== this.viewMode) {
            this.viewMode = viewMode
            const icon = this.el.querySelector('#wcViewModeBtn i')
            if (icon) icon.className = `ri-${this.viewMode === 'grid' ? 'list-check' : 'layout-grid-line'}`
        }
        const current = this.el.querySelector('.world-clocks-container')
        const next = this.buildClocks()
        if (current) current.replaceWith(next)
        this.tick()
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
    }
}
