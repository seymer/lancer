/** Tab helpers shared by the Read Later widget and the popup. */

export async function retryTabOperation<T>(fn: () => Promise<T>, maxRetries = 3, delay = 100): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (err) {
      const msg = (err as Error).message || ''
      if (msg.includes('user may be dragging') && i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay * (i + 1)))
        continue
      }
      throw err
    }
  }
  throw new Error('Tab operation failed after retries')
}

function newTabBaseUrl(): string | null {
  if (typeof chrome === 'undefined' || !chrome.runtime?.getURL) return null
  return chrome.runtime.getURL('src/pages/newtab/index.html')
}

/** Our newtab override, including workspace hashes such as #ws-ws_xxx. */
export function isNewTabUrl(url: string | undefined): boolean {
  const base = newTabBaseUrl()
  return !!base && !!url && (
    url.startsWith(base)
    || url.startsWith('chrome://newtab')
    || url.startsWith('chrome://new-tab-page')
  )
}

/**
 * Choose the dashboard tab to survive a cleanup: the one hosting this widget
 * first, then the active tab, then the leftmost one. side panel/popup pages
 * have no hosting tab, so they fall through to active/leftmost.
 */
export async function resolveNewTabKeepId(tabs: chrome.tabs.Tab[]): Promise<number | undefined> {
  const newTabs = tabs.filter(tab => isNewTabUrl(tab.url))
  if (newTabs.length === 0) return undefined

  if (chrome.tabs?.getCurrent) {
    try {
      const current = await chrome.tabs.getCurrent()
      if (current?.id != null && newTabs.some(tab => tab.id === current.id)) return current.id
    } catch { /* no hosting tab (side panel / popup) */ }
  }
  const active = newTabs.find(tab => tab.active)
  return active?.id ?? newTabs[0].id
}

/** Close every dashboard tab in this window, including the last one. Safe from popup/side panel, which do not live in a tab. */
export async function closeAllNewTabs(): Promise<number[]> {
  if (typeof chrome === 'undefined' || !chrome.tabs) return []
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const ids = tabs
    .filter(tab => isNewTabUrl(tab.url))
    .map(tab => tab.id)
    .filter((id): id is number => id != null)
  if (ids.length > 0) await retryTabOperation(() => chrome.tabs.remove(ids))
  return ids
}

/** Close every dashboard tab in this window except the one we want to keep. */
export async function closeExtraNewTabs(): Promise<number[]> {
  if (typeof chrome === 'undefined' || !chrome.tabs) return []
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const keepId = await resolveNewTabKeepId(tabs)
  const ids = tabs
    .filter(tab => isNewTabUrl(tab.url) && tab.id !== keepId)
    .map(tab => tab.id)
    .filter((id): id is number => id != null)
  if (ids.length > 0) await retryTabOperation(() => chrome.tabs.remove(ids))
  return ids
}
