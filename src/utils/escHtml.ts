/** Escape HTML special characters to prevent XSS */
export function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Escape a string for safe use in HTML attributes */
export function escAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Absolute local file URL, e.g. file:///Users/me/page/index.html */
function isLocalFileUrl(cleaned: string): boolean {
  return /^file:\/\/\//i.test(cleaned) && cleaned.length > 'file:///'.length
}

/** Sanitize URL for use in href: allow http(s), same-origin paths and local files */
export function sanitizeHref(url: string): string {
  // Strip NULL bytes and control characters to prevent scheme-bypass tricks
  const cleaned = url.replace(/[\x00-\x1f\x7f]/g, '').trim()
  if (/^https?:\/\//i.test(cleaned) || isLocalFileUrl(cleaned)) return escHtml(cleaned)
  if ((cleaned.startsWith('/') && !cleaned.startsWith('//')) || cleaned.startsWith('#')) return escHtml(cleaned)
  return '#'
}

/**
 * Validate a URL for programmatic navigation (chrome.tabs, window.open, location.href).
 * Returns the cleaned URL string if safe, or null if rejected.
 * Unlike sanitizeHref(), this does NOT HTML-escape the result.
 */
export function validateUrl(url: string): string | null {
  const cleaned = url.replace(/[\x00-\x1f\x7f]/g, '').trim()
  if (/^https?:\/\//i.test(cleaned) || isLocalFileUrl(cleaned)) return cleaned
  if ((cleaned.startsWith('/') && !cleaned.startsWith('//')) || cleaned.startsWith('#')) return cleaned
  return null
}
