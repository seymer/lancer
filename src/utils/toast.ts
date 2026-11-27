/** Ask the host page to show an undoable toast. */
export function showUndoToast(message: string, undo: () => void | Promise<void>): void {
  document.dispatchEvent(new CustomEvent('lancer:undo-toast', { detail: { message, undo } }))
}
