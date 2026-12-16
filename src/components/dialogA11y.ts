/**
 * Shared focus handling for dialogs created by components.
 *
 * The new tab page also has a document-level Tab handler. Registering these
 * handlers in the capture phase and stopping propagation lets the topmost
 * dialog win when several dialogs are stacked (for example a confirm dialog
 * above the workspace manager).
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function isVisible(el: HTMLElement): boolean {
  return !el.hidden && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0
}

/** The last visible modal dialog in DOM order is treated as the topmost one. */
export function getTopmostDialog(): HTMLElement | null {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  let topmost: HTMLElement | null = null
  dialogs.forEach(dialog => {
    if (isVisible(dialog)) topmost = dialog
  })
  return topmost
}

export function isTopmostDialog(dialog: HTMLElement): boolean {
  return getTopmostDialog() === dialog
}

export function getDialogFocusable(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(el =>
    isVisible(el) && !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  )
}

/**
 * Trap Tab inside `dialog` when it is the topmost dialog.
 * Returns true when the key event was consumed.
 */
export function trapDialogTab(e: KeyboardEvent, dialog: HTMLElement): boolean {
  if (e.key !== 'Tab' || !isTopmostDialog(dialog)) return false
  const focusable = getDialogFocusable(dialog)
  if (focusable.length === 0) {
    e.preventDefault()
    return true
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  if (!dialog.contains(active)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
    return true
  }
  if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
  return true
}

/**
 * Use this from a document keydown handler registered in the capture phase.
 * Escape and Tab are handled only for the topmost dialog; other dialogs keep
 * waiting until they are on top.
 */
export function handleDialogKeydown(e: KeyboardEvent, dialog: HTMLElement, onEscape: () => void): void {
  if (!isVisible(dialog) || !isTopmostDialog(dialog)) return
  if (trapDialogTab(e, dialog)) {
    e.stopPropagation()
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    onEscape()
  }
}

/**
 * Mark everything outside the topmost modal dialog as inert, so the virtual
 * cursor / tab order cannot wander into the page behind it. Dialogs are
 * appended to <body>, so their sibling roots are safe to toggle. Announcement
 * regions stay live.
 */
export function syncBackgroundInert(): void {
  const topmost = getTopmostDialog()
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue
    // Stylesheets and scripts are not interactive content.
    if (child.tagName === 'SCRIPT' || child.tagName === 'LINK' || child.tagName === 'STYLE') continue
    // Live regions (toasts, search status) must stay announced.
    if (child.getAttribute('role') === 'status' || child.hasAttribute('aria-live')) continue
    if (topmost && child.contains(topmost)) {
      child.removeAttribute('inert')
      continue
    }
    if (topmost) child.setAttribute('inert', '')
    else child.removeAttribute('inert')
  }
}

/** Focus a dialog's preferred element (or its first focusable element). */
export function focusDialog(
  dialog: HTMLElement,
  preferred?: HTMLElement | null | (() => HTMLElement | null),
): void {
  syncBackgroundInert()
  requestAnimationFrame(() => {
    if (!isVisible(dialog)) return
    // Resolve lazy targets inside the frame: callers that build the dialog's
    // body right after creating it have their content in place by now.
    const candidate = typeof preferred === 'function' ? preferred() : preferred
    const target = candidate && dialog.contains(candidate) && isVisible(candidate)
      ? candidate
      : getDialogFocusable(dialog)[0]
    target?.focus()
  })
}

/** Restore focus to the element that opened a dialog, if it is still usable. */
export function restoreFocus(previouslyFocused: HTMLElement | null): void {
  // Closing code hides/removes the dialog after calling this, so wait for the
  // current task to finish mutating the DOM, then un-inert the page before
  // moving focus back into it. Focusing an inert ancestor is a no-op.
  queueMicrotask(() => {
    syncBackgroundInert()
    if (previouslyFocused && previouslyFocused.isConnected && isVisible(previouslyFocused)) {
      previouslyFocused.focus()
    }
  })
}

/**
 * Keydown + focus lifecycle for a dynamically created dialog (used by the
 * read-later overlays and the nested workspace dialogs).
 */
export class DialogFocusScope {
  private handler: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor(
    private dialog: HTMLElement,
    private onEscape: () => void,
    private preferredFocus?: () => HTMLElement | null,
  ) {}

  activate(): void {
    if (this.handler) return
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.handler = (e: KeyboardEvent) => handleDialogKeydown(e, this.dialog, this.onEscape)
    document.addEventListener('keydown', this.handler, true)
    focusDialog(this.dialog, () => this.preferredFocus?.() ?? null)
  }

  deactivate(): void {
    if (this.handler) {
      document.removeEventListener('keydown', this.handler, true)
      this.handler = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
  }
}
