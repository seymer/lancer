import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { AppData, AppSettings, NavGroup } from '../src/types'
import { initLocale } from '../src/i18n'
import { getCalendarNotes, getQuickLinks, getReadLaterData, loadData } from '../src/store/storage'
import { IMPORT_LIMITS } from '../src/validation'
import { DataIODeps, importData, importFullBackup, sanitizeSettings } from '../src/pages/newtab/data-io'
import type { ImportModeModal } from '../src/components/ImportModeModal'

function settingsOf(data: AppData): AppSettings {
  return data.settings
}

function makeBackup(appData: AppData, overrides: Record<string, unknown> = {}) {
  return {
    version: 2,
    appData,
    workspaces: [{ id: 'ws1', name: 'Default', createdAt: 1 }],
    currentWorkspaceId: 'ws1',
    workspaceData: {
      ws1: { groups: (appData.groups ?? []) as NavGroup[] },
    },
    notes: [],
    readLater: { ungrouped: [], groups: [] },
    calendarNotes: [],
    quickLinks: [],
    quickLinksMode: 'more',
    ...overrides,
  } as any
}

function makeDeps(current: AppData) {
  let appData = current
  return {
    deps: {
      getAppData: () => appData,
      setAppData: vi.fn((data: AppData) => { appData = data }),
      importModeModal: { open: vi.fn(async () => 'overwrite' as const) } as unknown as ImportModeModal,
      showToast: vi.fn(),
      onDataChanged: vi.fn(),
      saveCurrentWorkspace: vi.fn(async () => {}),
    } satisfies DataIODeps,
    setCurrent: (data: AppData) => { appData = data },
  }
}

