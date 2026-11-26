import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeExtraNewTabs, isNewTabUrl, resolveNewTabKeepId } from '../src/utils/tabCleanup'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { clearSyncedCloudData } from '../src/store/storage'

const BASE = 'chrome-extension://fake/src/pages/newtab/index.html'

function installTabs(tabs: { id: number; url: string; active?: boolean }[], currentId?: number) {
  const remove = vi.fn(async (_ids: number[]) => {})
  ;(globalThis as any).chrome = {
    runtime: { getURL: (p: string) => 'chrome-extension://fake/' + p },
    tabs: {
      query: vi.fn((_info: unknown, cb?: (t: unknown) => void) => {
        if (cb) { cb(tabs); return undefined }
        return Promise.resolve(tabs)
      }),
      getCurrent: vi.fn(async () => (currentId == null ? undefined : { id: currentId })),
      remove,
    },
    storage: {
      onChanged: { addListener: () => {}, removeListener: () => {} },
      local: { get: (_k: string, cb: (r: Record<string, unknown>) => void) => cb({}) },
    },
  }
  return remove
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as any).chrome
  document.body.innerHTML = ''
})

describe('tab cleanup', () => {
  it('recognises dashboard tabs including workspace hashes', () => {
    installTabs([])
    expect(isNewTabUrl(`${BASE}#ws-ws_abc`)).toBe(true)
    expect(isNewTabUrl('chrome://newtab/')).toBe(true)
    expect(isNewTabUrl('https://example.com')).toBe(false)
    expect(isNewTabUrl(undefined)).toBe(false)
  })

  it('keeps the tab hosting the widget before the active one', async () => {
    const tabs = [
      { id: 1, url: `${BASE}#ws-a` },
      { id: 2, url: `${BASE}#ws-b`, active: true },
    ]
    installTabs(tabs, 1)
    expect(await resolveNewTabKeepId(tabs as any)).toBe(1)
  })

  it('keeps the active dashboard tab when there is no hosting tab', async () => {
    const tabs = [
      { id: 1, url: `${BASE}#ws-a` },
      { id: 2, url: `${BASE}#ws-b`, active: true },
    ]
    installTabs(tabs)
    expect(await resolveNewTabKeepId(tabs as any)).toBe(2)
  })

  it('closes every dashboard tab except the kept one', async () => {
    const tabs = [
      { id: 1, url: `${BASE}#ws-a` },
      { id: 2, url: `${BASE}#ws-b`, active: true },
      { id: 3, url: `${BASE}#ws-c` },
      { id: 4, url: 'https://example.com' },
    ]
    const remove = installTabs(tabs, 2)
    const closed = await closeExtraNewTabs()
    expect(closed).toEqual([1, 3])
    expect(remove).toHaveBeenCalledWith([1, 3])
  })

  it('Add all closes collected tabs and extra newtabs but keeps the current one', async () => {
    await clearSyncedCloudData()
    const tabs = [
      { id: 1, url: `${BASE}#ws-a` },
      { id: 2, url: `${BASE}#ws-b` },
      { id: 3, url: `${BASE}#ws-c` },
      { id: 4, url: 'https://example.com/page' },
    ]
    const remove = installTabs(tabs, 2)
    ;(globalThis as any).chrome.storage.local.get = (_k: string, cb: (r: Record<string, unknown>) => void) => cb({
      lancer_read_later: JSON.stringify({ ungrouped: [], groups: [] }),
      lancer_data: JSON.stringify({ settings: { openLinkIn: 'newTab', syncEnabled: false } }),
    })
    ;(globalThis as any).chrome.storage.local.set = (_o: unknown, cb: () => void) => cb()
    ;(globalThis as any).chrome.storage.sync = { get: (_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({}) }
    ;(globalThis as any).chrome.extension = { isAllowedFileSchemeAccess: (cb: (v: boolean) => void) => cb(true) }
    ;(globalThis as any).chrome.tabs.create = vi.fn(async () => ({ id: 5 }))

    const widget = new ReadLaterWidget({
      getOpenLinkIn: () => 'newTab',
      confirm: async () => true,
    })
    document.body.appendChild((widget as any).el)
    for (let i = 0; i < 50; i++) await Promise.resolve()

    document.querySelector<HTMLButtonElement>('#rlAddAll')!.click()
    for (let i = 0; i < 10; i++) await Promise.resolve()
    document.querySelector<HTMLButtonElement>('#rlAddAllConfirm')!.click()
    for (let i = 0; i < 100; i++) await Promise.resolve()

    const closed = remove.mock.calls.flat(2)
    expect(closed).toContain(4)
    expect(closed).toContain(1)
    expect(closed).toContain(3)
    expect(closed).not.toContain(2)
    widget.destroy()
  })

  it('exposes a manual cleanup button in the widget', async () => {
    await clearSyncedCloudData()
    const remove = installTabs([
      { id: 1, url: `${BASE}#ws-a` },
      { id: 2, url: `${BASE}#ws-b`, active: true },
    ], 1)
    ;(globalThis as any).chrome.storage.local.get = (_k: string, cb: (r: Record<string, unknown>) => void) => cb({
      lancer_read_later: JSON.stringify({ ungrouped: [], groups: [] }),
      lancer_data: JSON.stringify({ settings: { openLinkIn: 'newTab', syncEnabled: false } }),
    })
    ;(globalThis as any).chrome.storage.local.set = (_o: unknown, cb: () => void) => cb()
    ;(globalThis as any).chrome.storage.sync = { get: (_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({}) }
    ;(globalThis as any).chrome.extension = { isAllowedFileSchemeAccess: (cb: (v: boolean) => void) => cb(true) }

    const toasts: string[] = []
    const widget = new ReadLaterWidget({
      getOpenLinkIn: () => 'newTab',
      confirm: async () => true,
      onToast: msg => toasts.push(msg),
    })
    document.body.appendChild((widget as any).el)
    for (let i = 0; i < 50; i++) await Promise.resolve()

    document.querySelector<HTMLButtonElement>('#rlCloseNewTabs')!.click()
    for (let i = 0; i < 50; i++) await Promise.resolve()

    expect(remove).toHaveBeenCalledWith([2])
    expect(toasts.length).toBeGreaterThan(0)
    widget.destroy()
  })
})
