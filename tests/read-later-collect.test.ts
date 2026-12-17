import { describe, expect, it } from 'vitest'
import { addCurrentTab, addTabsAsGroup } from '../src/utils/readLaterCollect'
import type { ReadLaterData } from '../src/types'

function emptyData(): ReadLaterData {
  return { ungrouped: [], groups: [] }
}

describe('read later collect helpers', () => {
  it('adds a tab once and ignores duplicates across groups and fragments', () => {
    const data = emptyData()
    expect(addCurrentTab(data, { url: 'https://example.com/a', title: 'A' }, 100)).toBe(true)
    expect(data.ungrouped).toHaveLength(1)
    expect(data.ungrouped[0]).toMatchObject({ url: 'https://example.com/a', title: 'A', addedAt: 100 })
    // Same URL with a fragment or inside a group counts as already saved.
    expect(addCurrentTab(data, { url: 'https://example.com/a#section', title: 'A again' }, 200)).toBe(false)
    data.groups.push({
      id: 'g1',
      addedAt: 150,
      items: [{ id: 'i1', url: 'https://example.com/b', title: 'B' }],
    })
    expect(addCurrentTab(data, { url: 'https://example.com/b', title: 'B' }, 300)).toBe(false)
    expect(data.ungrouped).toHaveLength(1)
  })

  it('collects unseen tabs into one group, deduping within the batch', () => {
    const data = emptyData()
    data.ungrouped.push({ id: 'i0', url: 'https://saved.example/', title: 'Saved', addedAt: 1 })
    const added = addTabsAsGroup(data, [
      { url: 'https://saved.example/', title: 'Saved' },
      { url: 'https://one.example/', title: 'One' },
      { url: 'https://one.example/#x', title: 'One duplicate' },
      { url: 'https://two.example/', title: '' },
    ], 500)
    expect(added).toBe(2)
    expect(data.groups).toHaveLength(1)
    expect(data.groups[0].addedAt).toBe(500)
    expect(data.groups[0].items.map(item => item.url)).toEqual(['https://one.example/', 'https://two.example/'])
    // Empty title falls back to the URL.
    expect(data.groups[0].items[1].title).toBe('https://two.example/')
  })

  it('does not create an empty group when nothing new is collectable', () => {
    const data = emptyData()
    data.groups.push({
      id: 'g1',
      addedAt: 1,
      items: [{ id: 'i1', url: 'https://example.com/', title: 'Example' }],
    })
    expect(addTabsAsGroup(data, [{ url: 'https://example.com/', title: 'Example' }])).toBe(0)
    expect(data.groups).toHaveLength(1)
  })
})
