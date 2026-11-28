/** Keyboard equivalent for the Sortable drag handles used by widgets/groups. */

export interface ArrowReorderConfig {
  /** Human-readable description, e.g. t('dragToReorder'). */
  label: string
  getIndex: () => number
  getCount: () => number
  onMove: (from: number, to: number) => void
}

export function attachArrowReorder(handle: HTMLElement, config: ArrowReorderConfig): void {
  handle.tabIndex = 0
  if (!handle.hasAttribute('role')) handle.setAttribute('role', 'button')
  handle.setAttribute('aria-label', `${config.label} (↑/↓)`)
  handle.title = config.label
  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    const from = config.getIndex()
    const to = from + (e.key === 'ArrowUp' ? -1 : 1)
    if (from < 0 || to < 0 || to >= config.getCount() || from === to) return
    e.preventDefault()
    e.stopPropagation()
    config.onMove(from, to)
  })
}

export function createReorderHandle(className: string, label: string, config: Omit<ArrowReorderConfig, 'label'>): HTMLButtonElement {
  const handle = document.createElement('button')
  handle.type = 'button'
  handle.className = className
  handle.textContent = '↕'
  attachArrowReorder(handle, { ...config, label })
  return handle
}
