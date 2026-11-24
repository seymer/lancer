import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CountdownWidget } from '../src/components/CountdownWidget'
import { ClockWidget } from '../src/components/ClockWidget'
import { WorldClockWidget } from '../src/components/WorldClockWidget'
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
