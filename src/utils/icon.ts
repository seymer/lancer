import type { IconConfig, FaviconSource } from '../types'
import { LOGO_BASES } from './icon-logos'

const PALETTE = [
  '#4f9cf9', '#7c6af7', '#3ecf8e',
  '#f5a623', '#f56565', '#00bfb3',
  '#e24329', '#60b932', '#0052cc',
]

export function randomColor(): string {
  return PALETTE[Math.floor(Math.random() * PALETTE.length)]
}

function isIntranetHost(hostname: string): boolean {
  return (
    !hostname.includes('.') ||
    /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.intranet')
  )
}

/**
 * 根据用户选择的图标源，返回卡片「自动图标」的 URL。
 */
export function getFaviconUrl(
  url: string,
  source: FaviconSource,
  _proxy?: string
): string | null {
  try {
    const { hostname } = new URL(url)
    const intranet = isIntranetHost(hostname)
    switch (source) {
      case 'iconhorse':
        if (intranet) return null
        return `https://icon.horse/icon/${hostname}`
      case 'google_s2':
        if (intranet) return null
        return `https://s2.googleusercontent.com/s2/favicons?domain=${hostname}&sz=64`
      case 'google_www':
        if (intranet) return null
        return `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`
      default:
        return null
    }
  } catch {
    return null
  }
}

/**
 * 返回用于 <img src> 的 favicon URL。
 */
export function getFaviconUrlForDisplay(url: string, source: FaviconSource): string | null {
  return getFaviconUrl(url, source)
}

/**
 * Build a text-based icon config from a name string.
 */
export function textIcon(name: string): IconConfig {
  const value = name.trim().charAt(0).toUpperCase() || '?'
  return { type: 'text', value, color: randomColor() }
}

/** Remix Icon Logos：150 个 base × (line + fill) = 300 个选项 */
export const REMIX_ICON_OPTIONS: readonly { value: string; keywords: string[] }[] = LOGO_BASES.flatMap((base) => [
  { value: `ri-${base}-line`, keywords: [base] },
  { value: `ri-${base}-fill`, keywords: [base] },
])

