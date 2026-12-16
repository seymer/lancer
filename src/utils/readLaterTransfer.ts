/**
 * Move a Read Later bundle out to a permanent home: a navigation group in the
 * current workspace, or a folder in the browser's bookmarks.
 */

import type { NavGroup, NavItem } from '../types'
import { normalizeHttpUrl } from '../validation'
import { genId, getCurrentWorkspaceId, getWorkspaces, loadWorkspaceData, saveWorkspaceData } from '../store/storage'
import { normalizeLinkForMatch } from './openLink'

export interface TransferItem {
  url: string
  title: string
}

export interface TransferResult {
  ok: boolean
  count: number
}

function uniqueItems(items: TransferItem[], existing: Set<string>): TransferItem[] {
  const seen = new Set<string>()
  const kept: TransferItem[] = []
  for (const item of items) {
    // Only absolute http(s) links may become nav cards or bookmarks.
    const url = normalizeHttpUrl(item.url)
    if (!url) continue
    const key = normalizeLinkForMatch(url)
    if (!key || seen.has(key) || existing.has(key)) continue
    seen.add(key)
    kept.push({ ...item, url })
  }
  return kept
}

/** Create a nav group in the current workspace from the given links. */
export async function saveAsNavGroup(items: TransferItem[], name: string): Promise<TransferResult> {
  try {
    const workspaceId = await getCurrentWorkspaceId() ?? (await getWorkspaces())[0]?.id
    if (!workspaceId) return { ok: false, count: 0 }
    const data = await loadWorkspaceData(workspaceId)
    const existing = new Set(data.groups.flatMap(group => group.items.map(item => normalizeLinkForMatch(item.url))))
    const kept = uniqueItems(items, existing)
    if (kept.length === 0) return { ok: false, count: 0 }

    const now = Date.now()
    const cards: NavItem[] = kept.map(item => ({
      id: genId('c'),
      name: item.title || item.url,
      url: item.url,
      desc: '',
      icon: {
        type: 'auto',
        value: (item.title || item.url).charAt(0).toUpperCase(),
        color: '#4f9cf9',
      },
      createdAt: now,
    }))
    const group: NavGroup = {
      id: genId('g'),
      name,
      collapsed: false,
      order: data.groups.length,
      items: cards,
    }
    data.groups.push(group)
    await saveWorkspaceData(workspaceId, data)
    return { ok: true, count: cards.length }
  } catch {
    return { ok: false, count: 0 }
  }
}

/** Create a folder under "Other bookmarks" with one bookmark per link. */
export async function saveAsBookmarkFolder(items: TransferItem[], name: string): Promise<TransferResult> {
  if (typeof chrome === 'undefined' || !chrome.bookmarks) return { ok: false, count: 0 }
  // Filter before creating anything: a file-only group has no exportable
  // bookmark, and the caller must not treat that as a successful move.
  const kept = uniqueItems(items, new Set<string>())
  if (kept.length === 0) return { ok: false, count: 0 }
  let folderId: string | null = null
  let count = 0
  try {
    const tree = await chrome.bookmarks.getTree()
    const other = tree[0]?.children?.find(node => node.id === '2' || /other bookmarks/i.test(node.title))
    const folder = await chrome.bookmarks.create({
      parentId: other?.id ?? '2',
      title: name,
    })
    folderId = folder.id
    for (const item of kept) {
      await chrome.bookmarks.create({ parentId: folder.id, title: item.title || item.url, url: item.url })
      count++
    }
    return { ok: true, count }
  } catch {
    // Leave no half-written "Lancer / …" folder behind. If the rollback
    // itself fails, report the partial count so the caller keeps the group.
    if (folderId) {
      try {
        await chrome.bookmarks.removeTree(folderId)
        count = 0
      } catch { /* keep the partial count */ }
    }
    return { ok: false, count }
  }
}
