/**
 * URLs that only resolve on the machine that saved them: local files, the
 * loopback interface, and private network ranges. Sharing them leaks a
 * username or internal topology and is useless to the receiver, so the share
 * dialog offers to leave them out.
 */

const LOOPBACK_HOSTS = new Set(['localhost', '::1', '0.0.0.0'])

function isPrivateIpv4(host: string): boolean {
  if (/^127\./.test(host)) return true
  if (/^10\./.test(host)) return true
  if (/^192\.168\./.test(host)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true
  // Link-local (APIPA) addresses never reach another machine.
  if (/^169\.254\./.test(host)) return true
  return false
}

export function isLocalOrPrivateUrl(raw: string): boolean {
  const value = raw.trim()
  if (!value) return false
  if (/^file:\/\//i.test(value)) return true

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false

  // URL keeps IPv6 hosts bracketed.
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return false
  if (LOOPBACK_HOSTS.has(host)) return true
  if (host.endsWith('.localhost')) return true
  if (host.endsWith('.local')) return true
  return isPrivateIpv4(host)
}