/** Remix Logo 图标 → 品牌主色（150 个 base 均有对应色，深色主题下过暗的会由 renderIconEl 提亮） */
const REMIX_LOGO_BRAND_COLORS: Record<string, string> = {
  youtube: '#FF0000',
  google: '#4285F4',
  'google-play': '#4285F4',
  github: '#181717',
  gitlab: '#FC6D26',
  facebook: '#1877F2',
  'facebook-box': '#1877F2',
  'facebook-circle': '#1877F2',
  instagram: '#E4405F',
  twitter: '#000000',
  'twitter-x': '#000000',
  apple: '#000000',
  amazon: '#FF9900',
  android: '#3DDC84',
  chrome: '#4285F4',
  firefox: '#FF7139',
  'firefox-browser': '#FF7139',
  edge: '#0078D4',
  windows: '#0078D4',
  ubuntu: '#E95420',
  centos: '#262577',
  finder: '#007AFF',
  alipay: '#1677FF',
  baidu: '#2932E1',
  wechat: '#07C160',
  'wechat-2': '#07C160',
  'wechat-pay': '#09BB07',
  'wechat-channels': '#07C160',
  weibo: '#E6162D',
  qq: '#EB1923',
  dingding: '#0089FF',
  douban: '#00B51D',
  bilibili: '#00A1D6',
  netflix: '#E50914',
  spotify: '#1DB954',
  twitch: '#9146FF',
  tiktok: '#000000',
  slack: '#4A154B',
  telegram: '#0088CC',
  'telegram-2': '#0088CC',
  whatsapp: '#25D366',
  messenger: '#0084FF',
  discord: '#5865F2',
  skype: '#00AFF0',
  line: '#00B900',
  linkedin: '#0A66C2',
  'linkedin-box': '#0A66C2',
  reddit: '#FF4500',
  'reddit-2': '#FF4500',
  pinterest: '#BD081C',
  snapchat: '#FFFC00',
  medium: '#000000',
  dropbox: '#0061FF',
  drive: '#4285F4',
  evernote: '#00A82D',
  notion: '#000000',
  codepen: '#000000',
  dribbble: '#EA4C89',
  behance: '#1769FF',
  disqus: '#2E9FFF',
  figma: '#F24E1E',
  angularjs: '#DD0031',
  flutter: '#02569B',
  html5: '#E34F26',
  css3: '#1572B6',
  javascript: '#F7DF1E',
  markdown: '#000000',
  nodejs: '#339933',
  java: '#ED8B00',
  steam: '#1B2838',
  xbox: '#107C10',
  playstation: '#003791',
  switch: '#E60012',
  vimeo: '#1AB7EA',
  // 新增 76 个 base 的品牌色或通用色
  'alibaba-cloud': '#FF6A00',
  anthropic: '#D97757',
  bard: '#4285F4',
  blogger: '#FF5722',
  bluesky: '#0085FF',
  bnb: '#F3BA2F',
  btc: '#F7931A',
  'china-railway': '#E30613',
  claude: '#D97757',
  copilot: '#00A67E',
  gatsby: '#663399',
  invision: '#FF3366',
  mastercard: '#EB001B',
  mastodon: '#6364FF',
  microsoft: '#00A4EF',
  openai: '#412991',
  patreon: '#FF424D',
  paypal: '#003087',
  'product-hunt': '#DA552F',
  reactjs: '#61DAFB',
  remix: '#121212',
  square: '#006AFF',
  'stack-overflow': '#F48024',
  supabase: '#3ECF8E',
  svelte: '#FF3E00',
  taobao: '#FF6700',
  trello: '#0079BF',
  unsplash: '#000000',
  vercel: '#000000',
  visa: '#1A1F71',
  vuejs: '#42B883',
  wordpress: '#21759B',
  bank: '#4f9cf9',
  book: '#795548',
  building: '#607D8B',
  camera: '#E91E63',
  cloud: '#2196F3',
  code: '#3ecf8e',
  community: '#7c6af7',
  compass: '#00bfb3',
  database: '#FF9800',
  earth: '#4CAF50',
  file: '#9E9E9E',
  film: '#f56565',
  folder: '#FFC107',
  global: '#2196F3',
  government: '#3F51B5',
  group: '#607D8B',
  home: '#8BC34A',
  hospital: '#E53935',
  hotel: '#009688',
  image: '#9C27B0',
  key: '#795548',
  links: '#4f9cf9',
  lock: '#607D8B',
  mail: '#EA4335',
  map: '#4CAF50',
  message: '#00BCD4',
  movie: '#E91E63',
  music: '#9C27B0',
  restaurant: '#FF5722',
  server: '#4CAF50',
  settings: '#607D8B',
  share: '#4f9cf9',
  shield: '#4CAF50',
  store: '#FF9800',
  team: '#7c6af7',
  user: '#2196F3',
  video: '#F44336',
  briefcase: '#795548',
  calendar: '#4285F4',
  inbox: '#EA4335',
}

/** 获取 Logo 的渐变 CSS，若无则返回 null（已统一为纯品牌色，不再使用多色渐变） */
export function getGradientForRemixIcon(_value: string): string | null {
  return null
}

/** 从 Remix 图标类名解析出 base 名（如 ri-youtube-line → youtube） */
function remixIconToBase(value: string): string {
  return value
    .replace(/^ri-/, '')
    .replace(/-line$|-fill$|-box$|-circle$|-2$|-pay$|-channels$/, '')
}

/** 获取 Logo 的品牌色，若无则返回 null */
export function getBrandColorForRemixIcon(value: string): string | null {
  const base = remixIconToBase(value)
  return REMIX_LOGO_BRAND_COLORS[base] ?? null
}

