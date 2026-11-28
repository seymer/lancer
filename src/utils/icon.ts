import type { IconConfig, FaviconSource } from '../types'
import { normalizeFaviconDomain } from '../validation'
import { LOGO_BASES } from './icon-logos'
// icon-remix-full.json is lazy-loaded only when icon search is triggered

const PALETTE = [
  '#4f9cf9', '#7c6af7', '#3ecf8e',
  '#f5a623', '#f56565', '#00bfb3',
  '#e24329', '#60b932', '#0052cc',
]

export function randomColor(): string {
  return PALETTE[Math.floor(Math.random() * PALETTE.length)]
}

type Ipv4 = [number, number, number, number]

function parseIpv4(host: string): Ipv4 | null {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!match) return null
  const parts = match.slice(1).map(Number) as Ipv4
  return parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255) ? parts : null
}

function isPrivateIpv4(host: string): boolean {
  const ip = parseIpv4(host)
  if (!ip) return false
  const [a, b] = ip
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    // CGNAT shared address space (RFC 6598), often used for LANs.
    (a === 100 && b >= 64 && b <= 127)
  )
}

function isLoopbackOrLocalIpv6(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[/, '').replace(/\]$/, '')
  if (!h.includes(':')) return false
  if (h === '::' || h === '::1' || /^0+(?::0+){0,6}:1$/.test(h)) return true

  // IPv4-mapped / IPv4-compatible forms must not bypass the IPv4 checks.
  const dotted = h.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/i)
  if (dotted) return isIntranetHost(dotted[1])
  const hex = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i)
  if (hex) {
    const high = parseInt(hex[1], 16)
    const low = parseInt(hex[2], 16)
    return isIntranetHost(`${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`)
  }
  // Link-local (fe80::/10) and unique-local (fc00::/7) addresses.
  return /^fe[89ab][0-9a-f]:/i.test(h) || /^f[cd][0-9a-f]{2}:/i.test(h)
}

export function isIntranetHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim()
  if (!h) return true
  const bare = h.replace(/^\[/, '').replace(/\]$/, '')
  if (isPrivateIpv4(bare) || isLoopbackOrLocalIpv6(bare)) return true
  // Public IPv6 addresses contain colons but no dots; don't treat every IPv6
  // literal as a hostname-less intranet name.
  if (bare.includes(':')) return false
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.localdomain') ||
    !h.includes('.') ||
    /\.(local|internal|intranet|lan|home|corp)$/i.test(h)
  )
}

/** Extract only a validated hostname; never pass a raw user string to a favicon service. */
function resolveFaviconHost(url: string, domainOverride?: string): string | null {
  if (domainOverride?.trim()) return normalizeFaviconDomain(domainOverride) ?? null
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) return null
    return normalizeFaviconDomain(parsed.hostname.replace(/^\[/, '').replace(/\]$/, '')) ?? null
  } catch {
    return null
  }
}

/**
 * Return favicon URL for card auto icon based on user-selected source.
 * If `domainOverride` is provided, use it instead of extracting from the URL.
 */
export function getFaviconUrl(
  url: string,
  source: FaviconSource,
  domainOverride?: string,
): string | null {
  const hostname = resolveFaviconHost(url, domainOverride)
  if (!hostname || isIntranetHost(hostname)) return null
  const enc = encodeURIComponent(hostname)
  switch (source) {
    case 'iconhorse':
      return `https://icon.horse/icon/${enc}`
    case 'google_s2':
      return `https://s2.googleusercontent.com/s2/favicons?domain=${enc}&sz=64`
    case 'google_www':
      return `https://www.google.com/s2/favicons?domain=${enc}&sz=64`
    case 'favicon_is':
      return `https://favicon.is/${enc}`
    case 'favicon_im':
      return `https://favicon.im/${enc}`
    default:
      return null
  }
}

/**
 * Return favicon URL for <img src>.
 */
export function getFaviconUrlForDisplay(url: string, source: FaviconSource, domainOverride?: string): string | null {
  return getFaviconUrl(url, source, domainOverride)
}

/**
 * Build a text-based icon config from a name string.
 */
export function textIcon(name: string): IconConfig {
  const value = name.trim().charAt(0).toUpperCase() || '?'
  return { type: 'text', value, color: randomColor() }
}

/** Remix Icon Logos only (for brand colors etc.) */
export const REMIX_ICON_OPTIONS: readonly { value: string; keywords: string[] }[] = LOGO_BASES.flatMap((base) => [
  { value: `ri-${base}-line`, keywords: [base] },
  { value: `ri-${base}-fill`, keywords: [base] },
])

/** Full Remix Icon list – lazy-loaded on first search to keep startup fast */
let _fullOptionsCache: { value: string; keywords: string[] }[] | null = null
async function getFullIconOptions(): Promise<readonly { value: string; keywords: string[] }[]> {
  if (_fullOptionsCache) return _fullOptionsCache
  const mod = await import('./icon-remix-full.json')
  const bases = (mod.default ?? mod) as string[]
  _fullOptionsCache = bases.flatMap((base) => [
    { value: `ri-${base}-line`, keywords: [base] },
    { value: `ri-${base}-fill`, keywords: [base] },
  ])
  return _fullOptionsCache
}
function getFullIconOptionsSync(): readonly { value: string; keywords: string[] }[] {
  return _fullOptionsCache ?? REMIX_ICON_OPTIONS
}

/** Remix Logo icon → brand color (dark theme: renderIconEl brightens if too dark) */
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
  // Brand or generic colors for additional bases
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

