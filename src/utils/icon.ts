import type { IconConfig } from '../types'

const PALETTE = [
  '#4f9cf9', '#7c6af7', '#3ecf8e',
  '#f5a623', '#f56565', '#00bfb3',
  '#e24329', '#60b932', '#0052cc',
]

export function randomColor(): string {
  return PALETTE[Math.floor(Math.random() * PALETTE.length)]
}

/**
 * Attempt to load a favicon via proxy (public domains only).
 * Returns null if the URL looks like an intranet address.
 */
export function getFaviconUrl(url: string, proxy: string): string | null {
  try {
    const { hostname } = new URL(url)
    // Intranet heuristic: no dot, or private IP ranges, or .local / .internal
    const isIntranet =
      !hostname.includes('.') ||
      /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.intranet')
    if (isIntranet) return null
    return `${proxy}/${hostname}`
  } catch {
    return null
  }
}

/**
 * Build a text-based icon config from a name string.
 */
export function textIcon(name: string): IconConfig {
  const value = name.trim().charAt(0).toUpperCase() || '?'
  return { type: 'text', value, color: randomColor() }
}

/** Remix Icon Logo 分组：品牌/Logo 图标（带搜索关键词） */
export const REMIX_ICON_OPTIONS: readonly { value: string; keywords: string[] }[] = [
  { value: 'ri-youtube-line', keywords: ['youtube', '视频', '视频网站', '油管'] },
  { value: 'ri-google-line', keywords: ['google', '谷歌', '搜索'] },
  { value: 'ri-google-play-line', keywords: ['google play', '谷歌商店', '应用商店'] },
  { value: 'ri-github-line', keywords: ['github', 'git', '代码', '仓库', '开源'] },
  { value: 'ri-gitlab-line', keywords: ['gitlab', 'git', '代码', '仓库'] },
  { value: 'ri-facebook-line', keywords: ['facebook', '脸书', '社交'] },
  { value: 'ri-facebook-box-line', keywords: ['facebook', '脸书'] },
  { value: 'ri-facebook-circle-line', keywords: ['facebook', '脸书'] },
  { value: 'ri-instagram-line', keywords: ['instagram', 'ins', '图片', '社交'] },
  { value: 'ri-twitter-line', keywords: ['twitter', '推特', 'X'] },
  { value: 'ri-twitter-x-line', keywords: ['twitter', 'x', '推特'] },
  { value: 'ri-apple-line', keywords: ['apple', '苹果'] },
  { value: 'ri-amazon-line', keywords: ['amazon', '亚马逊', '购物'] },
  { value: 'ri-android-line', keywords: ['android', '安卓'] },
  { value: 'ri-chrome-line', keywords: ['chrome', '谷歌浏览器', '浏览器'] },
  { value: 'ri-firefox-line', keywords: ['firefox', '火狐', '浏览器'] },
  { value: 'ri-firefox-browser-line', keywords: ['firefox', '火狐'] },
  { value: 'ri-edge-line', keywords: ['edge', '微软浏览器', '浏览器'] },
  { value: 'ri-windows-line', keywords: ['windows', '微软', '系统'] },
  { value: 'ri-ubuntu-line', keywords: ['ubuntu', 'linux', '系统'] },
  { value: 'ri-centos-line', keywords: ['centos', 'linux', '服务器'] },
  { value: 'ri-finder-line', keywords: ['finder', 'mac', '苹果'] },
  { value: 'ri-alipay-line', keywords: ['alipay', '支付宝', '支付'] },
  { value: 'ri-baidu-line', keywords: ['baidu', '百度', '搜索'] },
  { value: 'ri-wechat-line', keywords: ['wechat', '微信'] },
  { value: 'ri-wechat-2-line', keywords: ['wechat', '微信'] },
  { value: 'ri-wechat-pay-line', keywords: ['wechat pay', '微信支付'] },
  { value: 'ri-wechat-channels-line', keywords: ['视频号', '微信'] },
  { value: 'ri-weibo-line', keywords: ['weibo', '微博', '社交'] },
  { value: 'ri-qq-line', keywords: ['qq', '腾讯', '社交'] },
  { value: 'ri-dingding-line', keywords: ['dingding', '钉钉', '办公'] },
  { value: 'ri-douban-line', keywords: ['douban', '豆瓣'] },
  { value: 'ri-bilibili-line', keywords: ['bilibili', 'b站', '哔哩哔哩', '视频'] },
  { value: 'ri-netflix-line', keywords: ['netflix', '奈飞', '影视'] },
  { value: 'ri-spotify-line', keywords: ['spotify', '音乐'] },
  { value: 'ri-twitch-line', keywords: ['twitch', '直播', '游戏'] },
  { value: 'ri-tiktok-line', keywords: ['tiktok', '抖音', '短视频'] },
  { value: 'ri-slack-line', keywords: ['slack', '办公', '协作'] },
  { value: 'ri-telegram-line', keywords: ['telegram', '电报', '即时通讯'] },
  { value: 'ri-telegram-2-line', keywords: ['telegram', '电报'] },
  { value: 'ri-whatsapp-line', keywords: ['whatsapp', '即时通讯'] },
  { value: 'ri-messenger-line', keywords: ['messenger', '脸书 messenger'] },
  { value: 'ri-discord-line', keywords: ['discord', '游戏', '语音'] },
  { value: 'ri-skype-line', keywords: ['skype', '通讯'] },
  { value: 'ri-line-line', keywords: ['line', '连我', '社交'] },
  { value: 'ri-linkedin-line', keywords: ['linkedin', '领英', '职场'] },
  { value: 'ri-linkedin-box-line', keywords: ['linkedin', '领英'] },
  { value: 'ri-reddit-line', keywords: ['reddit', '红迪', '社区'] },
  { value: 'ri-reddit-2-line', keywords: ['reddit', '红迪'] },
  { value: 'ri-pinterest-line', keywords: ['pinterest', '图片', '社交'] },
  { value: 'ri-snapchat-line', keywords: ['snapchat', '社交'] },
  { value: 'ri-medium-line', keywords: ['medium', '博客', '阅读'] },
  { value: 'ri-dropbox-line', keywords: ['dropbox', '网盘', '存储'] },
  { value: 'ri-drive-line', keywords: ['drive', 'google drive', '谷歌网盘', '网盘'] },
  { value: 'ri-evernote-line', keywords: ['evernote', '印象笔记', '笔记'] },
  { value: 'ri-notion-line', keywords: ['notion', '笔记', '协作', '文档'] },
  { value: 'ri-codepen-line', keywords: ['codepen', '代码', '前端'] },
  { value: 'ri-dribbble-line', keywords: ['dribbble', '设计'] },
  { value: 'ri-behance-line', keywords: ['behance', '设计'] },
  { value: 'ri-disqus-line', keywords: ['disqus', '评论'] },
  { value: 'ri-figma-line', keywords: ['figma', '设计', 'UI'] },
  { value: 'ri-angularjs-line', keywords: ['angular', 'angularjs', '前端', '框架'] },
  { value: 'ri-flutter-line', keywords: ['flutter', '跨端', '移动'] },
  { value: 'ri-html5-line', keywords: ['html5', 'html', '前端'] },
  { value: 'ri-css3-line', keywords: ['css3', 'css', '前端'] },
  { value: 'ri-javascript-line', keywords: ['javascript', 'js', '前端'] },
  { value: 'ri-markdown-line', keywords: ['markdown', 'md', '文档'] },
  { value: 'ri-nodejs-line', keywords: ['nodejs', 'node', '后端'] },
  { value: 'ri-java-line', keywords: ['java', '开发'] },
  { value: 'ri-steam-line', keywords: ['steam', '游戏', '平台'] },
  { value: 'ri-xbox-line', keywords: ['xbox', '微软', '游戏'] },
  { value: 'ri-playstation-line', keywords: ['playstation', 'ps', '索尼', '游戏'] },
  { value: 'ri-switch-line', keywords: ['switch', '任天堂', '游戏'] },
  { value: 'ri-vimeo-line', keywords: ['vimeo', '视频'] },
]

