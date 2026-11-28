import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveAsBookmarkFolder, saveAsNavGroup } from '../src/utils/readLaterTransfer'

function installStorage(existingNavUrls: string[] = []) {
  const store: Record<string, unknown> = {
    lancer_current_workspace: 'ws1',
    lancer_workspaces: JSON.stringify([{ id: 'ws1', name: 'Default', createdAt: 1 }]),
    lancer_workspace_ws1: JSON.stringify({
      groups: existingNavUrls.length
        ? [{ id: 'old', name: 'Old', collapsed: false, order: 0, items: existingNavUrls.map((url, i) => ({
            id: `old${i}`, name: `Old ${i}`, url, desc: '', icon: { type: 'auto', value: 'O', color: '' }, createdAt: 1,
          })) }]
        : [],
    }),
  }
  ;(globalThis as any).chrome = {
    storage: {
      local: {
        get: (key: string, cb: (r: Record<string, unknown>) => void) => cb({ [key]: store[key] }),
        set: (obj: Record<string, unknown>, cb: () => void) => { Object.assign(store, obj); cb() },
      },
      sync: { get: (_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({}) },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  }
  return store
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as any).chrome
})

describe('read later transfer', () => {
  it('creates a nav group with auto-icon cards and skips existing URLs', async () => {
    const store = installStorage(['https://example.com/old'])
    const result = await saveAsNavGroup([
      { url: 'https://example.com/old', title: 'Old' },
      { url: 'https://example.com/new', title: 'New site' },
      { url: 'https://example.com/new#anchor', title: 'New site again' },
    ], 'AI 资讯站')

    expect(result).toEqual({ ok: true, count: 1 })
    const data = JSON.parse(store.lancer_workspace_ws1 as string)
    expect(data.groups).toHaveLength(2)
    const created = data.groups[1]
    expect(created.name).toBe('AI 资讯站')
    expect(created.items).toHaveLength(1)
    expect(created.items[0]).toMatchObject({ name: 'New site', url: 'https://example.com/new' })
    expect(created.items[0].icon.type).toBe('auto')
  })

  it('drops non-http(s) links before creating a nav group', async () => {
    const store = installStorage()
    const result = await saveAsNavGroup([
      { url: 'javascript:alert(1)', title: 'Script' },
      { url: 'file:///etc/passwd', title: 'Local file' },
      { url: 'https://good.example/page', title: 'Good' },
    ], 'Safe links')

    expect(result).toEqual({ ok: true, count: 1 })
    const data = JSON.parse(store.lancer_workspace_ws1 as string)
    expect(data.groups[0].items.map((item: { url: string }) => item.url)).toEqual(['https://good.example/page'])
  })

  it('returns ok=false when every link already exists', async () => {
    installStorage(['https://example.com/a'])
    expect(await saveAsNavGroup([{ url: 'https://example.com/a', title: 'A' }], 'dup')).toEqual({ ok: false, count: 0 })
  })

  it('exports links into a bookmarks folder', async () => {
    installStorage()
    const create = vi.fn(async (props: { parentId?: string; title: string; url?: string }) => ({ id: `n${create.mock.calls.length}`, ...props }))
    ;(globalThis as any).chrome.bookmarks = {
      getTree: vi.fn(async () => [{ id: '0', children: [{ id: '1', title: 'Bookmarks bar' }, { id: '2', title: 'Other bookmarks' }] }]),
      create,
    }
    const result = await saveAsBookmarkFolder([
      { url: 'https://example.com/a', title: 'A' },
      { url: 'https://example.com/a', title: 'A again' },
    ], 'Lancer / AI 资讯站')

    expect(result).toEqual({ ok: true, count: 1 })
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[0][0]).toMatchObject({ parentId: '2', title: 'Lancer / AI 资讯站' })
    expect(create.mock.calls[1][0]).toMatchObject({ title: 'A', url: 'https://example.com/a' })
  })

  it('fails gracefully when bookmarks API is unavailable', async () => {
    installStorage()
    expect(await saveAsBookmarkFolder([{ url: 'https://example.com', title: 'A' }], 'X')).toEqual({ ok: false, count: 0 })
  })
})
