/**
 * Quote of the day & on-this-day; built-in data, selected by date seed.
 * Quotes and historical events are locale-aware.
 */

import type { LocaleCode } from '../i18n'

type Quote = { text: string; author?: string }
type OnThisDayEntry = { m: number; d: number; text: string }

const QUOTES_KEY = 'lancer_quotes'

const DEFAULT_QUOTES_BY_LOCALE: Record<LocaleCode, readonly Quote[]> = {
  'zh-CN': [
    { text: '学而不思则罔，思而不学则殆。', author: '孔子' },
    { text: '千里之行，始于足下。', author: '老子' },
    { text: '己所不欲，勿施于人。', author: '孔子' },
    { text: '不积跬步，无以至千里；不积小流，无以成江海。', author: '荀子' },
    { text: '生于忧患，死于安乐。', author: '孟子' },
    { text: '知人者智，自知者明。胜人者有力，自胜者强。', author: '老子' },
    { text: '路漫漫其修远兮，吾将上下而求索。', author: '屈原' },
    { text: '非淡泊无以明志，非宁静无以致远。', author: '诸葛亮' },
    { text: '穷则独善其身，达则兼济天下。', author: '孟子' },
    { text: '三人行，必有我师焉。', author: '孔子' },
  ],
  'zh-TW': [
    { text: '學而不思則罔，思而不學則殆。', author: '孔子' },
    { text: '千里之行，始於足下。', author: '老子' },
    { text: '己所不欲，勿施於人。', author: '孔子' },
    { text: '不積跬步，無以至千里；不積小流，無以成江海。', author: '荀子' },
    { text: '生於憂患，死於安樂。', author: '孟子' },
    { text: '知人者智，自知者明。勝人者有力，自勝者強。', author: '老子' },
    { text: '路漫漫其修遠兮，吾將上下而求索。', author: '屈原' },
    { text: '非淡泊無以明志，非寧靜無以致遠。', author: '諸葛亮' },
    { text: '窮則獨善其身，達則兼善天下。', author: '孟子' },
    { text: '三人行，必有我師焉。', author: '孔子' },
  ],
  'en': [
    { text: 'The unexamined life is not worth living.', author: 'Socrates' },
    { text: 'I think, therefore I am.', author: 'René Descartes' },
    { text: 'The only thing we have to fear is fear itself.', author: 'Franklin D. Roosevelt' },
    { text: 'In the middle of difficulty lies opportunity.', author: 'Albert Einstein' },
    { text: 'To be yourself in a world that is constantly trying to make you something else is the greatest accomplishment.', author: 'Ralph Waldo Emerson' },
    { text: 'The journey of a thousand miles begins with a single step.', author: 'Lao Tzu' },
    { text: 'Not all those who wander are lost.', author: 'J.R.R. Tolkien' },
    { text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Aristotle' },
    { text: 'Stay hungry, stay foolish.', author: 'Steve Jobs' },
    { text: 'The only way to do great work is to love what you do.', author: 'Steve Jobs' },
  ],
  'ja': [
    { text: '七転び八起き。', author: 'ことわざ' },
    { text: '石の上にも三年。', author: 'ことわざ' },
    { text: '急がば回れ。', author: 'ことわざ' },
    { text: '継続は力なり。', author: 'ことわざ' },
    { text: '初心忘るべからず。', author: '世阿弥' },
    { text: '為せば成る、為さねば成らぬ何事も。', author: '上杉鷹山' },
    { text: '千里の道も一歩から。', author: '老子' },
    { text: '人を知る者は智なり、自ら知る者は明なり。', author: '老子' },
    { text: '己の欲せざる所は、人に施すこと勿れ。', author: '孔子' },
    { text: '学びて思わざれば則ち罔し、思いて学ばざれば則ち殆し。', author: '孔子' },
  ],
}

export function getDefaultQuotesByLocale(locale: LocaleCode): Quote[] {
  return [...(DEFAULT_QUOTES_BY_LOCALE[locale] ?? DEFAULT_QUOTES_BY_LOCALE['en'])]
}

export function getQuotes(locale: LocaleCode = 'en'): Quote[] {
  const raw = localStorage.getItem(QUOTES_KEY)
  if (!raw) return getDefaultQuotesByLocale(locale)
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return getDefaultQuotesByLocale(locale)
    const quotes = parsed.filter(
      (q): q is Quote => !!q && typeof q === 'object'
        && typeof (q as { text?: unknown }).text === 'string'
        && ((q as { author?: unknown }).author === undefined || typeof (q as { author?: unknown }).author === 'string'),
    )
    return quotes.length > 0 ? quotes : getDefaultQuotesByLocale(locale)
  } catch {
    return getDefaultQuotesByLocale(locale)
  }
}

