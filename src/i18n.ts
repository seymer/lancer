/**
 * i18n: zh-CN, zh-TW, en, ja. Default follows browser; can switch in settings.
 * Locale JSON files are lazy-loaded from src/locales/ to reduce main bundle size.
 */

import type { LanguageSetting as LangSetting } from './types'

export type LocaleCode = 'zh-CN' | 'zh-TW' | 'en' | 'ja'

type Messages = Record<string, string>

const loaded: Partial<Record<LocaleCode, Messages>> = {}
let currentLocale: LocaleCode = 'zh-CN'

const loaders: Record<LocaleCode, () => Promise<Messages>> = {
  'zh-CN': () => import('./locales/zh-CN.json').then(m => m.default ?? m),
  'zh-TW': () => import('./locales/zh-TW.json').then(m => m.default ?? m),
  'en': () => import('./locales/en.json').then(m => m.default ?? m),
  'ja': () => import('./locales/ja.json').then(m => m.default ?? m),
}

async function ensureLoaded(locale: LocaleCode): Promise<Messages> {
  if (loaded[locale]) return loaded[locale]!
  loaded[locale] = await loaders[locale]()
  return loaded[locale]!
}

/** Detect locale from browser (for initial default data when user has no saved data). */
export function detectBrowserLocale(): LocaleCode {
  const lang = navigator.language || (navigator as { userLanguage?: string }).userLanguage || ''
  const lower = lang.toLowerCase()
  if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk') || lower === 'zh-hant') return 'zh-TW'
  if (lower.startsWith('zh')) return 'zh-CN'
  if (lower.startsWith('ja')) return 'ja'
  return 'en'
}

/** 根据设置解析当前使用的语言（供 initLocale 调用） */
export function resolveLocale(language: LangSetting): LocaleCode {
  if (language === 'auto') return detectBrowserLocale()
  return language
}

/** 初始化 / 更新当前语言（加载数据后或用户切换语言后调用） */
export async function initLocale(language: LangSetting): Promise<void> {
  currentLocale = resolveLocale(language)
  document.documentElement.lang = currentLocale
  // Preload current locale + zh-CN fallback in parallel
  await Promise.all([ensureLoaded(currentLocale), ensureLoaded('zh-CN')])
}

/** 获取当前语言代码 */
export function getLocale(): LocaleCode {
  return currentLocale
}

/** 翻译：key 为消息 key，params 为可选占位符，如 { name: 'GitHub' } */
export function t(key: string, params?: Record<string, string | number>): string {
  const msg = loaded[currentLocale]?.[key] ?? loaded['zh-CN']?.[key] ?? key
  if (!params) return msg
  return msg.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`))
}

/** 获取翻译后的城市名称（如果是默认城市名称） */
export function getTranslatedCity(label: string): string {
  const map: Record<string, string> = {
    'Beijing': t('cityBeijing'),
    'Shanghai': t('cityShanghai'),
    'Hong Kong': t('cityHongKong'),
    'Taipei': t('cityTaipei'),
    'Tokyo': t('cityTokyo'),
    'Seoul': t('citySeoul'),
    'Singapore': t('citySingapore'),
    'Bangkok': t('cityBangkok'),
    'Dubai': t('cityDubai'),
    'Moscow': t('cityMoscow'),
    'Istanbul': t('cityIstanbul'),
    'Paris': t('cityParis'),
    'London': t('cityLondon'),
    'Berlin': t('cityBerlin'),
    'Rome': t('cityRome'),
    'New York': t('cityNewYork'),
    'Los Angeles': t('cityLosAngeles'),
    'Chicago': t('cityChicago'),
    'San Francisco': t('citySanFrancisco'),
    'San Jose': t('citySanJose'),
    'Seattle': t('citySeattle'),
    'Osaka': t('cityOsaka'),
    'Hanoi': t('cityHanoi'),
    'Jakarta': t('cityJakarta'),
    'Manila': t('cityManila'),
    'Kuala Lumpur': t('cityKualaLumpur'),
    'Mumbai': t('cityMumbai'),
    'Delhi': t('cityDelhi'),
    'Riyadh': t('cityRiyadh'),
    'Tel Aviv': t('cityTelAviv'),
    'Athens': t('cityAthens'),
    'Madrid': t('cityMadrid'),
    'Amsterdam': t('cityAmsterdam'),
    'Zurich': t('cityZurich'),
    'Vienna': t('cityVienna'),
    'Stockholm': t('cityStockholm'),
    'Dublin': t('cityDublin'),
    'Cairo': t('cityCairo'),
    'Johannesburg': t('cityJohannesburg'),
    'Washington DC': t('cityWashington'),
    'Boston': t('cityBoston'),
    'Miami': t('cityMiami'),
    'Denver': t('cityDenver'),
    'Phoenix': t('cityPhoenix'),
    'Las Vegas': t('cityLasVegas'),
    'Honolulu': t('cityHonolulu'),
    'Montreal': t('cityMontreal'),
    'Rio de Janeiro': t('cityRioDeJaneiro'),
    'Santiago': t('citySantiago'),
    'Toronto': t('cityToronto'),
    'Vancouver': t('cityVancouver'),
    'Mexico City': t('cityMexicoCity'),
    'São Paulo': t('citySaoPaulo'),
    'Buenos Aires': t('cityBuenosAires'),
    'Sydney': t('citySydney'),
    'Melbourne': t('cityMelbourne'),
    'Auckland': t('cityAuckland'),
    'worldClockCityLondon': t('cityLondon'),
    'worldClockCityTokyo': t('cityTokyo'),
    'worldClockCityNewYork': t('cityNewYork'),
    'worldClockCityParis': t('cityParis'),
  }
  return map[label] || label
}
