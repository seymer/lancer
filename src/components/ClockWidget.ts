import type { AppSettings } from '../types'
import { formatTime, formatDate, formatWeek, getWeekNumber } from '../utils/time'
import type { TimeFormat } from '../utils/time'

export class ClockWidget {
  private el: HTMLElement
  private timer: ReturnType<typeof setInterval> | null = null
  private getSettings: () => AppSettings

  constructor(getSettings: () => AppSettings) {
    this.getSettings = getSettings
    this.el = this.build()
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-clock'
    el.innerHTML = `
      <div class="clock-time" id="clockTime">--:--:--</div>
      <div class="clock-date" id="clockDate">---</div>
      <div class="clock-divider"></div>
      <div class="clock-meta">
        <div class="clock-meta-item">
          <span class="clock-meta-label">星期</span>
          <span class="clock-meta-value" id="clockWeek">---</span>
        </div>
        <div class="clock-meta-item">
          <span class="clock-meta-label">周次</span>
          <span class="clock-meta-value" id="clockWeekNum">--</span>
        </div>
      </div>
    `
    return el
  }

  private tick(): void {
    const settings = this.getSettings()
    this.el.style.display = settings.clockVisible ? '' : 'none'
    const format = (settings.clockFormat === 'auto' ? '12h' : settings.clockFormat) as TimeFormat
    const now = new Date()
    const timeEl = this.el.querySelector<HTMLElement>('#clockTime')
    const dateEl = this.el.querySelector<HTMLElement>('#clockDate')
    const weekEl = this.el.querySelector<HTMLElement>('#clockWeek')
    const weekNumEl = this.el.querySelector<HTMLElement>('#clockWeekNum')
    if (timeEl) timeEl.textContent = formatTime(now, format)
    if (dateEl) dateEl.textContent = formatDate(now)
    if (weekEl) weekEl.textContent = formatWeek(now)
    if (weekNumEl) weekNumEl.textContent = `W${getWeekNumber(now)}`
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }

  destroy(): void {
    if (this.timer) clearInterval(this.timer)
  }
}
