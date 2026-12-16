import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { saveNotes } from '../src/store/storage'
import type { NoteItem } from '../src/types'
import {
  STORAGE_LIMITS,
  StorageQuotaError,
  assertStorageBudget,
  storageBytes,
} from '../src/utils/storageBudget'

type Listener = (changes: Record<string, { newValue?: unknown }>, area: string) => void

let store: Map<string, string>
let listeners: Set<Listener>

describe('storage byte budget', () => {
  beforeEach(() => {
    store = new Map()
    listeners = new Set()
    ;(globalThis as any).chrome = {
      storage: {
        local: {
          get(key: string, cb: (result: Record<string, string>) => void) {
            const result: Record<string, string> = {}
            if (store.has(key)) result[key] = store.get(key)!
            cb(result)
          },
          set(obj: Record<string, string>, cb: () => void) {
            for (const [key, value] of Object.entries(obj)) store.set(key, value)
            cb()
          },
          remove(key: string, cb: () => void) { store.delete(key); cb() },
        },
        onChanged: {
          addListener(fn: Listener) { listeners.add(fn) },
          removeListener(fn: Listener) { listeners.delete(fn) },
        },
      },
    }
  })

  afterEach(() => { delete (globalThis as any).chrome })

  it('counts UTF-8 bytes, not code points', () => {
    expect(storageBytes('abc')).toBe(3)
    expect(storageBytes('中文')).toBe(6)
    expect(storageBytes('a😀')).toBe(5)
  })

  it('rejects writes that exceed an exact key cap', () => {
    const value = 'x'.repeat(STORAGE_LIMITS.lancer_notes + 1)
    expect(() => assertStorageBudget('lancer_notes', value)).toThrow(StorageQuotaError)
    try {
      assertStorageBudget('lancer_notes', value)
    } catch (error) {
      expect(error).toBeInstanceOf(StorageQuotaError)
      const quota = error as StorageQuotaError
      expect(quota.key).toBe('lancer_notes')
      expect(quota.limit).toBe(STORAGE_LIMITS.lancer_notes)
      expect(quota.bytes).toBeGreaterThan(quota.limit)
    }
    expect(() => assertStorageBudget('lancer_notes', 'ok')).not.toThrow()
  })

  it('applies the workspace prefix cap to each workspace key', () => {
    expect(() => assertStorageBudget('lancer_workspace_ws1', 'x'.repeat(STORAGE_LIMITS.lancer_workspace_ + 1)))
      .toThrow(StorageQuotaError)
    expect(() => assertStorageBudget('lancer_workspace_ws1', 'x'.repeat(1000))).not.toThrow()
  })

  it('stops oversized note collections before they reach chrome.storage', async () => {
    const notes: NoteItem[] = Array.from({ length: 1300 }, (_, i) => ({
      id: `n${i}`,
      text: 'x'.repeat(2000),
      createdAt: 1,
    }))
    await expect(saveNotes(notes)).rejects.toBeInstanceOf(StorageQuotaError)
    expect(store.has('lancer_notes')).toBe(false)
  })

  it('allows ordinary note writes', async () => {
    const notes: NoteItem[] = [{ id: 'n1', text: 'Hello', createdAt: 1 }]
    await saveNotes(notes)
    expect(JSON.parse(store.get('lancer_notes')!)[0].text).toBe('Hello')
  })
})
