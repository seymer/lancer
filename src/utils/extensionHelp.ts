/**
 * Deep link to this extension's details page. Chrome allows chrome:// URLs
 * from extension pages via user-activated navigation/tabs.create, so a user
 * can flip "Allow access to file URLs" without hunting through settings.
 */
export function extensionDetailsUrl(): string {
  const id = typeof chrome !== 'undefined' ? chrome.runtime?.id : undefined
  return id ? `chrome://extensions/?id=${id}` : 'chrome://extensions/'
}

export async function openExtensionDetails(): Promise<boolean> {
  const url = extensionDetailsUrl()
  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      await chrome.tabs.create({ url })
      return true
    }
    return !!window.open(url, '_blank', 'noopener')
  } catch {
    return false
  }
}
