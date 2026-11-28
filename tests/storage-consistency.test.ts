import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppData } from '../src/types'
import { loadData, saveData, subscribeDataStorage, subscribeQuickLinksStorage } from '../src/store/storage'


type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void

function installChrome() {
  const store: Record<string, unknown> = {}
  const listeners = new Set<Listener>()
  ;(globalThis as any).chrome = {
    storage: {
      local: {
        get: (key: string, cb: (r: Record<string, unknown>) => void) => cb({ [key]: store[key] }),
        set: (obj: Record<string, unknown>, cb: () => void) => {
          for (const [key, value] of Object.entries(obj)) {
            const oldValue = store[key]
            store[key] = value
            listeners.forEach(listener => listener({ [key]: { oldValue, newValue: value } }, 'local'))
          }
          cb()
        },
      },
      onChanged: {
        addListener: (listener: Listener) => { listeners.add(listener) },
        removeListener: (listener: Listener) => { listeners.delete(listener) },
      },
    },
  }
  return { store, listeners }
}

async function freshData(): Promise<AppData> {
  localStorage.clear()
  return loadData()
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as any).chrome
})

describe('serialized whole-object writes', () => {
  beforeEach(() => { localStorage.clear() })

  it('keeps changes from both concurrent saves of the same object', async () => {
    // Load twice so both writes carry the same storage origin. Shallow copies
    // intentionally drop that non-enumerable metadata.
    const first = await loadData()
    const second = await loadData()
    first.settings.theme = 'light'
    second.settings.language = 'ja'

    await Promise.all([saveData(first), saveData(second)])

    const saved = await loadData()
    expect(saved.settings.theme).toBe('light')
    expect(saved.settings.language).toBe('ja')
  })

  it('merges a write made by another context instead of overwriting it', async () => {
    const local = await loadData()
    const raw = localStorage.getItem('lancer_data')!
    const remote = JSON.parse(raw) as AppData
    remote.settings.sidebarHidden = ['note']
    localStorage.setItem('lancer_data', JSON.stringify(remote))

    local.settings.language = 'ja'
    await saveData(local)

    const saved = await loadData()
    expect(saved.settings.sidebarHidden).toEqual(['note'])
    expect(saved.settings.language).toBe('ja')
  })
})

describe('cross-context data subscriptions', () => {
  it('reports remote lancer_data changes but not its own writes', async () => {
    const { listeners } = installChrome()
    const data = await freshData()
    const onChange = vi.fn()
    const unsubscribe = subscribeDataStorage(onChange)

    const remoteData = { ...data, settings: { ...data.settings, theme: 'light' as const } }
    listeners.forEach(listener => listener(
      { lancer_data: { oldValue: null, newValue: JSON.stringify(remoteData) } },
      'local',
    ))
    expect(onChange).toHaveBeenCalledTimes(1)

    data.settings.language = 'ja'
    await saveData(data)
    expect(onChange).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('notifies quick-link subscribers about remote quick-link writes', async () => {
    const { listeners } = installChrome()
    await freshData()
    const onChange = vi.fn()
    const unsubscribe = subscribeQuickLinksStorage(onChange)

    listeners.forEach(listener => listener(
      { lancer_quick_links: { oldValue: null, newValue: JSON.stringify([]) } },
      'local',
    ))
    expect(onChange).toHaveBeenCalledTimes(1)

    unsubscribe()
  })
})
