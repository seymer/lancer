import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { clearSyncedCloudData } from '../src/store/storage'

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void

function installChrome(openLinkIn: 'newTab' | 'currentTab') {
  const store: Record<string, unknown> = {
    lancer_read_later: JSON.stringify({
      ungrouped: [],
      groups: [{
        id: 'g1', name: 'Group', addedAt: 1,
        items: [
          { id: 'a', url: 'https://example.com/a', title: 'A' },
          { id: 'b', url: 'https://example.com/b', title: 'B' },
        ],
      }],
    }),
    lancer_data: JSON.stringify({ settings: { openLinkIn, syncEnabled: false } }),
  }
  const listeners = new Set<Listener>()
  const tabs = {
    create: vi.fn(async (_props: { url: string }) => ({ id: 1 })),
    update: vi.fn(async (_props: { url: string }) => ({ id: 1 })),
  }
  ;(globalThis as any).chrome = {
    storage: {
      local: {
        get: (key: string, cb: (r: Record<string, unknown>) => void) => cb({ [key]: store[key] }),
        set: (obj: Record<string, unknown>, cb: () => void) => {
          for (const [k, v] of Object.entries(obj)) {
            const oldValue = store[k]
            store[k] = v
            listeners.forEach(l => l({ [k]: { oldValue, newValue: v } }, 'local'))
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
    tabs,
  }
  return { store, tabs }
}

const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve() }

describe('read later link clicks', () => {
  let widget: ReadLaterWidget | null = null

  afterEach(async () => {
    await clearSyncedCloudData() // reset module-level sync caches between tests
    widget?.destroy()
    widget = null
    vi.restoreAllMocks()
    delete (globalThis as any).chrome
    document.body.innerHTML = ''
  })

  it('opens every clicked link through chrome.tabs.create in newTab mode', async () => {
    const { tabs } = installChrome('newTab')
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null as any)
    widget = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: async () => true })
    document.body.appendChild((widget as any).el)
    await flush()

    const links = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('.read-later-link'))
    expect(links().map(a => a.textContent)).toEqual(['A', 'B'])

    links()[0].click()
    await flush()
    expect(tabs.create).toHaveBeenCalledTimes(1)
    expect(tabs.create).toHaveBeenCalledWith({ url: 'https://example.com/a' })

    links()[0].click()
    await flush()
    expect(tabs.create).toHaveBeenCalledTimes(2)
    expect(tabs.create).toHaveBeenCalledWith({ url: 'https://example.com/b' })
    expect(tabs.update).not.toHaveBeenCalled()
    expect(openSpy).not.toHaveBeenCalled()
  })

  it('opens every clicked link through chrome.tabs.update in currentTab mode', async () => {
    const { tabs } = installChrome('currentTab')
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null as any)
    widget = new ReadLaterWidget({ getOpenLinkIn: () => 'currentTab', confirm: async () => true })
    document.body.appendChild((widget as any).el)
    await flush()

    const links = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('.read-later-link'))
    expect(links().length).toBe(2)
    links()[0].click()
    await flush()
    links()[0].click()
    await flush()

    expect(tabs.update).toHaveBeenCalledTimes(2)
    expect(tabs.update).toHaveBeenNthCalledWith(1, { url: 'https://example.com/a' })
    expect(tabs.update).toHaveBeenNthCalledWith(2, { url: 'https://example.com/b' })
    expect(tabs.create).not.toHaveBeenCalled()
    expect(openSpy).not.toHaveBeenCalled()
  })
})
