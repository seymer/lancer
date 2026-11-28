/**
 * Global keyboard activation for ARIA role="button"/"switch"/"checkbox"
 * elements that use a plain <div>/<span> (native <button> already handles
 * Enter/Space).
 * Register once per page via `enableRoleKeyboardActivation()`.
 */
export function enableRoleKeyboardActivation(): void {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const el = e.target as HTMLElement | null
    if (!el) return
    const role = el.getAttribute('role')
    if (role !== 'button' && role !== 'switch' && role !== 'checkbox') return
    e.preventDefault()
    el.click()
  })
}
