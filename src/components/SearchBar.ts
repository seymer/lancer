import type { AppData } from '../types'

export interface SearchBarCallbacks {
  onQuery: (q: string) => void
  onClear: () => void
}

export class SearchBar {
  private input: HTMLInputElement

  constructor(cbs: SearchBarCallbacks) {
    this.input = document.createElement('input')
    this.input.className = 'search-input'
    this.input.placeholder = 'Search...'
    this.input.autocomplete = 'off'
    this.input.spellcheck = false

    this.input.addEventListener('input', () => {
      const q = this.input.value.trim()
      q ? cbs.onQuery(q) : cbs.onClear()
    })

    this.input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        this.input.value = ''
        cbs.onClear()
      }
    })

    // Global shortcut: / or Ctrl+K
    document.addEventListener('keydown', e => {
      const tag = (document.activeElement as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
        e.preventDefault()
        this.input.focus()
      }
    })
  }

  /** Filter data and return matching items for rendering */
  static filter(data: AppData, q: string) {
    const lower = q.toLowerCase()
    const results: { groupName: string; item: import('../types').NavItem }[] = []
    data.groups.forEach(g => {
      g.items.forEach(item => {
        if (
          item.name.toLowerCase().includes(lower) ||
          item.url.toLowerCase().includes(lower) ||
          (item.desc ?? '').toLowerCase().includes(lower)
        ) {
          results.push({ groupName: g.name, item })
        }
      })
    })
    return results
  }

  getEl(): HTMLInputElement { return this.input }

  focus(): void { this.input.focus() }

  getValue(): string { return this.input.value }
}
