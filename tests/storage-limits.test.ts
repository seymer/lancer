import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capReadLaterData,
  getCurrentWorkspaceId,
  getReadLaterData,
  getSeenReminders,
  loadData,
  loadNotes,
  loadWorkspaceData,
  migrateToWorkspaces,
  normalizeNavItems,
  normalizeReadLaterData,
  saveData,
  saveReadLaterData,
  saveSeenReminders,
} from '../src/store/storage'
import { IMPORT_LIMITS } from '../src/validation'
import type { AppData } from '../src/types'
import { TRASH_RETENTION_MS } from '../src/utils/notes'
import type { NoteItem, ReadLaterData } from '../src/types'

type Listener = (changes: Record<string, { newValue?: unknown }>, area: string) => void

let store: Map<string, string>
let listeners: Set<Listener>

function installChrome(): void {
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
      },
      onChanged: {
        addListener(fn: Listener) { listeners.add(fn) },
        removeListener(fn: Listener) { listeners.delete(fn) },
      },
    },
  }
}

function item(id: string, index: number) {
  return { id, url: `https://example.com/${index}`, title: `Link ${index}`, addedAt: index }
}

describe('storage collection caps', () => {
  beforeEach(installChrome)
  afterEach(() => { delete (globalThis as any).chrome })

  it('caps Read Later items across ungrouped and every group', () => {
    const groups = Array.from({ length: IMPORT_LIMITS.readLaterGroups }, (_, g) => ({
      id: `g${g}`,
      name: `Group ${g}`,
      addedAt: g,
      items: Array.from({ length: 10 }, (_, i) => item(`g${g}i${i}`, g * 10 + i)),
    }))
    const data: ReadLaterData = {
      ungrouped: Array.from({ length: 100 }, (_, i) => item(`u${i}`, i)),
      groups,
    }

    const capped = capReadLaterData(data)

    const total = capped.ungrouped.length + capped.groups.reduce((sum, group) => sum + group.items.length, 0)
    expect(total).toBe(IMPORT_LIMITS.readLaterItems)
    expect(capped.groups).toHaveLength(IMPORT_LIMITS.readLaterGroups)
    expect(capped.groups.some(group => group.items.length === 0)).toBe(true)
    // The caller's arrays are the ones capped, so save/load keeps its origin.
    expect(data).toBe(capped)
  })

  it('normalizes Read Later URLs and titles before they are stored', () => {
    const data = normalizeReadLaterData({
      ungrouped: [{
        id: 'long',
        url: 'https://example.com/' + 'x'.repeat(IMPORT_LIMITS.url + 500),
        title: 't'.repeat(IMPORT_LIMITS.title + 50),
        addedAt: 1,
      }],
      groups: [],
    })

    expect(data.ungrouped[0].url).toHaveLength(IMPORT_LIMITS.readLaterUrl)
    expect(data.ungrouped[0].title).toHaveLength(IMPORT_LIMITS.title)
  })

  it('caps Read Later loaded from local storage as well as new saves', async () => {
    const raw: ReadLaterData = {
      ungrouped: Array.from({ length: IMPORT_LIMITS.readLaterItems + 20 }, (_, i) => item(`u${i}`, i)),
      groups: [],
    }
    store.set('lancer_read_later', JSON.stringify(raw))

    const loaded = await getReadLaterData()
    expect(loaded.ungrouped).toHaveLength(IMPORT_LIMITS.readLaterItems)
    const persisted = JSON.parse(store.get('lancer_read_later')!)
    expect(persisted.ungrouped).toHaveLength(IMPORT_LIMITS.readLaterItems)

    const next: ReadLaterData = {
      ungrouped: Array.from({ length: IMPORT_LIMITS.readLaterItems + 10 }, (_, i) => item(`n${i}`, i)),
      groups: [],
    }
    await saveReadLaterData(next)
    const saved = JSON.parse(store.get('lancer_read_later')!)
    expect(saved.ungrouped).toHaveLength(IMPORT_LIMITS.readLaterItems)
    expect(next.ungrouped).toHaveLength(IMPORT_LIMITS.readLaterItems)
  })

  it('caps uploaded nav icons when normalizing stored items', () => {
    const [oversized] = normalizeNavItems([{
      id: 'nav1',
      name: 'Upload',
      url: 'https://example.com',
      desc: '',
      icon: {
        type: 'upload',
        value: 'data:image/webp;base64,' + 'A'.repeat(IMPORT_LIMITS.uploadIcon),
        color: '#4f9cf9',
      },
      createdAt: 1,
    }])

    expect(oversized.icon.type).toBe('remix')
    expect(oversized.icon.value).toBe('ri-link-line')
  })

  it('reads groups from the active workspace and stops duplicating them in lancer_data', async () => {
    const legacyGroups = [{ id: 'old', name: 'Old', collapsed: false, order: 0, items: [] }]
    const activeGroups = [{ id: 'new', name: 'New', collapsed: false, order: 0, items: [] }]
    store.set('lancer_data', JSON.stringify({
      version: '1.0.0',
      settings: { theme: 'dark' },
      groups: legacyGroups,
    }))
    store.set('lancer_current_workspace', 'ws1')
    store.set('lancer_workspace_ws1', JSON.stringify({ groups: activeGroups }))

    const data: AppData = await loadData()
    expect(data.groups.map(group => group.id)).toEqual(['new'])

    await saveData(data)
    expect(JSON.parse(store.get('lancer_data')!).groups).toEqual([])
    expect((await loadWorkspaceData('ws1')).groups.map(group => group.id)).toEqual(['new'])
  })

  it('migrates legacy groups into a workspace and clears the old copy', async () => {
    const legacyGroups = [{ id: 'old', name: 'Old', collapsed: false, order: 0, items: [] }]
    store.set('lancer_data', JSON.stringify({
      version: '1.0.0',
      settings: { theme: 'dark' },
      groups: legacyGroups,
    }))

    await migrateToWorkspaces()

    const workspaceId = await getCurrentWorkspaceId()
    expect(workspaceId).toBeTruthy()
    expect(JSON.parse(store.get('lancer_data')!).groups).toEqual([])
    expect((await loadWorkspaceData(workspaceId!)).groups.map(group => group.id)).toEqual(['old'])
  })

  it('prunes notes trashed more than 30 days ago on load and persists the cleanup', async () => {
    const now = Date.now()
    const notes: NoteItem[] = [
      { id: 'old', text: 'Old trash', createdAt: 1, deletedAt: now - TRASH_RETENTION_MS - 1000 },
      { id: 'recent', text: 'Recent trash', createdAt: 2, deletedAt: now - 1000 },
      { id: 'active', text: 'Active', createdAt: 3 },
    ]
    store.set('lancer_notes', JSON.stringify(notes))

    const loaded = await loadNotes()
    expect(loaded.map(note => note.id)).toEqual(['recent', 'active'])
    const persisted = JSON.parse(store.get('lancer_notes')!) as NoteItem[]
    expect(persisted.map(note => note.id)).toEqual(['recent', 'active'])
  })

  it('keeps only the most recent seen reminder keys', async () => {
    const keys = Array.from({ length: IMPORT_LIMITS.seenReminders + 25 }, (_, i) => `note${i}:2026-12-16`)
    await saveSeenReminders(keys)

    expect(keys).toHaveLength(IMPORT_LIMITS.seenReminders)
    expect(keys[0]).toBe('note25:2026-12-16')
    expect(JSON.parse(store.get('lancer_cal_badge_seen')!)).toHaveLength(IMPORT_LIMITS.seenReminders)

    store.set('lancer_cal_badge_seen', JSON.stringify(
      Array.from({ length: IMPORT_LIMITS.seenReminders + 10 }, (_, i) => `old${i}:2026-12-16`),
    ))
    const loaded = await getSeenReminders()
    expect(loaded).toHaveLength(IMPORT_LIMITS.seenReminders)
    expect(loaded[0]).toBe('old10:2026-12-16')
  })
})
