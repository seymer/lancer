export interface NavItem {
  id: string
  name: string
  url: string
  desc: string
  icon: IconConfig
  createdAt: number
}

export interface IconConfig {
  type: 'remix' | 'auto' | 'upload' | 'text'  // remix = RemixIcon 类名
  value: string   // RemixIcon 类名 ri-xxx / base64 / 首字母
  color: string   // 背景色 hex
}

export interface NavGroup {
  id: string
  name: string
  collapsed: boolean
  order: number
  items: NavItem[]
}

export type CardSize = 's' | 'm' | 'l'

export type RemixIconStyle = 'line' | 'fill'

export type LanguageSetting = 'auto' | 'zh-CN' | 'zh-TW' | 'en'

export interface AppSettings {
  searchEngine: string
  faviconProxy: string
  theme: 'dark' | 'light'
  gridBg: boolean
  cardSize: CardSize
  iconStyle: RemixIconStyle
  /** 界面语言：跟随系统 或 简体/繁体/英文 */
  language: LanguageSetting
}

export interface AppData {
  version: string
  groups: NavGroup[]
  settings: AppSettings
}

export interface NoteItem {
  id: string
  text: string
  done: boolean
  createdAt: number
}

export interface QuickLink {
  id: string
  name: string
  url: string
  icon: string  // RemixIcon class name
  favorite?: boolean
}

export type QuickLinksMode = 'more' | 'favorites' | 'hidden'
