import type { NoteItem } from '../types'

/** A removed note together with the position it occupied, for ordered undo. */
export interface RemovedNote {
  note: NoteItem
  index: number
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

/** Restore several removed notes in reverse order to keep their original positions. */
export function restoreRemovedNotes(items: NoteItem[], removed: RemovedNote[]): NoteItem[] {
  let restored = items
  for (const entry of [...removed].sort((a, b) => b.index - a.index)) {
    restored = restoreNoteItem(restored, entry.note, entry.index)
  }
  return restored
}
