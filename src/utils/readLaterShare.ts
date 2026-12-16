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

/** Absolute local file URL, e.g. file:///Users/me/page.html */
export function isLocalFileUrl(url: string): boolean {
  return /^file:\/\/\//i.test(url) && url.length > 'file:///'.length
}

/**
 * Only absolute http(s) and absolute local file URLs are allowed in a share
 * code. `file://host/share` is a network share that the extension cannot
 * open, so it is rejected along with javascript:/data:/chrome:.
 */
function normalizeUrl(raw: string): string | null {
  const cleaned = raw.replace(/[\x00-\x1f\x7f]/g, '').trim()
  if (!cleaned) return null
  try {
    const url = new URL(cleaned)
    if (url.protocol === 'file:') return isLocalFileUrl(cleaned) ? url.href : null
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

function encodeItems(name: string | undefined, items: { url: string; title: string }[]): string {
  const compact = {
    v: 1,
    ...(name ? { n: name.slice(0, MAX_NAME_LEN) } : {}),
    i: items.map(item => [item.url, (item.title || item.url).slice(0, MAX_TITLE_LEN)]),
  }
  return PREFIX + toBase64Url(JSON.stringify(compact))
}

export interface FitReadLaterShare {
  /** The largest code that both the encoder and decoder accept. */
  code: string
  /** Items actually present in `code`. */
  included: number
  /** Items the caller offered, before the item/byte caps. */
  total: number
}

/**
 * Fit a payload into one share code. The decoder caps codes at MAX_ITEMS and
 * MAX_CODE_LENGTH, so the encoder must use the same budget; otherwise a large
 * "share all" produces a code the importer silently truncates or rejects.
 * Items are kept in order and dropped from the tail when the byte cap bites.
 */
export function fitReadLaterShare(payload: ReadLaterSharePayload): FitReadLaterShare {
  const total = payload.items.length
  const capped = payload.items.slice(0, MAX_ITEMS)
  let bestCode = encodeItems(payload.name, [])
  let bestCount = 0
  let low = 0
  let high = capped.length
  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    const code = encodeItems(payload.name, capped.slice(0, mid))
    if (code.length <= MAX_CODE_LENGTH) {
      bestCode = code
      bestCount = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return { code: bestCode, included: bestCount, total }
}

export function encodeReadLaterShare(payload: ReadLaterSharePayload): string {
  return fitReadLaterShare(payload).code
}

/**
 * Human-readable sharing format: one "title — URL" line per link. This is
 * meant to be pasted straight into a chat or document, unlike the LRL1 code
 * which only Lancer can import. A link without a distinct title prints as a
 * bare URL so re-importing it does not produce "url — url".
 */
export function formatReadableShare(items: { url: string; title: string }[]): string {
  return items.map((item) => {
    const title = (item.title || '').trim()
    return !title || title === item.url ? item.url : `${title} — ${item.url}`
  }).join('\n')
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

/**
 * Split one pasted line into title + URL. Our readable format is
 * "title — URL", but titles may contain dashes themselves, so only the last
 * separator whose right-hand side is a valid URL counts. Bare URLs are kept
 * as-is with the URL acting as the title.
 */
function parseReadableLine(line: string): { url: string; title: string } | null {
  const whole = normalizeUrl(line)
  if (whole) return { url: whole, title: whole }

  const separators = [...line.matchAll(/[—–\t]/g)].map(match => match.index ?? 0)
  for (let i = separators.length - 1; i >= 0; i--) {
    const url = normalizeUrl(line.slice(separators[i] + 1))
    if (!url) continue
    const title = line.slice(0, separators[i]).trim()
    return { url, title: (title || url).slice(0, MAX_TITLE_LEN) }
  }
  return null
}

/** Parse a pasted "title — URL" / bare-URL list, dropping duplicates. */
function parseReadableList(text: string): { url: string; title: string }[] {
  const items: { url: string; title: string }[] = []
  const seen = new Set<string>()
  for (const rawLine of text.split(/\r?\n/)) {
    if (items.length >= MAX_ITEMS) break
    // Tolerate bullets and numbered lists pasted from Notes or a chat.
    const line = rawLine.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()
    if (!line) continue
    const parsed = parseReadableLine(line)
    if (!parsed || seen.has(parsed.url)) continue
    seen.add(parsed.url)
    items.push(parsed)
  }
  return items
}

/**
 * Accept either share format: an `LRL1:` code, or the readable list we hand
 * out. Sharing offers both, so importing must accept both — otherwise the
 * list can be sent but never received. Returns null when nothing parses.
 */
export function parseReadLaterShare(input: string): ReadLaterSharePayload | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  if (trimmed.startsWith(PREFIX)) return decodeReadLaterShare(trimmed)
  const items = parseReadableList(trimmed)
  return items.length > 0 ? { items } : null
}