beforeEach(async () => {
  localStorage.clear()
  document.body.innerHTML = ''
  await initLocale('en')
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('backup import hardening', () => {
  it('never imports syncEnabled from a backup', async () => {
    const current = await loadData()
    current.settings.syncEnabled = false
    const backup = makeBackup({ ...current, settings: { ...current.settings, syncEnabled: true } })
    const { deps } = makeDeps(current)
    await importFullBackup(backup, 'overwrite', deps)

    const saved = deps.setAppData.mock.calls[0][0]
    expect(saved.settings.syncEnabled).toBe(false)

    const enabledCurrent: AppData = { ...current, settings: { ...current.settings, syncEnabled: true } }
    const disabledBackup = makeBackup({ ...enabledCurrent, settings: { ...enabledCurrent.settings, syncEnabled: false } })
    const second = makeDeps(enabledCurrent)
    await importFullBackup(disabledBackup, 'overwrite', second.deps)
    expect(second.deps.setAppData.mock.calls[0][0].settings.syncEnabled).toBe(true)
  })

  it('sanitizeSettings keeps the local sync setting even when raw input is hostile', async () => {
    const current = await loadData()
    const result = sanitizeSettings({ syncEnabled: true } as AppSettings, settingsOf(current))
    expect(result.syncEnabled).toBe(false)
  })

  it('falls back to the current schema version for malformed versions', async () => {
    const current = await loadData()
    const backup = makeBackup({ ...current, version: '../../../etc/passwd' })
    const { deps } = makeDeps(current)
    await importFullBackup(backup, 'overwrite', deps)
    expect(deps.setAppData.mock.calls[0][0].version).toBe(current.version)
  })

  it('normalizes clocks, countdowns, notes, read later, links and favicon domains', async () => {
    const current = await loadData()
    const item = (id: string, url: string, faviconDomain?: string) => ({
      id,
      name: id,
      url,
      desc: '',
      icon: { type: 'remix', value: 'ri-link-line', color: '#4f9cf9' },
      createdAt: 1,
      faviconDomain,
    })
    const group: NavGroup = {
      id: 'g1',
      name: 'Imported',
      collapsed: false,
      order: 0,
      items: [
        item('bad', 'javascript:alert(1)', 'evil.com"><script>alert(1)</script>') as any,
        item('ok', 'https://example.com', 'https://icons.example.com') as any,
      ],
    }
    const backup = makeBackup(
      {
        ...current,
        groups: [group],
        settings: {
          ...current.settings,
          worldClocks: [
            { id: 'ny', label: 'New York', timezone: 'America/New_York' },
            { id: 'bad', label: 'Bad', timezone: 'No/Such_Zone' },
          ],
          countdowns: [
            { id: 'good', name: 'Trip', date: '2026-12-01' },
            { id: 'yearly', name: 'Birthday', date: '2000-05-01', recurring: 'yearly' },
            { id: 'badRecurring', name: 'Repeat', date: '2026-12-02', recurring: 'monthly' },
            { id: 'bad', name: 'Bad', date: '2026-13-99' },
          ],
        },
      },
      {
        notes: [{ id: 'n1', text: 'x'.repeat(5000), done: false, createdAt: 1 }],
        readLater: {
          ungrouped: [
            { id: 'r1', url: 'javascript:alert(1)', title: 'Bad', addedAt: 1 },
            { id: 'r2', url: 'https://ok.example/page', title: 'Good', addedAt: 2 },
          ],
          groups: [],
        },
        calendarNotes: [
          { id: 'c1', date: '2026-13-99', text: 'bad', createdAt: 1 },
          { id: 'c2', date: '2026-12-01', text: 'y'.repeat(5000), createdAt: 2 },
        ],
        quickLinks: [{ id: 'q1', name: 'Bad', url: 'javascript:alert(1)', icon: 'ri-link-line' }],
      },
    )
    const { deps } = makeDeps(current)
    await importFullBackup(backup, 'overwrite', deps)

    const saved = deps.setAppData.mock.calls[0][0]
    expect(saved.settings.worldClocks.map((clock: { id: string }) => clock.id)).toEqual(['ny'])
    expect(saved.settings.countdowns.map((countdown: { id: string }) => countdown.id)).toEqual(['good', 'yearly', 'badRecurring'])
    expect(saved.settings.countdowns[1].recurring).toBe('yearly')
    expect(saved.settings.countdowns[0]).not.toHaveProperty('recurring')
    expect(saved.settings.countdowns[2]).not.toHaveProperty('recurring')

    const workspace = JSON.parse(localStorage.getItem('lancer_workspace_ws1')!)
    const importedItems = workspace.groups[0].items
    expect(importedItems[0].url).toBe('')
    expect(importedItems[0].faviconDomain).toBeUndefined()
    expect(importedItems[1].url).toBe('https://example.com')
    expect(importedItems[1].faviconDomain).toBe('icons.example.com')

    expect(JSON.parse(localStorage.getItem('lancer_notes')!)[0].text.length).toBe(IMPORT_LIMITS.text)
    expect((await getReadLaterData()).ungrouped.map(item => item.url)).toEqual(['https://ok.example/page'])
    const calendar = await getCalendarNotes()
    expect(calendar.map(note => note.id)).toEqual(['c2'])
    expect(calendar[0].text.length).toBe(IMPORT_LIMITS.calendarText)
    expect((await getQuickLinks())[0].url).toBe('')
  })

  it('rejects a backup envelope whose version is not 2', async () => {
    const current = await loadData()
    const { deps } = makeDeps(current)
    const invalid = JSON.stringify({ ...makeBackup(current), version: 3 })
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', {
        configurable: true,
        value: [new File([invalid], 'backup.json', { type: 'application/json' })],
      })
      this.dispatchEvent(new Event('change'))
    })

    await importData(deps)
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(deps.showToast).toHaveBeenCalled()
    expect(deps.setAppData).not.toHaveBeenCalled()
    expect(click).toHaveBeenCalled()
  })

  it('accepts a valid backup envelope through the importData flow', async () => {
    const current = await loadData()
    const { deps } = makeDeps(current)
    const valid = JSON.stringify(makeBackup(current))
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', {
        configurable: true,
        value: [new File([valid], 'backup.json', { type: 'application/json' })],
      })
      this.dispatchEvent(new Event('change'))
    })

    await importData(deps)
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(deps.setAppData).toHaveBeenCalledTimes(1)
    expect(deps.onDataChanged).toHaveBeenCalledTimes(1)
  })
})
