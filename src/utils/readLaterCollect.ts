import type { ReadLaterData } from '../types'
import { genId } from '../store/storage'
import { normalizeLinkForMatch } from './openLink'

export interface CollectableTab {
  url: string
  title?: string
}

function savedUrlSet(data: ReadLaterData): Set<string> {
  return new Set([
    ...data.ungrouped.map(item => item.url),
    ...data.groups.flatMap(group => group.items.map(item => item.url)),
  ].map(normalizeLinkForMatch))
}

/** Add one tab to the ungrouped list. Returns false when the URL is already saved. */
export function addCurrentTab(data: ReadLaterData, tab: CollectableTab, now = Date.now()): boolean {
  if (savedUrlSet(data).has(normalizeLinkForMatch(tab.url))) return false
  data.ungrouped.push({
    id: genId(),
    url: tab.url,
    title: tab.title || tab.url,
    addedAt: now,
  })
  return true
}

/** Add unseen tabs from a window as one new Read Later group. Returns how many were added. */
export function addTabsAsGroup(data: ReadLaterData, tabs: CollectableTab[], now = Date.now()): number {
  const saved = savedUrlSet(data)
  const seen = new Set<string>()
  const items = []
  for (const tab of tabs) {
    const key = normalizeLinkForMatch(tab.url)
    if (saved.has(key) || seen.has(key)) continue
    seen.add(key)
    items.push({ id: genId(), url: tab.url, title: tab.title || tab.url })
  }
  if (items.length === 0) return 0
  data.groups.push({ id: genId(), addedAt: now, items })
  return items.length
}
