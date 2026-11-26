import { describe, expect, it, vi } from 'vitest'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { clearSyncedCloudData } from '../src/store/storage'

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void

function installChrome() {
  const store: Record<string, unknown> = {
    lancer_read_later: JSON.stringify({
      ungrouped: [
        { id: 'a', url: 'https://example.com/a', title: 'A', addedAt: 1 },
        { id: 'b', url: 'https://example.com/b', title: 'B', addedAt: 2 },
      ],
      groups: [],
    }),
    // sync on -> getReadLaterData() does an async chrome.storage.sync.get
    lancer_data: JSON.stringify({ settings: { openLinkIn: 'newTab', syncEnabled: true } }),
  }
  const listeners = new Set<Listener>()
  ;(globalThis as any).chrome = {
    storage: {
      local: {
        get: (k: string, cb: (r: Record<string, unknown>) => void) => cb({ [k]: store[k] }),
        set: (o: Record<string, unknown>, cb: () => void) => {
          for (const [k, v] of Object.entries(o)) {
            const oldValue = store[k]
            store[k] = v
            listeners.forEach(l => l({ [k]: { oldValue, newValue: v } }, 'local'))
          }
          cb()
        },
      },
      sync: {
        // Deliberate latency, like a real cross-device sync read.
        get: (_k: unknown, cb?: (r: Record<string, unknown>) => void) => new Promise(resolve => setTimeout(() => { const r = {}; if (cb) cb(r); else resolve(r) }, 30)),
        set: (_o: unknown, cb?: () => void) => cb?.(),
        remove: (_k: unknown, cb?: () => void) => cb?.(),
      },
      onChanged: { addListener: (l: Listener) => listeners.add(l), removeListener: (l: Listener) => listeners.delete(l) },
    },
    runtime: { getURL: (p: string) => 'chrome-extension://fake/' + p },
    tabs: { create: vi.fn(async () => ({ id: 1 })), update: vi.fn(async () => ({ id: 1 })) },
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('read later render count per click', () => {
  it('rebuilds the list only once per link click', async () => {
    await clearSyncedCloudData()
    installChrome()
    const widget = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: async () => true })
    document.body.appendChild((widget as any).el)
    await sleep(120)

    const list = document.querySelector('#rlList')!
    let sectionAdds = 0
    const observer = new MutationObserver(records => {
      for (const r of records) {
        for (const n of Array.from(r.addedNodes)) {
          if (n instanceof HTMLElement && n.classList.contains('read-later-section')) sectionAdds++
        }
      }
    })
    observer.observe(list, { childList: true, subtree: true })

    document.querySelector<HTMLAnchorElement>('.read-later-link')!.click()
    await sleep(150)
    observer.disconnect()
    widget.destroy()
    expect(sectionAdds).toBe(1)
  })
})
