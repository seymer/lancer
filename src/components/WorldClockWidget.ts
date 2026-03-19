import Sortable from 'sortablejs'
import { t } from '../i18n'
import { escHtml as escapeHtml } from '../utils/escHtml'
import type { TimezoneConfig } from '../types'

export interface WorldClockWidgetOptions {
    clocks: TimezoneConfig[]
    onManage?: () => void
    onReorder?: (clocks: TimezoneConfig[]) => void
}

export class WorldClockWidget {
    private el: HTMLElement
    private timer: ReturnType<typeof setInterval> | null = null
    private options: WorldClockWidgetOptions
    private sortable: Sortable | null = null

    constructor(options: WorldClockWidgetOptions) {
        this.options = options
        this.el = this.build()
        this.tick()
        // Update every minute (no seconds shown)
        this.timer = setInterval(() => this.tick(), 60000)
    }

    private build(): HTMLElement {
        const el = document.createElement('div')
        el.className = 'widget-world-clock'

        // Header
        const header = document.createElement('div')
        header.className = 'widget-header'
        header.innerHTML = `
          <span class="widget-title">// ${t('worldClockTitle')}</span>
          ${this.options.onManage ? `<button type="button" class="widget-action" id="wcManageBtn">${t('worldClockManage')}</button>` : ''}
        `
        el.appendChild(header)

        // Clocks container
        const clocksContainer = document.createElement('div')
        clocksContainer.className = 'world-clocks-container'

        this.options.clocks.forEach((tz, index) => {
            const clockItem = document.createElement('div')
            clockItem.className = 'world-clock-item'
            clockItem.dataset.tzId = tz.id
            clockItem.dataset.index = String(index)
            // Cursor is grabbed when active via CSS, here we just hint grabbing cursor
            clockItem.style.cursor = 'grab'

            clockItem.innerHTML = `
        <div class="world-clock-info">
          <span class="world-clock-label">${escapeHtml(tz.label)}</span>
          <span class="world-clock-offset" id="world-clock-offset-${tz.id}"></span>
        </div>
        <div class="world-clock-time-container">
            <span class="world-clock-time" id="world-clock-time-${tz.id}">--:--</span>
            <span class="world-clock-date" id="world-clock-date-${tz.id}">---</span>
        </div>
      `
            clocksContainer.appendChild(clockItem)
        })

        el.appendChild(clocksContainer)

        const manageBtn = el.querySelector('#wcManageBtn')
        if (manageBtn && this.options.onManage) {
            manageBtn.addEventListener('click', () => this.options.onManage!())
        }

        if (this.options.onReorder) {
            this.sortable = Sortable.create(clocksContainer, {
                animation: 150,
                ghostClass: 'sortable-ghost',
                chosenClass: 'sortable-chosen',
                dragClass: 'sortable-drag',
                onStart: () => {
                    document.documentElement.classList.add('is-dragging')
                    // apply grabbing to container temporarily
                    Array.from(clocksContainer.children).forEach(c => (c as HTMLElement).style.cursor = 'grabbing')
                },
                onEnd: (evt) => {
                    document.documentElement.classList.remove('is-dragging')
                    Array.from(clocksContainer.children).forEach(c => (c as HTMLElement).style.cursor = 'grab')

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
            const timeEl = this.el.querySelector<HTMLElement>(`#world-clock-time-${tz.id}`)
            const dateEl = this.el.querySelector<HTMLElement>(`#world-clock-date-${tz.id}`)

            if (timeEl && dateEl) {
                try {
                    // We only want HH:MM for world clocks usually to keep it cleaner
                    const options: Intl.DateTimeFormatOptions = {
                        timeZone: tz.timezone,
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false // Force 24h format for simplicity, or we could respect global settings
                    }
                    const timeStr = new Intl.DateTimeFormat(undefined, options).format(now)

                    const dateOptions: Intl.DateTimeFormatOptions = {
                        timeZone: tz.timezone,
                        month: 'short',
                        day: 'numeric'
                    }
                    const dateStr = new Intl.DateTimeFormat(undefined, dateOptions).format(now)

                    timeEl.textContent = timeStr
                    dateEl.textContent = dateStr

                    const parts = new Intl.DateTimeFormat('en', { timeZone: tz.timezone, timeZoneName: 'shortOffset' }).formatToParts(now)
                    const offsetPart = parts.find(p => p.type === 'timeZoneName')?.value
                    if (offsetPart) {
                        const offsetEl = this.el.querySelector<HTMLElement>(`#world-clock-offset-${tz.id}`)
                        if (offsetEl) offsetEl.textContent = offsetPart.replace('GMT', 'UTC')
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

    destroy(): void {
        if (this.timer) clearInterval(this.timer)
        if (this.sortable) {
            this.sortable.destroy()
            this.sortable = null
        }
    }
}
