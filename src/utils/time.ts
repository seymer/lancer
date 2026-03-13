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

export function formatWeek(d: Date): string {
  return WEEKS[d.getDay()]
}

export function getWeekNumber(d: Date): number {
  const jan1 = new Date(d.getFullYear(), 0, 1)
  return Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7)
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
