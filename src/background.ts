import type { CalendarNote, LanguageSetting } from './types'
import { resolveLocale } from './i18n'
import { remindersForNote } from './utils/reminders'
import { isRealWebTab, updateTabBadge } from './utils/tabBadge'
import { getReadLaterData, resetReadLaterSyncCache, saveReadLaterData } from './store/storage'
import { addCurrentTab, addTabsAsGroup } from './utils/readLaterCollect'
import { retryTabOperation } from './utils/tabCleanup'

const STATE_KEY = 'sidePanelOpen'
const NOTES_KEY = 'lancer_calendar_notes'
const DATA_KEY = 'lancer_data'
const ALARM_META_KEY = 'lancer_calnote_alarm_meta'

let sidePanelOpen = false

// Restore state on SW wake
chrome.storage.session.get(STATE_KEY).then(r => { sidePanelOpen = !!r[STATE_KEY] })

function persist(open: boolean) {
  sidePanelOpen = open
  chrome.storage.session.set({ [STATE_KEY]: open })
}

interface AlarmMeta {
  noteId: string
  occurrence: string
  text: string
  fired?: boolean
}

type AlarmMetaMap = Record<string, AlarmMeta>

async function readMeta(): Promise<AlarmMetaMap> {
  const raw = await chrome.storage.local.get(ALARM_META_KEY)
  try {
    return raw[ALARM_META_KEY] && typeof raw[ALARM_META_KEY] === 'string' ? JSON.parse(raw[ALARM_META_KEY]) : {}
  } catch {
    return {}
  }
}

async function writeMeta(meta: AlarmMetaMap): Promise<void> {
  await chrome.storage.local.set({ [ALARM_META_KEY]: JSON.stringify(meta) })
}

async function notificationsEnabled(): Promise<boolean> {
  const raw = await chrome.storage.local.get(DATA_KEY)
  try {
    return JSON.parse(String(raw[DATA_KEY] ?? ''))?.settings?.notificationsEnabled === true
  } catch {
    return false
  }
}

async function readCalendarNotes(): Promise<CalendarNote[]> {
  const raw = await chrome.storage.local.get(NOTES_KEY)
  try {
    const parsed = JSON.parse(String(raw[NOTES_KEY] ?? ''))
    return Array.isArray(parsed)
      ? parsed.filter((n): n is CalendarNote => !!n && typeof n === 'object'
        && typeof n.id === 'string' && typeof n.text === 'string'
        && typeof n.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.date))
        .map(n => ({ ...n, text: n.text.slice(0, 500) }))
      : []
  } catch {
    return []
  }
}

/** Rebuild all calendar-note alarms from the current notes and settings. */
async function rescheduleReminders(): Promise<void> {
  const existing = await chrome.alarms.getAll()
  const calAlarms = existing.filter(a => a.name.startsWith('calnote_'))
  const meta = await readMeta()

  if (!(await notificationsEnabled())) {
    for (const a of calAlarms) await chrome.alarms.clear(a.name)
    return
  }

  const notes = await readCalendarNotes()
  const reminders = notes.flatMap(n => remindersForNote(n))
  const desiredIds = new Set(reminders.map(r => r.alarmId))

  let metaChanged = false
  for (const r of reminders) {
    if (meta[r.alarmId]?.fired) continue
    if (!meta[r.alarmId]) {
      meta[r.alarmId] = { noteId: r.noteId, occurrence: r.occurrence, text: r.text }
      metaChanged = true
    }
    const already = calAlarms.find(a => a.name === r.alarmId)
    if (already) {
      // Chrome keeps the original fire time; recreate if the target moved.
      if (Math.abs(already.scheduledTime - r.time) > 60_000) {
        await chrome.alarms.clear(r.alarmId)
        chrome.alarms.create(r.alarmId, { when: r.time })
      }
    } else {
      chrome.alarms.create(r.alarmId, { when: r.time })
    }
  }
  for (const a of calAlarms) {
    if (!desiredIds.has(a.name)) await chrome.alarms.clear(a.name)
  }
  if (metaChanged) await writeMeta(meta)
}

async function notificationTitle(): Promise<string> {
  let language = 'auto'
  try {
    language = JSON.parse(String((await chrome.storage.local.get(DATA_KEY))[DATA_KEY] ?? ''))?.settings?.language ?? 'auto'
  } catch { /* use default */ }
  const loaders: Record<string, () => Promise<{ default?: Record<string, string>; [key: string]: unknown }>> = {
    'zh-CN': () => import('./locales/zh-CN.json'),
    'zh-TW': () => import('./locales/zh-TW.json'),
    'en': () => import('./locales/en.json'),
    'ja': () => import('./locales/ja.json'),
  }
  const code = resolveLocale(language as LanguageSetting)
  try {
    const mod = await (loaders[code] ?? loaders['zh-CN'])()
    const messages = (mod.default ?? mod) as Record<string, string>
    return messages['calNoteReminderTitle'] ?? 'Lancer'
  } catch {
    return 'Lancer'
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('calnote_')) return
  if (!(await notificationsEnabled())) return
  const meta = await readMeta()
  const info = meta[alarm.name]
  await chrome.alarms.clear(alarm.name)
  if (!info || info.fired) return
  try {
    await chrome.notifications.create(alarm.name, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: await notificationTitle(),
      message: info.text,
      priority: 1,
    })
    info.fired = true
    await writeMeta(meta)
  } catch { /* notification permission denied — ignore */ }
})

chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith('calnote_')) return
  void readMeta().then(meta => {
    const info = meta[id]
    if (!info) return
    const url = chrome.runtime.getURL('src/pages/newtab/index.html')
      + `?calnote=${encodeURIComponent(info.noteId)}&date=${encodeURIComponent(info.occurrence)}`
    chrome.tabs.create({ url })
  })
})

chrome.runtime.onStartup.addListener(() => {
  void rescheduleReminders()
  refreshTabBadge()
})
chrome.runtime.onInstalled.addListener(() => {
  void rescheduleReminders()
  refreshTabBadge()
})
void rescheduleReminders()

// ── Tab-count badge ─────────────────────────────────────────────────

let badgeTimer: ReturnType<typeof setTimeout> | null = null
/** Keep a save confirmation badge visible instead of letting tab events replace it. */
let badgeHoldUntil = 0
function refreshTabBadge(): void {
  if (Date.now() < badgeHoldUntil) return
  void updateTabBadge()
}
function scheduleBadgeUpdate(): void {
  if (badgeTimer) clearTimeout(badgeTimer)
  badgeTimer = setTimeout(() => { badgeTimer = null; refreshTabBadge() }, 200)
}
async function flashBadge(text: string, color: string): Promise<void> {
  badgeHoldUntil = Date.now() + 1400
  try {
    await chrome.action.setBadgeText({ text })
    await chrome.action.setBadgeBackgroundColor({ color })
  } catch { /* ignore */ }
  setTimeout(() => {
    badgeHoldUntil = 0
    void updateTabBadge()
  }, 1400)
}

// ── Extension commands (work without opening the popup) ─────────────

export async function saveCurrentTabFromCommand(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (!tab?.id || !tab.url || !isRealWebTab(tab.url)) {
    await flashBadge('!', '#b35a5a')
    return
  }
  resetReadLaterSyncCache()
  const data = await getReadLaterData()
  const added = addCurrentTab(data, { url: tab.url, title: tab.title })
  if (added) await saveReadLaterData(data)
  await flashBadge(added ? '✓' : '=', '#3d7a4a')
  // Match the popup's "Save & close": a newly saved tab is stashed and closed.
  if (added) await retryTabOperation(() => chrome.tabs.remove(tab.id!))
}

export async function saveAllTabsFromCommand(): Promise<void> {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const valid = tabs.filter(tab => tab.url && isRealWebTab(tab.url))
  if (valid.length === 0) {
    await flashBadge('!', '#b35a5a')
    return
  }
  resetReadLaterSyncCache()
  const data = await getReadLaterData()
  const added = addTabsAsGroup(data, valid.map(tab => ({ url: tab.url!, title: tab.title })))
  if (added > 0) await saveReadLaterData(data)
  await flashBadge('✓', '#3d7a4a')
  const ids = valid.map(tab => tab.id).filter((id): id is number => id != null)
  if (ids.length > 0) await retryTabOperation(() => chrome.tabs.remove(ids))
}

chrome.commands?.onCommand.addListener((command) => {
  const task = command === 'save-current-tab'
    ? saveCurrentTabFromCommand()
    : command === 'save-all-tabs'
      ? saveAllTabsFromCommand()
      : null
  if (!task) return
  void task.catch(() => { void flashBadge('!', '#b35a5a') })
})

chrome.tabs.onCreated.addListener(() => { refreshTabBadge() })
chrome.tabs.onRemoved.addListener(() => { refreshTabBadge() })
// onUpdated also fires for title/favicon/loading changes, so debounce it.
chrome.tabs.onUpdated.addListener(scheduleBadgeUpdate)
refreshTabBadge()

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'reschedule-reminders') {
    void rescheduleReminders().then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }))
    return true
  }
  if (message.type === 'toggle-side-panel' && sender.tab?.windowId) {
    const windowId = sender.tab.windowId
    if (sidePanelOpen) {
      chrome.sidePanel.close({ windowId })
      persist(false)
    } else {
      chrome.sidePanel.open({ windowId })
      persist(true)
    }
    sendResponse({ open: sidePanelOpen })
    chrome.runtime.sendMessage({ type: sidePanelOpen ? 'sidepanel-opened' : 'sidepanel-closed' }).catch(() => {})
    return false
  }
  if (message.type === 'get-sidepanel-state') {
    sendResponse({ open: sidePanelOpen })
    return false
  }
  return false
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'sidepanel') {
    persist(true)
    chrome.runtime.sendMessage({ type: 'sidepanel-opened' }).catch(() => {})
    port.onDisconnect.addListener(() => {
      persist(false)
      chrome.runtime.sendMessage({ type: 'sidepanel-closed' }).catch(() => {})
    })
  }
})
