import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { clearSyncedCloudData } from '../src/store/storage'

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void

function installChrome() {
  const store: Record<string, unknown> = {
    lancer_read_later: JSON.stringify({
      ungrouped: [
        { id: 'a', url: 'http://localhost:3000/', title: 'Frontend', addedAt: 1 },
        { id: 'b', url: 'http://localhost:5173/app', title: 'Vite app', addedAt: 2 },
        { id: 'c', url: 'https://example.com', title: 'Example', addedAt: 3 },
      ],
      groups: [],
    }),
    lancer_data: JSON.stringify({ settings: { openLinkIn: 'newTab', syncEnabled: false } }),
  }
  const listeners = new Set<Listener>()
  ;(globalThis as any).chrome = {
    storage: {
      local: {
        get: (k: string, cb: (r: Record<string, unknown>) => void) => cb({ [k]: store[k] }),
        set: (o: Record<string, unknown>, cb: () => void) => {
          for (const [k, v] of Object.entries(o)) {
            const old = store[k]
            store[k] = v
            listeners.forEach(l => l({ [k]: { oldValue: old, newValue: v } }, 'local'))
          }
          cb()
        },
      },
      sync: {
        get: (_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({}),
        set: (_o: unknown, cb?: () => void) => cb?.(),
        remove: (_k: unknown, cb?: () => void) => cb?.(),
      },
      onChanged: { addListener: (l: Listener) => listeners.add(l), removeListener: (l: Listener) => listeners.delete(l) },
    },
    runtime: { getURL: (p: string) => 'chrome-extension://fake/' + p },
    tabs: { create: vi.fn(async () => ({}) as chrome.tabs.Tab), update: vi.fn(async () => ({}) as chrome.tabs.Tab) },
    extension: { isAllowedFileSchemeAccess: (cb: (v: boolean) => void) => cb(true) },
  }
}

const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve() }

describe('local link labels', () => {
  let widget: ReadLaterWidget | null = null

  afterEach(async () => {
    await clearSyncedCloudData()
    widget?.destroy()
    widget = null
    vi.restoreAllMocks()
    delete (globalThis as any).chrome
    document.body.innerHTML = ''
  })

  it('shows a port prefix on local items in the default view', async () => {
    installChrome()
    widget = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: async () => true })
    document.body.appendChild((widget as any).el)
    await flush()

    const titles = Array.from(document.querySelectorAll<HTMLAnchorElement>('.read-later-link'))
      .map(a => a.textContent)
    expect(titles).toEqual(['3000 Frontend', '5173 Vite app', 'Example'])
  })

  it('groups local servers by port in the by-domain view', async () => {
    installChrome()
    widget = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: async () => true })
    document.body.appendChild((widget as any).el)
    await flush()

    document.querySelector<HTMLButtonElement>('#rlViewToggle')!.click()
    await flush()

    const sections = Array.from(document.querySelectorAll<HTMLElement>('.read-later-section-title'))
      .map(el => el.textContent?.trim().replace(/\s+/g, ' '))
    expect(sections.some(s => s?.includes('localhost:3000 (1)'))).toBe(true)
    expect(sections.some(s => s?.includes('localhost:5173 (1)'))).toBe(true)
    expect(sections.some(s => s?.includes('Example.com (1)'))).toBe(true)
  })
})
