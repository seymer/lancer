/** Global policy for secondary confirmation dialogs. */

export type ConfirmPolicy = 'all' | 'essential' | 'none'

let current: ConfirmPolicy = 'essential'

export function setConfirmPolicy(policy: ConfirmPolicy): void {
  current = policy
}

export function getConfirmPolicy(): ConfirmPolicy {
  return current
}

/** Called by ConfirmModal before opening a dialog. */
export function shouldConfirm(essential: boolean): boolean {
  if (current === 'none') return false
  if (current === 'essential' && !essential) return false
  return true
}
