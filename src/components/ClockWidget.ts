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
  private cachedGreeting: string | null = null
  private cachedCalendar: string | null = null
  private elements!: {
    greeting: HTMLElement
    time: HTMLElement
    date: HTMLElement
    week: HTMLElement
    weekNum: HTMLElement
    dayOfYear: HTMLElement
    progressBar: HTMLElement
    progressPct: HTMLElement
  }

  constructor(getSettings: () => AppSettings) {
    this.getSettings = getSettings
    this.el = this.build()
    this.elements = {
      greeting: this.el.querySelector<HTMLElement>('#clockGreeting')!,
      time: this.el.querySelector<HTMLElement>('#clockTime')!,
      date: this.el.querySelector<HTMLElement>('#clockDate')!,
      week: this.el.querySelector<HTMLElement>('#clockWeek')!,
      weekNum: this.el.querySelector<HTMLElement>('#clockWeekNum')!,
      dayOfYear: this.el.querySelector<HTMLElement>('#clockDayOfYear')!,
      progressBar: this.el.querySelector<HTMLElement>('#clockProgressBar')!,
      progressPct: this.el.querySelector<HTMLElement>('#clockProgressPct')!,
    }
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-clock'
    el.innerHTML = `
      <div class="clock-greeting" id="clockGreeting"></div>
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
    if (!settings.clockVisible) {
      this.el.style.display = 'none'
      return
    }
    this.el.style.display = ''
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
    const greetingCacheKey = `${locale}:${greetingKey}`

    if (this.cachedGreeting !== greetingCacheKey) {
      this.elements.greeting.textContent = t(greetingKey)
      this.cachedGreeting = greetingCacheKey
    }
    this.elements.time.textContent = formatTime(now, format)
    this.elements.time.title = `Unix: ${Math.floor(now.getTime() / 1000)}`

    const calendarCacheKey = `${locale}:${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`
    if (this.cachedCalendar !== calendarCacheKey) {
      this.elements.date.textContent = formatDate(now)
      this.elements.week.textContent = formatWeek(now, locale)
      this.elements.weekNum.textContent = `W${getWeekNumber(now)}`
      this.elements.dayOfYear.textContent = `${getDayOfYear(now)}/${getDaysInYear(now)}`
      const pct = getYearProgress(now)
      this.elements.progressBar.style.transform = `scaleX(${pct / 100})`
      this.elements.progressPct.textContent = `${pct}%`
      this.cachedCalendar = calendarCacheKey
    }
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }

  destroy(): void {
    if (this.timer) clearInterval(this.timer)
  }
}
