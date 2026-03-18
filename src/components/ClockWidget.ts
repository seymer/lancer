import type { AppSettings } from '../types'
import {
  formatTime,
  formatDate,
  formatWeek,
  getWeekNumber,
  getDayOfYear,
  getDaysInYear,
  getYearProgress,
  getGreetingPeriod,
} from '../utils/time'
import type { TimeFormat } from '../utils/time'
import { t, getLocale } from '../i18n'

export class ClockWidget {
  private el: HTMLElement
  private timer: ReturnType<typeof setInterval> | null = null
  private getSettings: () => AppSettings
  private cachedAutoFormat: TimeFormat | null = null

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
      <div class="clock-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <div class="clock-greeting" id="clockGreeting" style="margin-bottom: 0;"></div>
        <div class="clock-utc" id="clockUtc" style="font-family: var(--font-mono); font-size: 10px; color: var(--text3); letter-spacing: .05em;"></div>
      </div>
      <div class="clock-time" id="clockTime" title="">--:--:--</div>
      <div class="clock-date" id="clockDate">---</div>
      <div class="clock-divider"></div>
      <div class="clock-meta">
        <div class="clock-meta-item">
          <span class="clock-meta-label">${t('clockWeekdayLabel')}</span>
          <span class="clock-meta-value" id="clockWeek">---</span>
        </div>
        <div class="clock-meta-item">
          <span class="clock-meta-label">${t('clockWeekNumLabel')}</span>
          <span class="clock-meta-value" id="clockWeekNum">--</span>
        </div>
        <div class="clock-meta-item">
          <span class="clock-meta-label">${t('clockDayOfYear')}</span>
          <span class="clock-meta-value" id="clockDayOfYear">--/---</span>
        </div>
      </div>
      <div class="clock-meta clock-meta-year-row">
        <div class="clock-meta-item clock-meta-progress clock-meta-progress-full">
          <span class="clock-meta-label">${t('clockYearProgress')}</span>
          <div class="clock-progress-wrap">
            <div class="clock-progress-bar"><div class="clock-progress-bar-fill" id="clockProgressBar"></div></div>
            <span class="clock-meta-value" id="clockProgressPct">--%</span>
          </div>
        </div>
      </div>
    `
    return el
  }

  private tick(): void {
    const settings = this.getSettings()
    this.el.style.display = settings.clockVisible ? '' : 'none'
    if (settings.clockFormat === 'auto' && this.cachedAutoFormat === null) {
      const resolved = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions() as unknown as Record<string, unknown>
      const hc = resolved.hourCycle as string | undefined
      this.cachedAutoFormat = (hc === 'h23' || hc === 'h24') ? '24h' : '12h'
    }
    const format = (settings.clockFormat === 'auto' ? (this.cachedAutoFormat ?? '12h') : settings.clockFormat) as TimeFormat
    const now = new Date()
    const locale = getLocale()
    const period = getGreetingPeriod(now)
    const greetingKey = `clockGreeting${period.charAt(0).toUpperCase() + period.slice(1)}` as 'clockGreetingMorning' | 'clockGreetingAfternoon' | 'clockGreetingEvening' | 'clockGreetingNight'

    const greetingEl = this.el.querySelector<HTMLElement>('#clockGreeting')
    const utcEl = this.el.querySelector<HTMLElement>('#clockUtc')
    const timeEl = this.el.querySelector<HTMLElement>('#clockTime')
    const dateEl = this.el.querySelector<HTMLElement>('#clockDate')
    const weekEl = this.el.querySelector<HTMLElement>('#clockWeek')
    const weekNumEl = this.el.querySelector<HTMLElement>('#clockWeekNum')
    const dayOfYearEl = this.el.querySelector<HTMLElement>('#clockDayOfYear')
    const progressBarEl = this.el.querySelector<HTMLElement>('#clockProgressBar')
    const progressPctEl = this.el.querySelector<HTMLElement>('#clockProgressPct')

    if (greetingEl) greetingEl.textContent = t(greetingKey)
    if (utcEl) {
      const utcStr = now.toISOString().substring(11, 16) // "HH:mm" from "YYYY-MM-DDTHH:mm:ss.sssZ"
      utcEl.textContent = `UTC ${utcStr}`
    }
    if (timeEl) {
      timeEl.textContent = formatTime(now, format)
      timeEl.title = `Unix: ${Math.floor(now.getTime() / 1000)}`
    }
    if (dateEl) dateEl.textContent = formatDate(now)
    if (weekEl) weekEl.textContent = formatWeek(now, locale)
    if (weekNumEl) weekNumEl.textContent = `W${getWeekNumber(now)}`
    if (dayOfYearEl) dayOfYearEl.textContent = `${getDayOfYear(now)}/${getDaysInYear(now)}`
    const pct = getYearProgress(now)
    if (progressBarEl) progressBarEl.style.width = `${pct}%`
    if (progressPctEl) progressPctEl.textContent = `${pct}%`
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }

  destroy(): void {
    if (this.timer) clearInterval(this.timer)
  }
}
