const WEEKS_ZH_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const WEEKS_ZH_TW = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']

export type TimeFormat = 'auto' | '12h' | '24h'

/** Format time. auto = en-US 12h; 12h = 12-hour AM/PM; 24h = 24-hour */
export function formatTime(d: Date, format: TimeFormat = '24h'): string {
  if (format === '24h') {
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map(n => String(n).padStart(2, '0'))
      .join(':')
  }
  const h = d.getHours()
  const m = d.getMinutes()
  const s = d.getSeconds()
  const pm = h >= 12
  const h12 = h % 12 || 12
  const ms = [String(h12), String(m).padStart(2, '0'), String(s).padStart(2, '0')].join(':')
  return ms + (pm ? ' PM' : ' AM')
}

/** Compact relative time ("3 分钟前" / "yesterday"), capped so labels never grow long enough to clip. */
export function formatRelativeTime(ts: number, lang: string, now: number = Date.now()): string {
  const diff = ts - now
  const abs = Math.abs(diff)
  const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' })
  if (abs < MIN) return rtf.format(0, 'second')
  if (abs < HOUR) return rtf.format(Math.round(diff / MIN), 'minute')
  if (abs < DAY) return rtf.format(Math.round(diff / HOUR), 'hour')
  if (abs < 7 * DAY) return rtf.format(Math.round(diff / DAY), 'day')
  if (abs < 30 * DAY) return rtf.format(Math.round(diff / (7 * DAY)), 'week')
  // Past a month, a short absolute date is more stable than "11 个月前" etc.
  return new Intl.DateTimeFormat(lang, { month: 'numeric', day: 'numeric' }).format(new Date(ts))
}

/**
 * Apple Notes-style list timestamp: clock time for today, "yesterday" for the
 * previous day, weekday within a week, then a short date.
 */
export function formatNoteDate(ts: number, lang: string, now: number = Date.now()): string {
  const d = new Date(ts)
  const n = new Date(now)
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dayDiff = Math.round((dayStart(n) - dayStart(d)) / 86_400_000)
  if (dayDiff <= 0) {
    return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  }
  if (dayDiff === 1) {
    return new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' }).format(-1, 'day')
  }
  if (dayDiff < 7) return new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(d)
  if (d.getFullYear() === n.getFullYear()) {
    return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }).format(d)
  }
  return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'numeric', day: 'numeric' }).format(d)
}

/** Full local date + time for the note editor meta line. */
export function formatNoteTimestamp(ts: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts))
}

export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Weekday: use Intl for en/ja, Traditional Chinese for zh-TW, Simplified for zh-CN */
export function formatWeek(d: Date, locale?: string): string {
  if (locale === 'en') return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d)
  if (locale === 'ja') return new Intl.DateTimeFormat('ja-JP', { weekday: 'short' }).format(d)
  if (locale === 'zh-TW') return WEEKS_ZH_TW[d.getDay()]
  return WEEKS_ZH_CN[d.getDay()]
}

/** ISO 8601 week number (week starts Monday, first week contains first Thursday) */
export function getWeekNumber(d: Date): number {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  date.setDate(date.getDate() + 3 - ((date.getDay() + 6) % 7))
  const week1 = new Date(date.getFullYear(), 0, 4)
  return 1 + Math.round(((date.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7)
}

/** Day of year, 1–366 */
export function getDayOfYear(d: Date): number {
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const jan1 = new Date(d.getFullYear(), 0, 1)
  return Math.floor((day.getTime() - jan1.getTime()) / 86400000) + 1
}

/** Total days in year (365 or 366) */
export function getDaysInYear(d: Date): number {
  const y = d.getFullYear()
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365
}

/** Year progress 0–100 */
export function getYearProgress(d: Date): number {
  const day = getDayOfYear(d)
  const total = getDaysInYear(d)
  return Math.round((day / total) * 100)
}

/** Time period for greeting i18n key */
export function getGreetingPeriod(d: Date): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = d.getHours()
  if (h < 12) return 'morning'
  if (h < 18) return 'afternoon'
  if (h < 22) return 'evening'
  return 'night'
}

/** Short date for top bar (zh: "M月D日 周X"; en/ja: Intl short) */
export function formatCalendarMini(d: Date, lang: string): string {
  if (lang === 'zh-CN' || lang === 'zh-TW') {
    const week = lang === 'zh-TW' ? WEEKS_ZH_TW[d.getDay()] : WEEKS_ZH_CN[d.getDay()]
    return `${d.getMonth() + 1}月${d.getDate()}日 ${week}`
  }
  const locale = lang === 'en' ? 'en-US' : lang === 'ja' ? 'ja-JP' : 'zh-CN'
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(d)
}
