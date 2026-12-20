export interface NavItem {
  id: string
  name: string
  url: string
  desc: string
  icon: IconConfig
  /** When icon.type === 'auto', favicon source for this card; falls back to settings.faviconSource */
  faviconSource?: FaviconSource
  /** Override domain used to fetch favicon (e.g. public domain for an intranet service) */
  faviconDomain?: string
  createdAt: number
}

export interface IconConfig {
  type: 'remix' | 'auto' | 'upload' | 'text'  // remix = RemixIcon class name
  value: string   // RemixIcon class ri-xxx / base64 / initial letter
  color: string   // background hex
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

export type LanguageSetting = 'auto' | 'zh-CN' | 'zh-TW' | 'en' | 'ja'

/** When opening a link: new tab, current tab, or jump to an already-open tab */
export type OpenLinkIn = 'newTab' | 'currentTab' | 'focusTab'

/** Secondary confirmation policy */
export type ConfirmPolicy = 'all' | 'essential' | 'none'

/** Logo source for card auto icon (only when icon type is auto) */
export type FaviconSource =
  | 'iconhorse'    // https://icon.horse/icon/{domain}
  | 'google_s2'    // https://s2.googleusercontent.com/s2/favicons?domain=...
  | 'google_www'   // https://www.google.com/s2/favicons?domain=...
  | 'favicon_is'   // https://favicon.is/{domain}
  | 'favicon_im'   // https://favicon.im/{domain}

/** Clock format: auto (en-US) / 12h / 24h */
export type ClockFormat = 'auto' | '12h' | '24h'

/** Sidebar widget identifiers for ordering */
export type SidebarWidgetId = 'clock' | 'note' | 'bookmarkPick' | 'dailyWisdom' | 'readLater' | 'worldClock' | 'countdown'

export interface TimezoneConfig {
  id: string
  label: string
  timezone: string
}

export interface CountdownItem {
  id: string
  name: string
  date: string // YYYY-MM-DD; first occurrence for recurring items
  recurring?: 'yearly'
}

export interface AppSettings {
  searchEngine: string
  theme: 'dark' | 'light' | 'auto' | 'schedule'
  /** Dark window start/end for the scheduled theme, "HH:MM" local time */
  themeDarkStart: string
  themeDarkEnd: string
  gridBg: boolean
  cardSize: CardSize
  iconStyle: RemixIconStyle
  /** UI language: auto or zh-CN/zh-TW/en/ja */
  language: LanguageSetting
  /** Open links in new tab or current tab */
  openLinkIn: OpenLinkIn
  /** When to show secondary confirmation dialogs */
  confirmPolicy: ConfirmPolicy
  /** Opt-in cross-device sync for Read Later and calendar notes */
  syncEnabled: boolean
  /** Opt-in desktop notifications for calendar note reminders */
  notificationsEnabled: boolean
  /** Show sidebar clock */
  clockVisible: boolean
  /** Clock time format */
  clockFormat: ClockFormat
  /** Sidebar widget display order */
  sidebarOrder: SidebarWidgetId[]
  /** Hidden sidebar widgets (except clock visibility, which also respects clockVisible) */
  sidebarHidden: SidebarWidgetId[]
  worldClocks: TimezoneConfig[]
  worldClockViewMode?: 'grid' | 'list'
  countdowns: CountdownItem[]
  countdownViewMode?: 'grid' | 'list'
  countdownSortMode?: 'date' | 'manual'
}

export interface Workspace {
  id: string
  name: string
  icon?: string  // emoji or remix icon class
  createdAt: number
}

export interface WorkspaceData {
  groups: NavGroup[]
}

export interface AppData {
  version: string
  groups: NavGroup[]
  settings: AppSettings
}

export interface NoteItem {
  id: string
  text: string
  createdAt: number
  /** Last edit time; falls back to createdAt when absent. */
  updatedAt?: number
  /** Folder id; undefined belongs to the default "Notes" folder. */
  folderId?: string
  pinned?: boolean
  /** Set when the note sits in Recently Deleted. */
  deletedAt?: number
}

/** A user-created notebook folder for notes. */
export interface NoteFolder {
  id: string
  name: string
  createdAt: number
}

/** A note attached to a single calendar day (local date, YYYY-MM-DD). */
export interface CalendarNote {
  id: string
  date: string
  text: string
  createdAt: number
  /** Days before the date to remind: 0 = on the day. Empty = no reminders. */
  remindDays?: number[]
  /** Repeats on the same weekday / day-of-month / month-day. */
  recurring?: 'weekly' | 'monthly' | 'yearly'
}

export interface QuickLink {
  id: string
  name: string
  url: string
  icon: string  // RemixIcon class name
  favorite?: boolean
}

export type QuickLinksMode = 'more' | 'favorites' | 'hidden'

/** Read-later: single item (ungrouped) */
export interface ReadLaterItem {
  id: string
  url: string
  title: string
  addedAt: number
}

/** Read-later: group (multiple tabs saved together) */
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