/** Parse base name from Remix class (e.g. ri-youtube-line → youtube, ri-facebook-box-fill → facebook) */
function remixIconToBase(value: string): string {
  return value
    .replace(/^ri-/, '')
    .replace(/-(line|fill)$/, '')
    .replace(/-(box|circle|2|pay|channels)$/, '')
}

/** Get Logo brand color, or null */
export function getBrandColorForRemixIcon(value: string): string | null {
  const base = remixIconToBase(value)
  return REMIX_LOGO_BRAND_COLORS[base] ?? null
}

/** Whether a brand colour needs a brighter variant on dark surfaces. */
export function isVeryDarkBrandColor(color: string | null): boolean {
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

/** Name/keyword → Remix Logo icon (match when user types name) */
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

/** Match icon by name; same rules as filterIconsBySearch so preview and search stay in sync */
export function matchIconFromName(name: string): string | null {
  const q = name.trim().toLowerCase()
  if (!q) return null
  const filtered = filterIconsBySearch(q)
  return filtered.length > 0 ? filtered[0].value : null
}

/** Ensure full icon list is loaded (call on modal open) */
export async function preloadFullIcons(): Promise<void> {
  await getFullIconOptions()
}

/** Filter icon options by search term (icon picker), from full Remix Icon list */
export function filterIconsBySearch(search: string): readonly { value: string; keywords: string[] }[] {
  const q = search.trim().toLowerCase()
  if (!q) return REMIX_ICON_OPTIONS
  return getFullIconOptionsSync().filter(
    opt => opt.value.replace(/^ri-/, '').replace(/-(line|fill)$/, '').replace(/-(box|circle|2|pay|channels)$/, '').includes(q) ||
           opt.keywords.some(kw => kw.toLowerCase().includes(q))
  )
}

export interface RenderIconOptions {
  /** No background (icon only) */
  noBackground?: boolean
  /** Remix style: line / fill */
  iconStyle?: 'line' | 'fill'
  /** Fallback letter when no icon (e.g. default Chrome) */
  fallbackLetter?: string
  /** Override domain for favicon fetch (e.g. public domain for intranet service) */
  faviconDomain?: string
}

/** Whether default Chrome favicon (show icon only when exact match, else initial) */
export function isDefaultChromeIcon(remixClass: string): boolean {
  const n = remixClass.replace(/-line$|-fill$/, '')
  return n === 'ri-chrome' || remixClass === 'ri-chrome-line' || remixClass === 'ri-chrome-fill'
}

/** Resolve Remix class name from global icon style setting */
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
  const fallbackLetter = opts?.fallbackLetter ?? '?'
  const domainOverride = opts?.faviconDomain

  const baseColor =
    icon.type === 'remix'
      ? (getBrandColorForRemixIcon(icon.value) ?? icon.color)
      : icon.color
  const safeColor = baseColor && /^#[0-9a-fA-F]{3,8}$/.test(baseColor) ? baseColor : null

  // Brand logos expose both theme variants as CSS custom properties. A theme
  // switch then updates existing cards without a re-render; setting the dark
  // colour inline here used to leave bright icons on light cards.
  container.classList.remove('brand-icon', 'brand-icon-bg')
  container.style.removeProperty('--icon-color')
  container.style.removeProperty('--icon-dark-color')

  if (safeColor && icon.type === 'remix') {
    container.classList.add('brand-icon')
    container.style.removeProperty('color')
    container.style.removeProperty('background')
    container.style.setProperty('--icon-color', safeColor)
    if (isVeryDarkBrandColor(safeColor)) {
      container.style.setProperty('--icon-dark-color', '#f5f5f5')
    }
    if (!noBg) container.classList.add('brand-icon-bg')
  } else {
    if (!noBg && safeColor) container.style.background = safeColor + '22'
    if (safeColor) container.style.color = safeColor
  }

  if (icon.type === 'remix') {
    const style = opts?.iconStyle ?? 'line'
    const className = getRemixClassForStyle(icon.value, style)
    if (isDefaultChromeIcon(className)) {
      const faviconUrl =
        (domainOverride || (url && url.trim()))
          ? getFaviconUrlForDisplay(url.trim(), faviconSource, domainOverride)
          : null
      if (faviconUrl) {
        const img = document.createElement('img')
        img.src = faviconUrl
        img.className = 'card-icon-img'
        img.onerror = () => {
          container.innerHTML = ''
          container.textContent = fallbackLetter
        }
        container.appendChild(img)
        return
      }
      container.textContent = fallbackLetter
      return
    }
    const i = document.createElement('i')
    i.className = `remix-icon ${className}`
    i.setAttribute('aria-hidden', 'true')
    container.appendChild(i)
    return
  }

  if (icon.type === 'upload') {
    const img = document.createElement('img')
    img.src = icon.value
    img.className = 'card-icon-img'
    img.onerror = () => { container.textContent = '?' }
    container.appendChild(img)
    return
  }

  if (icon.type === 'auto') {
    const faviconUrl =
      (domainOverride || (url && url.trim()))
        ? getFaviconUrlForDisplay(url.trim(), faviconSource, domainOverride)
        : null
    if (faviconUrl) {
      const img = document.createElement('img')
      img.src = faviconUrl
      img.className = 'card-icon-img'
      const showLetter = () => {
        container.innerHTML = ''
        container.textContent = icon.value
      }
      img.onerror = showLetter
      container.appendChild(img)
      return
    }
  }

  container.textContent = icon.value
}
