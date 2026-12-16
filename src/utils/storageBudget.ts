/**
 * Local storage caps. chrome.storage.local allows ~10MB without the
 * `unlimitedStorage` permission, and several collections have multiplicative
 * limits (notes x text length, workspace x groups x items). The per-key caps
 * below keep every collection bounded and, together, stay under that quota.
 */
export const STORAGE_LIMITS: Record<string, number> = {
  lancer_notes: 2.5 * 1024 * 1024,
  lancer_calendar_notes: 1 * 1024 * 1024,
  lancer_read_later: 2.5 * 1024 * 1024,
  lancer_data: 0.5 * 1024 * 1024,
  // Prefix cap applied to every lancer_workspace_<id> record.
  lancer_workspace_: 0.15 * 1024 * 1024,
}

export class StorageQuotaError extends Error {
  constructor(
    readonly key: string,
    readonly bytes: number,
    readonly limit: number,
  ) {
    super(`Storage limit for ${key}: ${bytes} bytes exceeds ${limit}`)
    this.name = 'StorageQuotaError'
  }
}

/** UTF-8 byte length of a value about to be written to chrome.storage. */
export function storageBytes(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length
  let bytes = 0
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdfff) bytes += 4
    else bytes += 3
  }
  return bytes
}

/** Reject a write before it can exhaust the extension's local quota. */
export function assertStorageBudget(key: string, value: string): void {
  const exact = STORAGE_LIMITS[key]
  const prefix = Object.keys(STORAGE_LIMITS).find(name => name.endsWith('_') && key.startsWith(name))
  const limit = exact ?? (prefix ? STORAGE_LIMITS[prefix] : undefined)
  if (limit === undefined) return
  const bytes = storageBytes(value)
  if (bytes > limit) throw new StorageQuotaError(key, bytes, limit)
}
