import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CountdownWidget } from '../src/components/CountdownWidget'
import { ClockWidget } from '../src/components/ClockWidget'
import { WorldClockWidget } from '../src/components/WorldClockWidget'
import { countdownDays, countdownNextDate, restoreCountdownItem, splitExpiredCountdowns } from '../src/utils/countdown'
import type { AppSettings } from '../src/types'

describe('countdown day rollover', () => {
  let widget: CountdownWidget | null = null

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 21, 23, 59, 30))
    document.body.innerHTML = ''
  })

  afterEach(() => {
    widget?.destroy()
    widget = null
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('updates at local midnight instead of waiting for the hourly refresh', () => {
    widget = new CountdownWidget({
      countdowns: [{ id: 'launch', name: 'Launch', date: '2026-11-22' }],
      viewMode: 'grid',
      sortMode: 'date',
    })
    widget.mount(document.body)
    expect(document.querySelector('.countdown-days')?.textContent).toBe('1')

    vi.advanceTimersByTime(30_000)
    expect(document.querySelector('.countdown-days')?.textContent).toBe('0')
  })

  it('redraws the list in place when countdown data changes', () => {
    const onEdit = vi.fn()
    widget = new CountdownWidget({
      countdowns: [{ id: 'launch', name: 'Launch', date: '2026-11-22' }],
      viewMode: 'grid',
      sortMode: 'manual',
      onEdit,
    })
    widget.mount(document.body)
    const root = document.body.firstElementChild

    widget.refresh([
      { id: 'launch', name: 'Launch', date: '2026-11-22' },
      { id: 'trip', name: 'Trip', date: '2026-12-01' },
    ])

    expect(document.body.firstElementChild).toBe(root)
    const names = [...document.querySelectorAll('.countdown-name')]
    expect(names.map(el => el.textContent)).toEqual(['Launch', 'Trip'])
    const tripButton = names[1] as HTMLButtonElement
    tripButton.click()
    expect(onEdit).toHaveBeenCalledWith({ id: 'trip', name: 'Trip', date: '2026-12-01' })
  })

  it('applies view/sort modes from a remote refresh and treats today as non-urgent', () => {
    widget = new CountdownWidget({
      countdowns: [{ id: 'today', name: 'Today', date: '2026-11-21' }],
      viewMode: 'grid',
      sortMode: 'date',
    })
    widget.mount(document.body)

    widget.refresh(
      [{ id: 'today', name: 'Today', date: '2026-11-21' }],
      'list',
      'manual',
    )

    expect(document.querySelector('#countdownContainer')?.className).toBe('countdown-list')
    expect(document.querySelector('#cdViewModeBtn i')?.className).toContain('layout-grid-line')
    expect(document.querySelector('#cdSortModeBtn i')?.className).toContain('sort-desc')
    const item = document.querySelector('.countdown-item')
    expect(item?.classList.contains('is-today')).toBe(true)
    expect(item?.classList.contains('is-urgent')).toBe(false)
  })

  it('rolls a yearly countdown forward to its next occurrence', () => {
    const items = [{ id: 'birthday', name: 'Birthday', date: '2020-11-28', recurring: 'yearly' as const }]
    widget = new CountdownWidget({
      countdowns: items,
      viewMode: 'grid',
      sortMode: 'date',
    })
    widget.mount(document.body)

    expect(document.querySelector('.countdown-days')?.textContent).toBe('7')
    expect(document.querySelector('.countdown-date')?.textContent).toContain('11/28')
    expect(document.querySelector('.countdown-repeat')).not.toBeNull()
    expect(splitExpiredCountdowns(items).expired).toHaveLength(0)
  })

  it('reorders with arrow keys in manual mode and keeps focus on the moved item', () => {
    let reordered: string[] = []
    widget = new CountdownWidget({
      countdowns: [
        { id: 'a', name: 'A', date: '2026-11-21' },
        { id: 'b', name: 'B', date: '2026-11-22' },
        { id: 'c', name: 'C', date: '2026-11-23' },
      ],
      viewMode: 'grid',
      sortMode: 'manual',
      onReorder: (items) => { reordered = items.map(item => item.id) },
    })
    widget.mount(document.body)

    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.countdown-name')]
    buttons[1].focus()
    buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))

    expect(reordered).toEqual(['b', 'a', 'c'])
    expect(document.activeElement?.textContent).toBe('B')
  })

  it('clears the scheduled midnight timer on destroy', () => {
    widget = new CountdownWidget({
      countdowns: [{ id: 'launch', name: 'Launch', date: '2026-11-22' }],
      viewMode: 'grid',
      sortMode: 'date',
    })
    widget.mount(document.body)
    widget.destroy()
    widget = null

    expect(() => vi.advanceTimersByTime(60_000)).not.toThrow()
  })
})

