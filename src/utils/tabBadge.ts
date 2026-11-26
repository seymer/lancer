/** Toolbar badge helpers shared by the service worker. */

const INTERNAL_SCHEMES = [
  'chrome://', 'chrome-extension://', 'about:',
  'edge://', 'edge-extension://', 'brave://',
]

/** Count real web pages; skip browser internals and our own extension pages. */
export function isRealWebTab(url: string | undefined): boolean {
  if (!url) return false
  return !INTERNAL_SCHEMES.some(scheme => url.startsWith(scheme))
}

/** Green when manageable, amber when busy, red when it is time to cull. */
export function badgeColor(count: number): string {
  if (count <= 10) return '#3d7a4a'
  if (count <= 20) return '#b8892e'
  return '#b35a5a'
}

export async function updateTabBadge(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.action) return
  try {
    const tabs = await chrome.tabs.query({})
    const count = tabs.filter(tab => isRealWebTab(tab.url)).length
    await chrome.action.setBadgeText({ text: count > 0 ? (count > 99 ? '99+' : String(count)) : '' })
    if (count === 0) return
    await chrome.action.setBadgeBackgroundColor({ color: badgeColor(count) })
  } catch {
    // Never leave a stale count behind if the browser rejects the update.
    try { await chrome.action.setBadgeText({ text: '' }) } catch { /* ignore */ }
  }
}
