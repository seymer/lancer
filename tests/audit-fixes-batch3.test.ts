import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { subscribeCalendarNotes, subscribeReadLaterStorage } from '../src/store/storage'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const main = readFileSync(join(root, 'src/pages/newtab/main.ts'), 'utf8')

function functionBody(source: string, pattern: RegExp): string {
  const body = source.match(pattern)?.[0]
  if (!body) throw new Error(`missing function for ${pattern}`)
  return body
}

describe('settings-change render cascade', () => {
  it('does not rebuild all groups from either settings handler', () => {
    const external = functionBody(main, /async function applyExternalDataChange\(\): Promise<void> \{[\s\S]*?\n\}/)
    const local = functionBody(main, /async function handleSettingsChange\([\s\S]*?\n\}/)

    expect(external).not.toContain('renderGroups()')
    expect(local).not.toContain('renderGroups()')
    expect(external).toContain('refreshGroupsForSettings')
    expect(local).toContain('refreshGroupsForSettings')
  })

  it('refreshes only the surfaces whose inputs changed', () => {
    const external = functionBody(main, /async function applyExternalDataChange\(\): Promise<void> \{[\s\S]*?\n\}/)

    expect(external).toContain("changed('iconStyle')")
    expect(external).toContain("changed('notificationsEnabled')")
    expect(external).toMatch(/if \(themeChanged\) applyTheme\(\)/)
    expect(external).toMatch(/if \(groupCardsChanged && !languageChanged\)/)
  })
})

describe('unrelated storage subscriptions', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('ignores lancer_data writes in Read Later and calendar subscriptions', () => {
    const listeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = []
    vi.stubGlobal('chrome', {
      storage: {
        onChanged: {
          addListener: (fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => listeners.push(fn),
          removeListener: vi.fn(),
        },
        local: { get: vi.fn(), set: vi.fn(), remove: vi.fn() },
        sync: { get: vi.fn(), set: vi.fn(), remove: vi.fn() },
      },
    })

    const onReadLater = vi.fn()
    const onCalendar = vi.fn()
    const unsubscribeReadLater = subscribeReadLaterStorage(onReadLater)
    const unsubscribeCalendar = subscribeCalendarNotes(onCalendar)
    const emit = (changes: Record<string, { newValue?: unknown }>): void => {
      listeners.forEach(listener => listener(changes, 'local'))
    }

    emit({ lancer_data: { newValue: '{}' } })
    expect(onReadLater).not.toHaveBeenCalled()
    expect(onCalendar).not.toHaveBeenCalled()

    emit({ lancer_read_later: { newValue: '[]' } })
    expect(onReadLater).toHaveBeenCalledTimes(1)

    emit({ lancer_calendar_notes: { newValue: '[]' } })
    expect(onCalendar).toHaveBeenCalledTimes(1)

    unsubscribeReadLater()
    unsubscribeCalendar()
  })
})