describe('countdown helpers', () => {
  it('counts whole local days and splits expired items', () => {
    const now = new Date(2026, 10, 21, 23, 30)
    expect(countdownDays('2026-11-21', now)).toBe(0)
    expect(countdownDays('2026-11-22', now)).toBe(1)
    expect(countdownDays('2026-11-20', now)).toBe(-1)

    const today = { id: 'a', name: 'Today', date: '2026-11-21' }
    const future = { id: 'b', name: 'Future', date: '2026-11-22' }
    const past = { id: 'c', name: 'Past', date: '2026-11-20' }
    expect(splitExpiredCountdowns([today, past, future], now)).toEqual({
      active: [today, future],
      expired: [past],
    })
  })

  it('computes the next yearly occurrence and clamps leap-day dates', () => {
    const now = new Date(2026, 10, 21, 23, 30)
    expect(countdownNextDate({ id: 'a', name: 'A', date: '2020-06-15' }, now)).toBe('2020-06-15')
    expect(countdownNextDate({ id: 'b', name: 'B', date: '2020-11-28', recurring: 'yearly' }, now)).toBe('2026-11-28')
    expect(countdownNextDate({ id: 'c', name: 'C', date: '2020-11-20', recurring: 'yearly' }, now)).toBe('2027-11-20')
    expect(countdownNextDate(
      { id: 'd', name: 'D', date: '2020-02-29', recurring: 'yearly' },
      new Date(2026, 0, 5),
    )).toBe('2026-02-28')
  })

  it('restores a deleted item by id without clobbering remote additions', () => {
    const a = { id: 'a', name: 'A', date: '2026-11-21' }
    const b = { id: 'b', name: 'B', date: '2026-11-22' }
    const c = { id: 'c', name: 'C', date: '2026-11-23' }
    const remote = { id: 'remote', name: 'Remote', date: '2026-11-24' }

    expect(restoreCountdownItem([a, c], b, 1)).toEqual([a, b, c])
    expect(restoreCountdownItem([a, c, remote], b, 1)).toEqual([a, b, c, remote])
    expect(restoreCountdownItem([a, b, c], b, 1)).toEqual([a, b, c])
  })
})

describe('clock widget update work', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 1, 10, 0, 10))
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('does not query the DOM again on each one-second clock tick', () => {
    const widget = new ClockWidget(() => ({ clockVisible: true, clockFormat: '24h' } as AppSettings))
    widget.mount(document.body)
    const clockElement = document.body.firstElementChild as HTMLElement
    const querySpy = vi.spyOn(clockElement, 'querySelector')

    vi.advanceTimersByTime(1000)

    expect(querySpy).not.toHaveBeenCalled()
    widget.destroy()
  })

  it('refreshes the world-clock list in place, keeping the header and view mode', () => {
    const widget = new WorldClockWidget({
      clocks: [{ id: 'nyc', label: 'New York', timezone: 'America/New_York' }],
      viewMode: 'grid',
    })
    widget.mount(document.body)
    const root = document.body.firstElementChild!
    const header = root.querySelector('.widget-header')!
    const viewModeBtn = root.querySelector('#wcViewModeBtn') as HTMLButtonElement
    viewModeBtn.click()

    widget.refresh([
      { id: 'nyc', label: 'New York', timezone: 'America/New_York' },
      { id: 'lon', label: 'London', timezone: 'Europe/London' },
    ])

    expect(document.body.firstElementChild).toBe(root)
    expect(root.querySelector('.widget-header')).toBe(header)
    expect(root.querySelector('.world-clocks-container')?.className).toContain('world-clocks-list')
    const items = [...document.querySelectorAll('.world-clock-item')]
    expect(items.map(el => el.dataset.tzId)).toEqual(['nyc', 'lon'])
    expect(items[1]?.querySelector('.world-clock-time')?.textContent).not.toBe('--:--')
    widget.destroy()
  })

  it('reuses cached date-time formatters for world clocks', () => {
    const formatterSpy = vi.spyOn(Intl, 'DateTimeFormat')
    const widget = new WorldClockWidget({
      clocks: [{ id: 'nyc', label: 'New York', timezone: 'America/New_York' }],
      viewMode: 'grid',
    })
    const constructionCalls = formatterSpy.mock.calls.length

    vi.advanceTimersByTime(50_000)

    expect(formatterSpy).toHaveBeenCalledTimes(constructionCalls)
    widget.destroy()
  })
})
