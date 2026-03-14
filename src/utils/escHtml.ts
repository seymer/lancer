/** Escape HTML special characters to prevent XSS */
export function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Sanitize URL for use in href: only allow http(s) and relative paths */
export function sanitizeHref(url: string): string {
  const trimmed = url.trim()
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return escHtml(trimmed)
  }
  return '#'
}
