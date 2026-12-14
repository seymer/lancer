/**
 * Share-code codec for Read Later lists.
 *
 * Code format: `LRL1:<base64url(JSON)>`. The JSON uses short keys to keep the
 * code short enough to paste into a chat app:
 *   { v: 1, n?: name, i: [[url, title], ...] }
 *
 * Everything stays client-side — no server, no account, no host permissions.
 */

export interface ReadLaterSharePayload {
  name?: string
  items: { url: string; title: string }[]
}

const PREFIX = 'LRL1:'
const MAX_CODE_LENGTH = 200_000
const MAX_ITEMS = 500
const MAX_TITLE_LEN = 500
const MAX_NAME_LEN = 200

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): string {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

/** Only absolute http(s) URLs are allowed in a share code. */
function normalizeUrl(raw: string): string | null {
  const cleaned = raw.replace(/[\x00-\x1f\x7f]/g, '').trim()
  if (!cleaned) return null
  try {
    const url = new URL(cleaned)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

export function encodeReadLaterShare(payload: ReadLaterSharePayload): string {
  const compact = {
    v: 1,
    ...(payload.name ? { n: payload.name.slice(0, MAX_NAME_LEN) } : {}),
    i: payload.items.map(item => [item.url, (item.title || item.url).slice(0, MAX_TITLE_LEN)]),
  }
  return PREFIX + toBase64Url(JSON.stringify(compact))
}

/**
 * Human-readable sharing format: one "title — URL" line per link. This is
 * meant to be pasted straight into a chat or document, unlike the LRL1 code
 * which only Lancer can import.
 */
export function formatReadableShare(items: { url: string; title: string }[]): string {
  return items.map(item => `${item.title || item.url} — ${item.url}`).join('\n')
}

/**
 * Decode and validate a share code. Invalid entries are dropped rather than
 * rejecting the whole code, so a partly broken code still imports its good
 * links. Returns null when there is nothing usable.
 */
export function decodeReadLaterShare(code: string): ReadLaterSharePayload | null {
  const trimmed = code.trim()
  if (!trimmed.startsWith(PREFIX)) return null
  const body = trimmed.slice(PREFIX.length)
  if (!body || body.length > MAX_CODE_LENGTH || !/^[A-Za-z0-9_-]+$/.test(body)) return null

  try {
    const parsed = JSON.parse(fromBase64Url(body)) as { v?: unknown; n?: unknown; i?: unknown }
    if (parsed.v !== 1 || !Array.isArray(parsed.i)) return null

    const items: { url: string; title: string }[] = []
    for (const raw of parsed.i) {
      if (!Array.isArray(raw) || typeof raw[0] !== 'string' || typeof raw[1] !== 'string') continue
      const url = normalizeUrl(raw[0])
      if (!url) continue
      items.push({ url, title: raw[1].slice(0, MAX_TITLE_LEN) || url })
      if (items.length >= MAX_ITEMS) break
    }
    if (items.length === 0) return null

    const name = typeof parsed.n === 'string' ? parsed.n.slice(0, MAX_NAME_LEN) : undefined
    return { ...(name ? { name } : {}), items }
  } catch {
    return null
  }
}
