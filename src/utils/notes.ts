import type { NoteItem } from '../types'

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
