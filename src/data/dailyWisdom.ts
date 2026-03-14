/**
 * Quote of the day & on-this-day; built-in data, selected by date seed.
 */

const QUOTES_KEY = 'lancer_quotes'

export const DEFAULT_QUOTES: readonly { text: string; author?: string }[] = [
  { text: '知人者智，自知者明。胜人者有力，自胜者强。', author: '老子' },
  { text: '道可道，非常道；名可名，非常名。', author: '老子' },
  { text: '吾日三省吾身：为人谋而不忠乎？与朋友交而不信乎？传不习乎？', author: '曾子' },
  { text: '学而不思则罔，思而不学则殆。', author: '孔子' },
  { text: '己所不欲，勿施于人。', author: '孔子' },
  { text: '志不强者智不达，言不信者行不果。', author: '墨子' },
  { text: '千里之行，始于足下。', author: '老子' },
  { text: '不积跬步，无以至千里；不积小流，无以成江海。', author: '荀子' },
  { text: '君子和而不同，小人同而不和。', author: '孔子' },
  { text: '人无远虑，必有近忧。', author: '孔子' },
  { text: '逝者如斯夫，不舍昼夜。', author: '孔子' },
  { text: '天下难事，必作于易；天下大事，必作于细。', author: '老子' },
  { text: '知止而后有定，定而后能静，静而后能安。', author: '大学' },
  { text: '生于忧患，死于安乐。', author: '孟子' },
  { text: '得道多助，失道寡助。', author: '孟子' },
  { text: '穷则独善其身，达则兼济天下。', author: '孟子' },
  { text: '非淡泊无以明志，非宁静无以致远。', author: '诸葛亮' },
  { text: '人生天地之间，若白驹过隙，忽然而已。', author: '庄子' },
  { text: '吾生也有涯，而知也无涯。', author: '庄子' },
  { text: '君子之交淡若水，小人之交甘若醴。', author: '庄子' },
  { text: '路漫漫其修远兮，吾将上下而求索。', author: '屈原' },
  { text: '博学之，审问之，慎思之，明辨之，笃行之。', author: '中庸' },
  { text: '三人行，必有我师焉。择其善者而从之，其不善者而改之。', author: '孔子' },
  { text: '知之为知之，不知为不知，是知也。', author: '孔子' },
  { text: 'The unexamined life is not worth living.', author: 'Socrates' },
  { text: 'Know thyself.', author: 'Ancient Greek' },
  { text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Aristotle' },
]

export function getQuotes(): { text: string; author?: string }[] {
  const raw = localStorage.getItem(QUOTES_KEY)
  if (!raw) return [...DEFAULT_QUOTES]
  try {
    return JSON.parse(raw)
  } catch {
    return [...DEFAULT_QUOTES]
  }
}

export function saveQuotes(quotes: { text: string; author?: string }[]): void {
  localStorage.setItem(QUOTES_KEY, JSON.stringify(quotes))
}

export const QUOTES = DEFAULT_QUOTES

/** On-this-day: { month, day, text } */
export const ON_THIS_DAY: readonly { m: number; d: number; text: string }[] = [
  { m: 1, d: 1, text: '1912年 中华民国成立，孙中山就任临时大总统。' },
  { m: 1, d: 4, text: '1643年 牛顿诞辰。' },
  { m: 1, d: 8, text: '1942年 霍金诞辰。' },
  { m: 1, d: 11, text: '1922年 胰岛素首次用于治疗糖尿病。' },
  { m: 2, d: 11, text: '1847年 爱迪生诞辰。' },
  { m: 2, d: 15, text: '1564年 伽利略诞辰。' },
  { m: 2, d: 19, text: '1473年 哥白尼诞辰。' },
  { m: 3, d: 5, text: '1871年  Rosa Luxemburg 诞辰。' },
  { m: 3, d: 8, text: '1917年 俄国二月革命；国际妇女节。' },
  { m: 3, d: 14, text: '1879年 爱因斯坦诞辰；2018年 霍金逝世。' },
  { m: 3, d: 15, text: '前44年 恺撒遇刺。' },
  { m: 4, d: 15, text: '1452年 达·芬奇诞辰。' },
  { m: 4, d: 22, text: '1870年 列宁诞辰。' },
  { m: 4, d: 23, text: '1616年 莎士比亚逝世。' },
  { m: 5, d: 4, text: '1919年 五四运动。' },
  { m: 5, d: 5, text: '1818年 马克思诞辰。' },
  { m: 5, d: 15, text: '1905年 拉斯维加斯建市。' },
  { m: 6, d: 5, text: '1972年 世界环境日确立。' },
  { m: 6, d: 23, text: '1894年 国际奥林匹克委员会成立。' },
  { m: 7, d: 4, text: '1776年 美国独立宣言通过。' },
  { m: 7, d: 20, text: '1969年 人类首次登月。' },
  { m: 8, d: 6, text: '1945年 广岛原子弹。' },
  { m: 8, d: 15, text: '1945年 日本宣布无条件投降。' },
  { m: 9, d: 10, text: '中国教师节。' },
  { m: 9, d: 28, text: '孔子诞辰纪念日。' },
  { m: 10, d: 1, text: '1949年 中华人民共和国成立。' },
  { m: 10, d: 10, text: '1911年 辛亥革命武昌起义。' },
  { m: 10, d: 24, text: '联合国日。' },
  { m: 11, d: 9, text: '1989年 柏林墙开放。' },
  { m: 11, d: 12, text: '1866年 孙中山诞辰。' },
  { m: 12, d: 10, text: '诺贝尔奖颁奖日。' },
  { m: 12, d: 18, text: '1865年 美国废除奴隶制。' },
  { m: 12, d: 25, text: '圣诞节。' },
  { m: 12, d: 26, text: '1893年 毛泽东诞辰。' },
]

export function pickIndexByDate(length: number, seedPrefix = ''): number {
  if (length <= 0) return 0
  const today = new Date().toISOString().slice(0, 10) + seedPrefix
  let hash = 0
  for (let i = 0; i < today.length; i++) {
    hash = (hash * 31 + today.charCodeAt(i)) >>> 0
  }
  return hash % length
}

export function getQuoteOfDay(): { text: string; author?: string } {
  const quotes = getQuotes()
  const i = pickIndexByDate(quotes.length)
  return { ...quotes[i] }
}

export function getOnThisDay(): string | null {
  const now = new Date()
  const m = now.getMonth() + 1
  const d = now.getDate()
  const candidates = ON_THIS_DAY.filter(e => e.m === m && e.d === d)
  if (candidates.length === 0) return null
  const i = pickIndexByDate(candidates.length, 'hist')
  return candidates[i].text
}
