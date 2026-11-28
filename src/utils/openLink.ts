import type { OpenLinkIn } from '../types'
import { validateUrl } from './escHtml'
import { retryTabOperation } from './tabCleanup'

const FILE_URL_RE = /^file:\/\//i

export function isFileUrl(url: string): boolean {
  return FILE_URL_RE.test(url)
}

/**
 * Chrome can be configured to deny `file://` navigation for extensions.
 * Check once, centrally, before any programmatic tab/window navigation.
 */
export async function isFileAccessAllowed(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.extension?.isAllowedFileSchemeAccess) return true
  try {
    return await new Promise<boolean>(resolve => {
      chrome.extension.isAllowedFileSchemeAccess!(allowed => resolve(allowed === true))
    })
  } catch {
    return false
  }
}

/**
 * Validate and file-check a URL in one place. Returns null when the URL must
 * not be handed to chrome.tabs/window.open. HTTP(s) URLs are unaffected.
 */
export async function getOpenableUrl(url: string): Promise<string | null> {
  const safeUrl = validateUrl(url)
  if (!safeUrl) return null
  if (isFileUrl(safeUrl) && !await isFileAccessAllowed()) return null
  return safeUrl
}

/** Filter a bulk list of links (e.g. Read Later restore) before opening tabs. */
export async function filterOpenableUrls(urls: string[]): Promise<string[]> {
  const openable: string[] = []
  for (const url of urls) {
    const safeUrl = await getOpenableUrl(url)
    if (safeUrl) openable.push(safeUrl)
  }
  return openable
}

/** Compare by href, ignoring fragments (a tab may sit at a different anchor). */
export function normalizeLinkForMatch(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    return parsed.href
  } catch {
    return url
  }
}

/** Sites that change hostname or path after a redirect. */
const HOST_ALIASES: Record<string, string> = {
  'twitter.com': 'x.com',
  'www.twitter.com': 'x.com',
  'www.x.com': 'x.com',
}

function canonicalHost(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '')
  return HOST_ALIASES[host] ?? host
}

/**
 * 3 = exact href, 2 = same site with a matching/nested path, 0 = unrelated.
 * Homepage cards (root path) match any page on that site, which is what users
 * expect when a site redirects to /home or /i/flow/login after login.
 */
export function linkMatchScore(linkUrl: string, tabUrl: string): number {
  try {
    const link = new URL(linkUrl)
    const tab = new URL(tabUrl)
    link.hash = ''
    tab.hash = ''
    if (link.href === tab.href) return 3
    if (canonicalHost(link.hostname) !== canonicalHost(tab.hostname)) return 0

    const linkPath = link.pathname.replace(/\/+$/, '') || '/'
    const tabPath = tab.pathname.replace(/\/+$/, '') || '/'
    if (tabPath === linkPath || (linkPath === '/' && tabPath.startsWith('/'))) return 2
    if (tabPath.startsWith(linkPath + '/')) return 2
    return 0
  } catch {
    return normalizeLinkForMatch(linkUrl) === normalizeLinkForMatch(tabUrl) ? 3 : 0
  }
}

/**
 * Jump to an already-open tab instead of creating another one.
 * Prefers the best match, then this window, then an active tab anywhere.
 */
export async function focusExistingTab(url: string): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.tabs) return false
  const tabs = await chrome.tabs.query({})
  const scored = tabs
    .filter(tab => tab.url)
    .map(tab => ({ tab, score: linkMatchScore(url, tab.url!) }))
    .filter(entry => entry.score > 0)
  if (scored.length === 0) return false
  const best = Math.max(...scored.map(entry => entry.score))
  const matches = scored.filter(entry => entry.score === best).map(entry => entry.tab)

  let currentWindowId: number | undefined
  try { currentWindowId = (await chrome.windows.getCurrent()).id } catch { /* no window context */ }

  const match =
    matches.find(tab => tab.active && tab.windowId === currentWindowId)
    || matches.find(tab => tab.windowId === currentWindowId)
    || matches.find(tab => tab.active)
    || matches[0]

  try {
    await retryTabOperation(() => chrome.tabs.update(match.id!, { active: true }))
    if (currentWindowId !== match.windowId) {
      await retryTabOperation(() => chrome.windows.update(match.windowId!, { focused: true }))
    }
    return true
  } catch {
    return false
  }
}

/** Open a link using the global "Open in" setting. Cards / quick links / keyboard. */
export async function openLinkByMode(url: string, mode: OpenLinkIn): Promise<boolean> {
  const safeUrl = await getOpenableUrl(url)
  if (!safeUrl) return false

  if (mode === 'focusTab' && await focusExistingTab(safeUrl)) {
    document.dispatchEvent(new CustomEvent('lancer:link-focused'))
    return true
  }

  if (typeof chrome !== 'undefined' && chrome.tabs) {
    try {
      if (mode === 'currentTab') {
        await retryTabOperation(() => chrome.tabs.update({ url: safeUrl }))
      } else {
        await retryTabOperation(() => chrome.tabs.create({ url: safeUrl }))
      }
      return true
    } catch {
      return false
    }
  }

  if (mode === 'currentTab') window.location.href = safeUrl
  else window.open(safeUrl, '_blank', 'noopener,noreferrer')
  return true
}