/** Remix Logo 图标 → 品牌主色（符合官方/常见 Logo 颜色） */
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
}

/** 多色 Logo → CSS 渐变（Google G：锥形渐变模拟弧线红黄绿 + 蓝条） */
const REMIX_LOGO_GRADIENTS: Record<string, string> = {
  google: 'conic-gradient(from -90deg at 50% 50%, #4285F4 0deg 70deg, #EA4335 70deg 150deg, #FBBC05 150deg 230deg, #34A853 230deg 290deg, #4285F4 290deg 360deg)',
  'google-play': 'conic-gradient(from -90deg at 50% 50%, #4285F4 0deg 72deg, #EA4335 72deg 144deg, #FBBC05 144deg 216deg, #34A853 216deg 288deg, #4285F4 288deg 360deg)',
}

/** 获取 Logo 的渐变 CSS，若无则返回 null */
export function getGradientForRemixIcon(value: string): string | null {
  const base = remixIconToBase(value)
  return REMIX_LOGO_GRADIENTS[base] ?? null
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

/** 根据名称或关键词匹配图标（先精确再模糊） */
export function matchIconFromName(name: string): string | null {
  const t = name.trim().toLowerCase().replace(/\s+/g, '')
  if (!t) return null
  if (NAME_TO_REMIX_ICON[t]) return NAME_TO_REMIX_ICON[t]
  for (const key of Object.keys(NAME_TO_REMIX_ICON)) {
    if (t.includes(key) || key.includes(t)) return NAME_TO_REMIX_ICON[key]
  }
  const lower = name.trim().toLowerCase()
  for (const opt of REMIX_ICON_OPTIONS) {
    if (opt.keywords.some(kw => lower.includes(kw) || kw.includes(lower))) return opt.value
  }
  return null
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
  /** 仅渲染 Remix 图标（非 remix 时用默认图标） */
  remixOnly?: boolean
  /** Remix 图标样式：line 线框 / fill 填充 */
  iconStyle?: 'line' | 'fill'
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
  proxy: string,
  url: string,
  opts?: RenderIconOptions,
): void {
  const noBg = opts?.noBackground
  const remixOnly = opts?.remixOnly
  const effectiveIcon: IconConfig =
    remixOnly && icon.type !== 'remix'
      ? { type: 'remix', value: DEFAULT_REMIX_ICON, color: icon.color || randomColor() }
      : icon

  const gradient =
    effectiveIcon.type === 'remix' ? getGradientForRemixIcon(effectiveIcon.value) : null
  const displayColor =
    effectiveIcon.type === 'remix'
      ? gradient
        ? null
        : (getBrandColorForRemixIcon(effectiveIcon.value) ?? effectiveIcon.color)
      : effectiveIcon.color
  if (!noBg && displayColor) container.style.background = displayColor + '22'
  if (displayColor) container.style.color = displayColor

  if (effectiveIcon.type === 'remix') {
    const style = opts?.iconStyle ?? 'line'
    const className = getRemixClassForStyle(effectiveIcon.value, style)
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
    img.style.cssText = 'width:20px;height:20px;object-fit:contain;border-radius:4px'
    img.onerror = () => { container.textContent = '?' }
    container.appendChild(img)
    return
  }

  if (effectiveIcon.type === 'auto') {
    const faviconUrl = getFaviconUrl(url, proxy)
    if (faviconUrl) {
      const img = document.createElement('img')
      img.src = faviconUrl
      img.style.cssText = 'width:20px;height:20px;object-fit:contain;border-radius:4px'
      img.onerror = () => {
        container.innerHTML = ''
        container.textContent = effectiveIcon.value
      }
      container.appendChild(img)
      return
    }
  }

  container.textContent = effectiveIcon.value
}
