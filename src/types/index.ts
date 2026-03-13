export interface NavItem {
  id: string
  name: string
  url: string
  desc: string
  icon: IconConfig
  /** 当 icon.type === 'auto' 时，该卡片使用的图标源；未设则用全局 settings.faviconSource */
  faviconSource?: FaviconSource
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

/** 点击导航/快捷链接时：新标签页打开 或 当前窗口打开 */
export type OpenLinkIn = 'newTab' | 'currentTab'

/** 卡片「自动图标」使用的 logo 源（仅影响 icon 类型为 auto 的卡片） */
export type FaviconSource =
  | 'iconhorse'   // https://icon.horse/icon/{domain}
  | 'google_s2'   // https://s2.googleusercontent.com/s2/favicons?domain=...
  | 'google_www'  // https://www.google.com/s2/favicons?domain=...

/** 时钟时间格式：自动(en-US) / 12 小时制 / 24 小时制 */
export type ClockFormat = 'auto' | '12h' | '24h'

export interface AppSettings {
  searchEngine: string
  faviconProxy: string
  /** 卡片自动图标（favicon）来源，用户可切换 */
  faviconSource: FaviconSource
  theme: 'dark' | 'light'
  gridBg: boolean
  cardSize: CardSize
  iconStyle: RemixIconStyle
  /** 界面语言：跟随系统 或 简体/繁体/英文 */
  language: LanguageSetting
  /** 打开链接：新标签页 或 当前窗口 */
  openLinkIn: OpenLinkIn
  /** 是否显示侧栏时钟 */
  clockVisible: boolean
  /** 时钟时间格式 */
  clockFormat: ClockFormat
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

/** 待读列表：单条（未分组） */
export interface ReadLaterItem {
  id: string
  url: string
  title: string
  addedAt: number
}

/** 待读列表：一组（一次保存的多个 tab） */
export interface ReadLaterGroup {
  id: string
  name?: string
  addedAt: number
  items: { id: string; url: string; title: string }[]
}

export interface ReadLaterData {
  ungrouped: ReadLaterItem[]
  groups: ReadLaterGroup[]
}