/** 名称/关键词 → Remix Logo 图标（用户输入名称时自动匹配） */
export const NAME_TO_REMIX_ICON: Record<string, string> = {
  youtube: 'ri-youtube-line',
  google: 'ri-google-line',
  谷歌: 'ri-google-line',
  搜索: 'ri-google-line',
  github: 'ri-github-line',
  gitlab: 'ri-gitlab-line',
  仓库: 'ri-github-line',
  代码: 'ri-github-line',
  facebook: 'ri-facebook-line',
  instagram: 'ri-instagram-line',
  twitter: 'ri-twitter-x-line',
  x: 'ri-twitter-x-line',
  推特: 'ri-twitter-x-line',
  apple: 'ri-apple-line',
  苹果: 'ri-apple-line',
  amazon: 'ri-amazon-line',
  android: 'ri-android-line',
  安卓: 'ri-android-line',
  chrome: 'ri-chrome-line',
  firefox: 'ri-firefox-line',
  edge: 'ri-edge-line',
  windows: 'ri-windows-line',
  ubuntu: 'ri-ubuntu-line',
  centos: 'ri-centos-line',
  支付宝: 'ri-alipay-line',
  alipay: 'ri-alipay-line',
  百度: 'ri-baidu-line',
  baidu: 'ri-baidu-line',
  微信: 'ri-wechat-line',
  wechat: 'ri-wechat-line',
  微博: 'ri-weibo-line',
  weibo: 'ri-weibo-line',
  qq: 'ri-qq-line',
  钉钉: 'ri-dingding-line',
  dingding: 'ri-dingding-line',
  豆瓣: 'ri-douban-line',
  douban: 'ri-douban-line',
  bilibili: 'ri-bilibili-line',
  b站: 'ri-bilibili-line',
  哔哩哔哩: 'ri-bilibili-line',
  视频: 'ri-youtube-line',
  netflix: 'ri-netflix-line',
  spotify: 'ri-spotify-line',
  twitch: 'ri-twitch-line',
  tiktok: 'ri-tiktok-line',
  抖音: 'ri-tiktok-line',
  slack: 'ri-slack-line',
  telegram: 'ri-telegram-line',
  whatsapp: 'ri-whatsapp-line',
  discord: 'ri-discord-line',
  skype: 'ri-skype-line',
  linkedin: 'ri-linkedin-line',
  领英: 'ri-linkedin-line',
  reddit: 'ri-reddit-line',
  pinterest: 'ri-pinterest-line',
  snapchat: 'ri-snapchat-line',
  medium: 'ri-medium-line',
  dropbox: 'ri-dropbox-line',
  drive: 'ri-drive-line',
  网盘: 'ri-drive-line',
  evernote: 'ri-evernote-line',
  notion: 'ri-notion-line',
  codepen: 'ri-codepen-line',
  dribbble: 'ri-dribbble-line',
  behance: 'ri-behance-line',
  figma: 'ri-figma-line',
  设计: 'ri-figma-line',
  angular: 'ri-angularjs-line',
  angularjs: 'ri-angularjs-line',
  flutter: 'ri-flutter-line',
  html5: 'ri-html5-line',
  css3: 'ri-css3-line',
  javascript: 'ri-javascript-line',
  nodejs: 'ri-nodejs-line',
  node: 'ri-nodejs-line',
  java: 'ri-java-line',
  steam: 'ri-steam-line',
  游戏: 'ri-steam-line',
  xbox: 'ri-xbox-line',
  playstation: 'ri-playstation-line',
  ps: 'ri-playstation-line',
  switch: 'ri-switch-line',
  vimeo: 'ri-vimeo-line',
}

export const DEFAULT_REMIX_ICON = 'ri-chrome-line'

/** 根据名称匹配图标，与搜索框 filterIconsBySearch 使用同一套规则，保证「输入名称的预览」和「搜索框输入同一词」结果一致 */
export function matchIconFromName(name: string): string | null {
  const q = name.trim().toLowerCase()
  if (!q) return null
  const filtered = filterIconsBySearch(q)
  return filtered.length > 0 ? filtered[0].value : null
}

/** 根据搜索词过滤图标选项（用于图标选择器搜索框） */
export function filterIconsBySearch(search: string): readonly { value: string; keywords: string[] }[] {
  const q = search.trim().toLowerCase()
  if (!q) return REMIX_ICON_OPTIONS
  return REMIX_ICON_OPTIONS.filter(
    opt => opt.value.replace(/^ri-/, '').replace(/-line$|-fill$|-box$|-circle$|-2$|-pay$|-channels$/, '').includes(q) ||
           opt.keywords.some(kw => kw.toLowerCase().includes(q))
  )
}

export interface RenderIconOptions {
  /** 不设置背景色（仅显示图标） */
  noBackground?: boolean
  /** 仅渲染 Remix 图标（非 remix 时用首字母等，不再用默认 Chrome 图标） */
  remixOnly?: boolean
  /** Remix 图标样式：line 线框 / fill 填充 */
  iconStyle?: 'line' | 'fill'
  /** 当不显示图标（如默认 Chrome）时显示的首字母 */
  fallbackLetter?: string
}

