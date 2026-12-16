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
  // Carrier-grade NAT (100.64.0.0/10) is not reachable from the public internet.
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true
  return false
}

function isPrivateIpv6(host: string): boolean {
  // Only literal IPv6 hosts contain a colon after the brackets are stripped.
  if (!host.includes(':')) return false
  const first = host.split(':')[0]
  if (!first) return false
  const value = Number.parseInt(first, 16)
  if (!Number.isFinite(value)) return false
  // Unique local addresses (fc00::/7) and link-local (fe80::/10).
  if (value >= 0xfc00 && value <= 0xfdff) return true
  if (value >= 0xfe80 && value <= 0xfebf) return true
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

  // URL keeps IPv6 hosts bracketed; a trailing dot is an equivalent FQDN
  // spelling (localhost. and nas.local. still resolve locally).
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
  if (!host) return false
  if (LOOPBACK_HOSTS.has(host)) return true
  if (host.endsWith('.localhost')) return true
  if (host.endsWith('.local')) return true
  return isPrivateIpv4(host) || isPrivateIpv6(host)
}
