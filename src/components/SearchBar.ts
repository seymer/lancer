import type { AppData } from '../types'

/** Filter data and return matching items for rendering */
export function filterNavItems(data: AppData, q: string) {
  const lower = q.toLowerCase()
  const results: { groupName: string; item: import('../types').NavItem }[] = []
  data.groups.forEach(g => {
    g.items.forEach(item => {
      if (
        item.name.toLowerCase().includes(lower) ||
        item.url.toLowerCase().includes(lower) ||
        (item.desc ?? '').toLowerCase().includes(lower)
      ) {
        results.push({ groupName: g.name, item })
      }
    })
  })
  return results
}