/** Returns quotes to show in the manage modal: saved list if any, else locale-specific defaults. */
export const getQuotesForEditing = getQuotes

export function saveQuotes(quotes: { text: string; author?: string }[]): void {
  localStorage.setItem(QUOTES_KEY, JSON.stringify(quotes))
}

const ON_THIS_DAY_BY_LOCALE: Record<LocaleCode, readonly OnThisDayEntry[]> = {
  'zh-CN': [
    { m: 1, d: 1, text: '1912年 中华民国成立。' },
    { m: 1, d: 4, text: '1643年 牛顿诞辰。' },
    { m: 1, d: 8, text: '1942年 霍金诞辰。' },
    { m: 2, d: 11, text: '1847年 爱迪生诞辰。' },
    { m: 2, d: 15, text: '1564年 伽利略诞辰。' },
    { m: 2, d: 19, text: '1473年 哥白尼诞辰。' },
    { m: 3, d: 8, text: '国际妇女节。' },
    { m: 3, d: 14, text: '1879年 爱因斯坦诞辰。' },
    { m: 4, d: 15, text: '1452年 达·芬奇诞辰。' },
    { m: 4, d: 23, text: '1616年 莎士比亚逝世。' },
    { m: 5, d: 4, text: '1919年 五四运动。' },
    { m: 5, d: 5, text: '1818年 马克思诞辰。' },
    { m: 6, d: 5, text: '世界环境日。' },
    { m: 7, d: 4, text: '1776年 美国独立宣言通过。' },
    { m: 7, d: 20, text: '1969年 人类首次登月。' },
    { m: 9, d: 10, text: '中国教师节。' },
    { m: 10, d: 1, text: '1949年 中华人民共和国成立。' },
    { m: 10, d: 24, text: '联合国日。' },
    { m: 11, d: 9, text: '1989年 柏林墙开放。' },
    { m: 12, d: 10, text: '诺贝尔奖颁奖日。' },
    { m: 12, d: 25, text: '圣诞节。' },
  ],
  'zh-TW': [
    { m: 1, d: 1, text: '1912年 中華民國成立。' },
    { m: 1, d: 4, text: '1643年 牛頓誕辰。' },
    { m: 1, d: 8, text: '1942年 霍金誕辰。' },
    { m: 2, d: 11, text: '1847年 愛迪生誕辰。' },
    { m: 2, d: 15, text: '1564年 伽利略誕辰。' },
    { m: 3, d: 8, text: '國際婦女節。' },
    { m: 3, d: 14, text: '1879年 愛因斯坦誕辰。' },
    { m: 4, d: 15, text: '1452年 達文西誕辰。' },
    { m: 4, d: 23, text: '1616年 莎士比亞逝世。' },
    { m: 5, d: 5, text: '1818年 馬克思誕辰。' },
    { m: 6, d: 5, text: '世界環境日。' },
    { m: 7, d: 4, text: '1776年 美國獨立宣言通過。' },
    { m: 7, d: 20, text: '1969年 人類首次登月。' },
    { m: 9, d: 28, text: '教師節。' },
    { m: 10, d: 10, text: '1911年 辛亥革命。' },
    { m: 10, d: 24, text: '聯合國日。' },
    { m: 11, d: 9, text: '1989年 柏林圍牆開放。' },
    { m: 12, d: 10, text: '諾貝爾獎頒獎日。' },
    { m: 12, d: 25, text: '聖誕節。' },
  ],
  'en': [
    { m: 1, d: 1, text: 'New Year\'s Day.' },
    { m: 1, d: 4, text: '1643 — Isaac Newton was born.' },
    { m: 1, d: 8, text: '1942 — Stephen Hawking was born.' },
    { m: 1, d: 15, text: '1929 — Martin Luther King Jr. was born.' },
    { m: 2, d: 11, text: '1847 — Thomas Edison was born.' },
    { m: 2, d: 15, text: '1564 — Galileo Galilei was born.' },
    { m: 3, d: 8, text: 'International Women\'s Day.' },
    { m: 3, d: 14, text: '1879 — Albert Einstein was born.' },
    { m: 4, d: 15, text: '1452 — Leonardo da Vinci was born.' },
    { m: 4, d: 22, text: 'Earth Day.' },
    { m: 4, d: 23, text: '1616 — William Shakespeare died.' },
    { m: 5, d: 5, text: '1818 — Karl Marx was born.' },
    { m: 6, d: 5, text: 'World Environment Day.' },
    { m: 7, d: 4, text: '1776 — US Declaration of Independence.' },
    { m: 7, d: 20, text: '1969 — First Moon landing (Apollo 11).' },
    { m: 9, d: 21, text: 'International Day of Peace.' },
    { m: 10, d: 24, text: 'United Nations Day.' },
    { m: 11, d: 9, text: '1989 — The Berlin Wall fell.' },
    { m: 12, d: 10, text: 'Nobel Prize Ceremony.' },
    { m: 12, d: 25, text: 'Christmas Day.' },
  ],
  'ja': [
    { m: 1, d: 1, text: '元日。' },
    { m: 1, d: 4, text: '1643年 ニュートン誕生。' },
    { m: 1, d: 8, text: '1942年 ホーキング誕生。' },
    { m: 2, d: 11, text: '建国記念の日。' },
    { m: 2, d: 15, text: '1564年 ガリレオ誕生。' },
    { m: 3, d: 3, text: 'ひな祭り。' },
    { m: 3, d: 8, text: '国際女性デー。' },
    { m: 3, d: 14, text: '1879年 アインシュタイン誕生。' },
    { m: 4, d: 15, text: '1452年 レオナルド・ダ・ヴィンチ誕生。' },
    { m: 4, d: 23, text: '1616年 シェイクスピア死去。' },
    { m: 5, d: 5, text: 'こどもの日。' },
    { m: 6, d: 5, text: '世界環境デー。' },
    { m: 7, d: 4, text: '1776年 アメリカ独立宣言。' },
    { m: 7, d: 20, text: '1969年 人類初の月面着陸。' },
    { m: 9, d: 21, text: '国際平和デー。' },
    { m: 10, d: 24, text: '国連デー。' },
    { m: 11, d: 3, text: '文化の日。' },
    { m: 11, d: 9, text: '1989年 ベルリンの壁崩壊。' },
    { m: 12, d: 10, text: 'ノーベル賞授賞式。' },
    { m: 12, d: 25, text: 'クリスマス。' },
  ],
}

export function pickIndexByDate(length: number, seedPrefix = ''): number {
  if (length <= 0) return 0
  const today = new Date().toISOString().slice(0, 10) + seedPrefix
  let hash = 0
  for (let i = 0; i < today.length; i++) {
    hash = (hash * 31 + today.charCodeAt(i)) >>> 0
  }
  return hash % length
}

export function getQuoteOfDay(locale: LocaleCode = 'en'): Quote {
  const custom = getQuotes(locale)
  const isCustomized = localStorage.getItem(QUOTES_KEY) !== null
  const quotes = isCustomized ? custom : getDefaultQuotesByLocale(locale)
  const i = pickIndexByDate(quotes.length)
  return { ...quotes[i] }
}

export function getOnThisDay(locale: LocaleCode = 'en'): string | null {
  const entries = ON_THIS_DAY_BY_LOCALE[locale] ?? ON_THIS_DAY_BY_LOCALE['en']
  const now = new Date()
  const m = now.getMonth() + 1
  const d = now.getDate()
  const candidates = entries.filter(e => e.m === m && e.d === d)
  if (candidates.length === 0) return null
  const i = pickIndexByDate(candidates.length, 'hist')
  return candidates[i].text
}
