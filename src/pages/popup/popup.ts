import type { ReadLaterGroup, ReadLaterItem } from '../../types'
import { genId, getReadLaterData, saveReadLaterData } from '../../store/storage'

document.getElementById('btnCurrent')?.addEventListener('click', addCurrent)
document.getElementById('btnAll')?.addEventListener('click', addAll)

async function addCurrent() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url || tab.url.startsWith('chrome://')) return
  const data = await getReadLaterData()
  const item: ReadLaterItem = {
    id: genId(),
    url: tab.url,
    title: tab.title || tab.url,
    addedAt: Date.now(),
  }
  data.ungrouped.push(item)
  await saveReadLaterData(data)
  await chrome.tabs.remove(tab.id)
  window.close()
}

async function addAll() {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const valid = tabs.filter((t) => t.url && !t.url.startsWith('chrome://'))
  if (valid.length === 0) {
    window.close()
    return
  }
  const data = await getReadLaterData()
  const group: ReadLaterGroup = {
    id: genId(),
    addedAt: Date.now(),
    items: valid.map((t) => ({
      id: genId(),
      url: t.url!,
      title: t.title || t.url!,
    })),
  }
  data.groups.push(group)
  await saveReadLaterData(data)
  const ids = valid.map((t) => t.id).filter((id): id is number => id != null)
  await chrome.tabs.remove(ids)
  window.close()
}
