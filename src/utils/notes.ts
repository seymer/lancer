import type { NoteItem } from '../types'

/** Apple Notes-style retention window for Recently Deleted. */
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export function isExpiredTrash(note: NoteItem, now = Date.now()): boolean {
  return typeof note.deletedAt === 'number'
    && Number.isFinite(note.deletedAt)
    && now - note.deletedAt > TRASH_RETENTION_MS
}

/** Whole days left before a trashed note is purged, clamped to the retention window. */
export function trashDaysLeft(note: NoteItem, now = Date.now()): number {
  const deletedAt = note.deletedAt ?? now
  const remaining = TRASH_RETENTION_MS - (now - deletedAt)
  return Math.max(0, Math.ceil(remaining / 86_400_000))
}

/** Drop trashed notes older than the retention window, keeping active notes untouched. */
export function pruneExpiredTrash(notes: NoteItem[], now = Date.now()): NoteItem[] {
  return notes.filter(note => !isExpiredTrash(note, now))
}

/**
 * Reinsert a deleted note without overwriting notes added by another page
 * while the undo toast was open. A no-op if the id is already back.
 */
export function restoreNoteItem(
  items: NoteItem[],
  deleted: NoteItem,
  index: number,
): NoteItem[] {
  if (items.some(item => item.id === deleted.id)) return items
  const next = [...items]
  next.splice(Math.min(index, next.length), 0, deleted)
  return next
}
