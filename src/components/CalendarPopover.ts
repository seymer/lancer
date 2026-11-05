import { getLocale } from '../i18n'
import { getHolidays } from '../data/holidays'
import type { HolidayLocale } from '../data/holidays'

export class CalendarPopover {
  private el: HTMLElement
  private viewDate: Date
  private holidays: [string, string][] = []
  private onClickOutside: ((e: MouseEvent) => void) | null = null

  constructor() {
    this.viewDate = new Date()
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'calendar-popover'
    el.addEventListener('click', e => e.stopPropagation())
    return el
  }

  private render(): void {
    const year = this.viewDate.getFullYear()
    const month = this.viewDate.getMonth()
    const today = new Date()

    const locale = getLocale()
    const monthName = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(this.viewDate)

    const weekdays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(2024, 0, i + 1) // 2024-01-01 is Monday
      return new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(d)
    })

    const firstDay = new Date(year, month, 1).getDay()
    const offset = (firstDay + 6) % 7
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    // Build holiday lookup for this month
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`
    const holidayMap = new Map<number, string>()
    for (const [date, name] of this.holidays) {
      if (date.startsWith(monthStr)) {
        const day = parseInt(date.slice(8), 10)
        const existing = holidayMap.get(day)
        holidayMap.set(day, existing ? `${existing}\n${name}` : name)
      }
    }

    let cells = ''
    for (let i = 0; i < offset; i++) cells += '<span class="cal-day cal-empty"></span>'
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday = d === today.getDate() && month === today.getMonth() && year === today.getFullYear()
      const holiday = holidayMap.get(d)
      const cls = `cal-day${isToday ? ' cal-today' : ''}${holiday ? ' cal-holiday' : ''}`
      const title = holiday ? ` title="${holiday.replace(/"/g, '&quot;')}"` : ''
      cells += `<span class="${cls}"${title}>${d}</span>`
    }

    this.el.innerHTML = `
      <div class="cal-header">
        <button type="button" class="cal-nav" id="calPrev" aria-label="Previous month"><i class="ri-arrow-left-s-line"></i></button>
        <span class="cal-month">${monthName}</span>
        <button type="button" class="cal-nav" id="calNext" aria-label="Next month"><i class="ri-arrow-right-s-line"></i></button>
      </div>
      <div class="cal-weekdays">${weekdays.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
    `

    this.el.querySelector('#calPrev')!.addEventListener('click', () => {
      this.viewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() - 1, 1)
      this.render()
    })
    this.el.querySelector('#calNext')!.addEventListener('click', () => {
      this.viewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() + 1, 1)
      this.render()
    })
  }

  toggle(anchor: HTMLElement): void {
    if (this.el.classList.contains('visible')) {
      this.close()
      return
    }
    this.viewDate = new Date()
    this.holidays = getHolidays(getLocale() as HolidayLocale)
    this.render()

    const rect = anchor.getBoundingClientRect()
    this.el.style.top = `${rect.bottom + 8}px`
    this.el.style.right = `${window.innerWidth - rect.right}px`
    this.el.classList.add('visible')

    this.onClickOutside = (e: MouseEvent) => {
      if (!this.el.contains(e.target as Node) && !anchor.contains(e.target as Node)) {
        this.close()
      }
    }
    setTimeout(() => {
      if (this.onClickOutside) document.addEventListener('click', this.onClickOutside)
    }, 0)
  }

  private close(): void {
    this.el.classList.remove('visible')
    if (this.onClickOutside) {
      document.removeEventListener('click', this.onClickOutside)
      this.onClickOutside = null
    }
  }
}
