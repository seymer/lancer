import { describe, expect, it, vi } from 'vitest'
import { ReadLaterWidget } from '../src/components/ReadLaterWidget'
import { initLocale } from '../src/i18n'
import { clearSyncedCloudData } from '../src/store/storage'

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void

function installChrome(seed: unknown) {
  const store: Record<string, unknown> = {
    lancer_read_later: JSON.stringify(seed),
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
        get: (_k: unknown, cb?: (r: Record<string, unknown>) => void) => new Promise(resolve => setTimeout(() => { const r = {}; if (cb) cb(r); else resolve(r) }, 10)),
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

interface UndoDetail { message: string; undo: () => void | Promise<void> }

async function mount(seed: unknown): Promise<{ widget: ReadLaterWidget; toasts: UndoDetail[] }> {
  await clearSyncedCloudData()
  // Locales are lazy-loaded, so t() returns the raw key until this resolves.
  await initLocale('en')
  installChrome(seed)
  const widget = new ReadLaterWidget({ getOpenLinkIn: () => 'newTab', confirm: async () => true })
  document.body.appendChild((widget as any).el)
  await sleep(120)
  const toasts: UndoDetail[] = []
  document.addEventListener('lancer:undo-toast', (e) => {
    toasts.push((e as CustomEvent<UndoDetail>).detail)
  })
  return { widget, toasts }
}

const item = (id: string, title: string, addedAt: number) => ({
  id, url: `https://example.com/${id}`, title, addedAt,
})

describe('read later single-item delete is undoable', () => {
  it('removes one ungrouped item and offers an undo', async () => {
    const { widget, toasts } = await mount({
      ungrouped: [item('a', 'Alpha', 1), item('b', 'Beta', 2)],
      groups: [],
    })

    document.querySelector<HTMLElement>('.read-later-item[data-id="a"] .read-later-item-del')!.click()
    await sleep(150)

    expect(document.querySelector('.read-later-item[data-id="a"]')).toBeNull()
    expect(document.querySelectorAll('.read-later-item')).toHaveLength(1)
    expect(toasts).toHaveLength(1)
    // The toast names what disappeared, so the undo is unambiguous.
    expect(toasts[0].message).toContain('Alpha')

    await toasts[0].undo()
    await sleep(150)
    expect(document.querySelector('.read-later-item[data-id="a"]')).not.toBeNull()
    expect(document.querySelectorAll('.read-later-item')).toHaveLength(2)
    widget.destroy()
  })

  it('drops a group that lost its last item, and the undo brings the group back', async () => {
    const { widget, toasts } = await mount({
      ungrouped: [],
      groups: [{ id: 'g1', name: 'Reading', addedAt: 1, items: [item('c', 'Gamma', 1)] }],
    })

    // The ungrouped section always renders, so count real groups only.
    expect(document.querySelectorAll('.read-later-section-head[data-group-id]')).toHaveLength(1)
    document.querySelector<HTMLElement>('.read-later-item[data-id="c"] .read-later-item-del')!.click()
    await sleep(150)

    expect(document.querySelector('.read-later-item[data-id="c"]')).toBeNull()
    expect(document.querySelectorAll('.read-later-section-head[data-group-id]')).toHaveLength(0)
    expect(toasts).toHaveLength(1)

    await toasts[0].undo()
    await sleep(150)
    expect(document.querySelector('.read-later-item[data-id="c"]')).not.toBeNull()
    expect(document.querySelectorAll('.read-later-section-head[data-group-id]')).toHaveLength(1)
    widget.destroy()
  })

  it('leaves an already-empty group alone when deleting from a sibling', async () => {
    const { widget } = await mount({
      ungrouped: [],
      groups: [
        { id: 'g1', name: 'Empty', addedAt: 1, items: [] },
        { id: 'g2', name: 'Full', addedAt: 2, items: [item('d', 'Delta', 1), item('e', 'Epsilon', 2)] },
      ],
    })

    document.querySelector<HTMLElement>('.read-later-item[data-id="d"] .read-later-item-del')!.click()
    await sleep(150)

    // g2 keeps one item; the unrelated empty group is not swept away.
    const names = [...document.querySelectorAll('.read-later-section-title')].map(el => el.textContent ?? '')
    expect(names.some(n => n.includes('Full'))).toBe(true)
    expect(names.some(n => n.includes('Empty'))).toBe(true)
    widget.destroy()
  })
})