/** 是否为默认的 Chrome 图标（仅完全匹配时显示图标，否则用首字母） */
export function isDefaultChromeIcon(remixClass: string): boolean {
  const n = remixClass.replace(/-line$|-fill$/, '')
  return n === 'ri-chrome' || remixClass === 'ri-chrome-line' || remixClass === 'ri-chrome-fill'
}

/** 根据全局样式设置得到实际使用的 Remix 类名 */
export function getRemixClassForStyle(value: string, style: 'line' | 'fill'): string {
  if (style === 'fill') return value.replace(/-line$/, '-fill')
  return value.replace(/-fill$/, '-line')
}

/**
 * Render an icon element into a given container div.
 */
export function renderIconEl(
  container: HTMLElement,
  icon: IconConfig,
  faviconSource: FaviconSource,
  url: string,
  opts?: RenderIconOptions,
): void {
  const noBg = opts?.noBackground
  const remixOnly = opts?.remixOnly
  const fallbackLetter = opts?.fallbackLetter ?? '?'
  const effectiveIcon: IconConfig =
    remixOnly && icon.type !== 'remix'
      ? icon
      : icon

  const gradient =
    effectiveIcon.type === 'remix' ? getGradientForRemixIcon(effectiveIcon.value) : null
  let displayColor =
    effectiveIcon.type === 'remix'
      ? gradient
        ? null
        : (getBrandColorForRemixIcon(effectiveIcon.value) ?? effectiveIcon.color)
      : effectiveIcon.color

  // Dark theme: 部分品牌色本身非常暗（GitHub / Notion / MDN 等），
  // 直接用在深色背景上会几乎看不见，这里做一次智能提亮。
  if (effectiveIcon.type === 'remix') {
    const theme = (document.documentElement.dataset.theme || 'dark') as 'light' | 'dark'
    if (theme === 'dark') {
      const base = remixIconToBase(effectiveIcon.value)
      const darkBrands = ['github', 'notion', 'markdown', 'medium', 'codepen', 'tiktok', 'steam', 'remix', 'vercel', 'unsplash', 'wordpress']
      const isVeryDark = (color: string | null): boolean => {
        if (!color) return true
        const m = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
        if (!m) return false
        let hex = m[1]
        if (hex.length === 3) {
          hex = hex.split('').map(c => c + c).join('')
        }
        const r = parseInt(hex.slice(0, 2), 16)
        const g = parseInt(hex.slice(2, 4), 16)
        const b = parseInt(hex.slice(4, 6), 16)
        const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        return luminance < 0.18
      }
      if (darkBrands.includes(base) && isVeryDark(displayColor)) {
        // 使用偏暖的高亮灰，保证在深色卡片上有足够对比度
        displayColor = '#f5f5f5'
      }
    }
  }

  if (!noBg && displayColor) container.style.background = displayColor + '22'
  if (displayColor) container.style.color = displayColor

  if (effectiveIcon.type === 'remix') {
    const style = opts?.iconStyle ?? 'line'
    const className = getRemixClassForStyle(effectiveIcon.value, style)
    if (isDefaultChromeIcon(className)) {
      container.textContent = fallbackLetter
      return
    }
    const i = document.createElement('i')
    i.className = `remix-icon ${className}`
    i.setAttribute('aria-hidden', 'true')
    if (gradient) {
      i.style.background = gradient
      i.style.backgroundClip = 'text'
      i.style.webkitBackgroundClip = 'text'
      i.style.color = 'transparent'
    }
    container.appendChild(i)
    return
  }

  if (effectiveIcon.type === 'upload') {
    const img = document.createElement('img')
    img.src = effectiveIcon.value
    img.className = 'card-icon-img'
    img.onerror = () => { container.textContent = '?' }
    container.appendChild(img)
    return
  }

  if (effectiveIcon.type === 'auto') {
    const faviconUrl =
      url && url.trim()
        ? getFaviconUrlForDisplay(url.trim(), faviconSource)
        : null
    if (faviconUrl) {
      const img = document.createElement('img')
      img.src = faviconUrl
      img.className = 'card-icon-img'
      const showLetter = () => {
        container.innerHTML = ''
        container.textContent = effectiveIcon.value
      }
      img.onerror = showLetter
      container.appendChild(img)
      return
    }
  }

  container.textContent = effectiveIcon.value
}
