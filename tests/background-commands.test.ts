import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface MockTab {
  id: number
  url: string
  title: string
  active?: boolean
}

let store: Map<string, string>
let tabs: MockTab[]
let removedTabs: number[]
let badgeText: string
let commandListener: ((command: string) => void) | null

function installChrome(): void {
  store = new Map()
  tabs = []
  removedTabs = []
  badgeText = ''
  commandListener = null
  const noopEvent = { addListener() {}, removeListener() {} }
  ;(globalThis as any).chrome = {
    storage: {
      local: {
        get(key: string, cb?: (result: Record<string, string>) => void) {
          const result: Record<string, string> = {}
          if (typeof key === 'string' && store.has(key)) result[key] = store.get(key)!
          if (cb) cb(result)
          return Promise.resolve(result)
        },
        set(obj: Record<string, string>, cb?: () => void) {
          for (const [key, value] of Object.entries(obj)) store.set(key, value)
          cb?.()
          return Promise.resolve()
        },
      },
      sync: {
        get: () => Promise.resolve({}),
        set: () => Promise.resolve(),
        remove: () => Promise.resolve(),
      },
      session: {
        get: () => Promise.resolve({}),
        set: () => Promise.resolve(),
      },
      onChanged: noopEvent,
    },
    runtime: {
      lastError: undefined,
      getURL: (p: string) => 'chrome-extension://test/' + p,
      onStartup: noopEvent,
      onInstalled: noopEvent,
      onMessage: noopEvent,
      onConnect: noopEvent,
    },
    alarms: {
      onAlarm: noopEvent,
      getAll: () => Promise.resolve([]),
      clear: () => Promise.resolve(),
      create() {},
    },
    notifications: {
      onClicked: noopEvent,
      create: () => Promise.resolve(),
    },
    tabs: {
      onCreated: noopEvent,
      onRemoved: noopEvent,
      onUpdated: noopEvent,
      query(query: { active?: boolean; currentWindow?: boolean; lastFocusedWindow?: boolean }) {
        let list = tabs
        if (query.active) list = list.filter(tab => tab.active)
        return Promise.resolve(list.map(tab => ({ ...tab })))
      },
      remove(ids: number | number[]) {
        const list = Array.isArray(ids) ? ids : [ids]
        removedTabs.push(...list)
        tabs = tabs.filter(tab => !list.includes(tab.id))
        return Promise.resolve()
      },
    },
    commands: {
      onCommand: {
        addListener(fn: (command: string) => void) { commandListener = fn },
      },
    },
    action: {
      setBadgeText({ text }: { text: string }) { badgeText = text; return Promise.resolve() },
      setBadgeBackgroundColor: () => Promise.resolve(),
    },
    sidePanel: { open: () => Promise.resolve(), close: () => Promise.resolve() },
  }
}

async function loadBackground(): Promise<void> {
  vi.resetModules()
  await import('../src/background')
}

function savedData() {
  const raw = store.get('lancer_read_later')
  return raw ? JSON.parse(raw) : null
}

describe('background extension commands', () => {
  beforeEach(installChrome)
  afterEach(() => { delete (globalThis as any).chrome })

  it('saves the active tab to Read Later and closes it', async () => {
    tabs = [
      { id: 1, url: 'https://example.com/article', title: 'Article', active: true },
      { id: 2, url: 'https://other.example/', title: 'Other' },
    ]
    await loadBackground()
    commandListener?.('save-current-tab')
    await vi.waitFor(() => expect(removedTabs).toEqual([1]))
    expect(savedData().ungrouped).toHaveLength(1)
    expect(savedData().ungrouped[0]).toMatchObject({
      url: 'https://example.com/article',
      title: 'Article',
    })
    expect(badgeText).toBe('✓')
  })

  it('keeps a duplicate tab open and does not save it twice', async () => {
    store.set('lancer_read_later', JSON.stringify({
      ungrouped: [{ id: 'i1', url: 'https://example.com/article', title: 'Article', addedAt: 1 }],
      groups: [],
    }))
    tabs = [{ id: 3, url: 'https://example.com/article#part', title: 'Article', active: true }]
    await loadBackground()
    commandListener?.('save-current-tab')
    await vi.waitFor(() => expect(badgeText).toBe('='))
    expect(savedData().ungrouped).toHaveLength(1)
    expect(removedTabs).toEqual([])
  })

  it('rejects internal pages without saving or closing anything', async () => {
    tabs = [{ id: 4, url: 'chrome://newtab/', title: 'New Tab', active: true }]
    await loadBackground()
    commandListener?.('save-current-tab')
    await vi.waitFor(() => expect(badgeText).toBe('!'))
    expect(savedData()).toBeNull()
    expect(removedTabs).toEqual([])
  })

  it('saves all unseen tabs as one group and closes them', async () => {
    store.set('lancer_read_later', JSON.stringify({
      ungrouped: [{ id: 'i1', url: 'https://saved.example/', title: 'Saved', addedAt: 1 }],
      groups: [],
    }))
    tabs = [
      { id: 10, url: 'https://saved.example/', title: 'Saved', active: true },
      { id: 11, url: 'https://one.example/', title: 'One' },
      { id: 12, url: 'https://two.example/', title: 'Two' },
      { id: 13, url: 'chrome://extensions/', title: 'Extensions' },
    ]
    await loadBackground()
    commandListener?.('save-all-tabs')
    await vi.waitFor(() => expect(removedTabs).toEqual([10, 11, 12]))
    const data = savedData()
    expect(data.groups).toHaveLength(1)
    expect(data.groups[0].items.map((item: { url: string }) => item.url))
      .toEqual(['https://one.example/', 'https://two.example/'])
    expect(badgeText).toBe('✓')
  })
})
