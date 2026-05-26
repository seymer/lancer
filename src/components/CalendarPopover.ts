import { getLocale } from '../i18n'
import type { LocaleCode } from '../i18n'

const ICS_URLS: Record<LocaleCode, string> = {
  'zh-CN': 'https://p24-calendars.icloud.com/holiday/CN_zh.ics',
  'zh-TW': 'https://p24-calendars.icloud.com/holiday/TW_zh.ics',
  'en': 'https://p24-calendars.icloud.com/holiday/US_en.ics',
  'ja': 'https://p24-calendars.icloud.com/holiday/JP_ja.ics',
}

const CACHE_KEY = 'lancer_holidays_cache'
const CACHE_TTL = 24 * 60 * 60 * 1000 // 1 day

interface Holiday { date: string; name: string } // date: "YYYY-MM-DD"

/** Parse .ics text into holiday entries */
function parseIcs(text: string): Holiday[] {
  const holidays: Holiday[] = []
  const events = text.split('BEGIN:VEVENT')
  for (let i = 1; i < events.length; i++) {
    const block = events[i]
    const dtMatch = block.match(/DTSTART;VALUE=DATE:(\d{4})(\d{2})(\d{2})/)
    const sumMatch = block.match(/SUMMARY:(.+)/)
    if (dtMatch && sumMatch) {
      holidays.push({
        date: `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}`,
        name: sumMatch[1].trim(),
      })
    }
  }
  return holidays
}

async function loadHolidays(locale: LocaleCode): Promise<Holiday[]> {
  const url = ICS_URLS[locale] || ICS_URLS['en']
  // Check cache
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) {
      const cache = JSON.parse(raw)
      if (cache.locale === locale && Date.now() - cache.ts < CACHE_TTL) {
        return cache.holidays
      }
    }
  } catch { /* ignore */ }

  try {
    const res = await fetch(url)
    if (!res.ok) return []
    const text = await res.text()
    const holidays = parseIcs(text)
    localStorage.setItem(CACHE_KEY, JSON.stringify({ locale, ts: Date.now(), holidays }))
    return holidays
  } catch {
    return []
  }
}

export class CalendarPopover {
  private el: HTMLElement
  private viewDate: Date
  private holidays: Holiday[] = []
  private holidaysLoaded = false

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
    for (const h of this.holidays) {
      if (h.date.startsWith(monthStr)) {
        const day = parseInt(h.date.slice(8), 10)
        const existing = holidayMap.get(day)
        holidayMap.set(day, existing ? `${existing}\n${h.name}` : h.name)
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
        <button type="button" class="cal-nav" id="calPrev"><i class="ri-arrow-left-s-line"></i></button>
        <span class="cal-month">${monthName}</span>
        <button type="button" class="cal-nav" id="calNext"><i class="ri-arrow-right-s-line"></i></button>
      </div>
      <div class="cal-weekdays">${weekdays.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
    `

    this.el.querySelector('#calPrev')!.addEventListener('click', () => {
      this.viewDate.setMonth(this.viewDate.getMonth() - 1)
      this.render()
    })
    this.el.querySelector('#calNext')!.addEventListener('click', () => {
      this.viewDate.setMonth(this.viewDate.getMonth() + 1)
      this.render()
    })
  }

  toggle(anchor: HTMLElement): void {
    if (this.el.classList.contains('visible')) {
      this.close()
      return
    }
    this.viewDate = new Date()
    this.render()

    // Load holidays async, re-render when ready
    if (!this.holidaysLoaded) {
      loadHolidays(getLocale()).then(h => {
        this.holidays = h
        this.holidaysLoaded = true
        if (this.el.classList.contains('visible')) this.render()
      })
    }

    const rect = anchor.getBoundingClientRect()
    this.el.style.top = `${rect.bottom + 8}px`
    this.el.style.right = `${window.innerWidth - rect.right}px`
    this.el.classList.add('visible')

    const onClickOutside = (e: MouseEvent) => {
      if (!this.el.contains(e.target as Node) && !anchor.contains(e.target as Node)) {
        this.close()
        document.removeEventListener('click', onClickOutside)
      }
    }
    setTimeout(() => document.addEventListener('click', onClickOutside), 0)
  }

  private close(): void {
    this.el.classList.remove('visible')
  }
}
