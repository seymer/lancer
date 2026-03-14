const WEEKS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export type TimeFormat = 'auto' | '12h' | '24h'

/** 格式化时间。auto = en-US 12h；12h = 12 小时制 AM/PM；24h = 24 小时制 */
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

export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 星期几，locale 为 en 时用英文，否则用中文 */
export function formatWeek(d: Date, locale?: string): string {
  if (locale === 'en') {
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d)
  }
  return WEEKS[d.getDay()]
}

export function getWeekNumber(d: Date): number {
  const jan1 = new Date(d.getFullYear(), 0, 1)
  return Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7)
}

/** 今年第几天，1–366 */
export function getDayOfYear(d: Date): number {
  const jan1 = new Date(d.getFullYear(), 0, 1)
  return Math.ceil(((d.getTime() - jan1.getTime()) / 86400000) + 1)
}

/** 今年总天数（平年 365，闰年 366） */
export function getDaysInYear(d: Date): number {
  const y = d.getFullYear()
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365
}

/** 年度进度 0–100 */
export function getYearProgress(d: Date): number {
  const day = getDayOfYear(d)
  const total = getDaysInYear(d)
  return Math.round((day / total) * 100)
}

/** UTC 时间 HH:mm:ss */
export function formatTimeUTC(d: Date): string {
  return d.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** 时段：用于问候语 i18n key */
export function getGreetingPeriod(d: Date): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = d.getHours()
  if (h < 12) return 'morning'
  if (h < 18) return 'afternoon'
  if (h < 22) return 'evening'
  return 'night'
}

/** 顶栏日历用短格式（根据 lang：zh 为 "3月8日 周六"，en 为 "Sat, Mar 8"） */
export function formatCalendarMini(d: Date, lang: string): string {
  if (lang === 'zh-CN' || lang === 'zh-TW') {
    const week = WEEKS[d.getDay()]
    return `${d.getMonth() + 1}月${d.getDate()}日 ${week}`
  }
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-CN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(d)
}
