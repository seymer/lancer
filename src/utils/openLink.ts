import type { OpenLinkIn } from '../types'
import { validateUrl } from './escHtml'
import { retryTabOperation } from './tabCleanup'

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

/**
 * Jump to an already-open tab instead of creating another one.
 * Prefers a tab in this window, then an active tab anywhere, then the first.
 */
export async function focusExistingTab(url: string): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.tabs) return false
  const target = normalizeLinkForMatch(url)
  const tabs = await chrome.tabs.query({})
  const matches = tabs.filter(tab => tab.url && normalizeLinkForMatch(tab.url) === target)
  if (matches.length === 0) return false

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
  const safeUrl = validateUrl(url)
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
