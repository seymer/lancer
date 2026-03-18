import { t } from '../i18n'

interface TimezoneConfig {
    id: string
    label: string
    timezone: string // 'Asia/Tokyo', 'Europe/Paris' etc
    offsetLabel: string // e.g. 'UTC+9'
}

const DEFAULT_TIMEZONES: TimezoneConfig[] = [
    { id: 'london', label: 'London', timezone: 'Europe/London', offsetLabel: 'UTC+0' },
    { id: 'tokyo', label: 'Tokyo', timezone: 'Asia/Tokyo', offsetLabel: 'UTC+9' },
    { id: 'newyork', label: 'New York', timezone: 'America/New_York', offsetLabel: 'UTC-5' },
    { id: 'paris', label: 'Paris', timezone: 'Europe/Paris', offsetLabel: 'UTC+1' },
]

export class WorldClockWidget {
    private el: HTMLElement
    private timer: ReturnType<typeof setInterval> | null = null

    constructor() {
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
        header.innerHTML = `<span class="widget-title">// ${t('worldClockTitle')}</span>`
        el.appendChild(header)

        // Clocks container
        const clocksContainer = document.createElement('div')
        clocksContainer.className = 'world-clocks-container'

        DEFAULT_TIMEZONES.forEach(tz => {
            const clockItem = document.createElement('div')
            clockItem.className = 'world-clock-item'
            clockItem.dataset.tzId = tz.id

            clockItem.innerHTML = `
        <div class="world-clock-info">
          <span class="world-clock-label">${tz.label}</span>
          <span class="world-clock-offset">${tz.offsetLabel}</span>
        </div>
        <div class="world-clock-time-container">
            <span class="world-clock-time" id="world-clock-time-${tz.id}">--:--</span>
            <span class="world-clock-date" id="world-clock-date-${tz.id}">---</span>
        </div>
      `
            clocksContainer.appendChild(clockItem)
        })

        el.appendChild(clocksContainer)

        return el
    }

    private tick(): void {
        const now = new Date()

        DEFAULT_TIMEZONES.forEach(tz => {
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
    }
}
