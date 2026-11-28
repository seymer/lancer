import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CityPickerModal } from '../src/components/CityPickerModal'
import { WorldClockModal } from '../src/components/WorldClockModal'
import { WorldClockWidget } from '../src/components/WorldClockWidget'
import { initLocale } from '../src/i18n'
import type { TimezoneConfig } from '../src/types'

const city = (id: string, label: string, timezone: string): TimezoneConfig => ({ id, label, timezone })

describe('world clock management', () => {
  let picker: CityPickerModal | null = null
  let manage: WorldClockModal | null = null

  beforeEach(async () => {
    localStorage.clear()
    document.body.innerHTML = ''
    await initLocale('en')
  })

  afterEach(() => {
    picker?.close()
    manage?.close()
    picker = null
    manage = null
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  describe('add picker', () => {
    it('shows only search and a plain city list', () => {
      picker = new CityPickerModal({ onAdd: vi.fn() })
      picker.open()

      expect(document.querySelector('#cityPickerTitle')?.textContent).toBe('Add City')
      expect(document.querySelector('#citySearchInput')).not.toBeNull()
      expect(document.querySelector('#cityList')).not.toBeNull()
      expect(document.querySelector('#managedCityList')).toBeNull()
      expect(document.querySelector('#customCityFields')).toBeNull()
      expect(document.querySelector('.city-picker-group-label')).toBeNull()
      expect(document.querySelector('.city-picker-offset')).toBeNull()
      expect(document.querySelector('.city-picker-remove-btn')).toBeNull()
      expect(document.querySelectorAll('.city-picker-item').length).toBeGreaterThan(50)
    })

    it('marks already-added cities with a checkmark and skips them on keyboard nav', () => {
      picker = new CityPickerModal({
        onAdd: vi.fn(),
        getClocks: () => [city('nyc', 'New York', 'America/New_York')],
      })
      picker.open()

      const item = document.querySelector<HTMLButtonElement>('.city-picker-item[data-label="New York"]')!
      expect(item.disabled).toBe(true)
      expect(item.querySelector('.city-picker-check')).toBeNull()
      expect(item.querySelector('.city-picker-item-status i')?.classList.contains('ri-check-line')).toBe(true)
      expect(item.getAttribute('aria-label')).toContain('Added')

      const items = Array.from(document.querySelectorAll<HTMLButtonElement>('.city-picker-item:not(:disabled)'))
      items[0].focus()
      items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      expect(document.activeElement).toBe(items[1])
    })

    it('adds a city, clears the search, and closes the picker', () => {
      const onAdd = vi.fn()
      picker = new CityPickerModal({ onAdd })
      picker.open()

      const input = document.querySelector<HTMLInputElement>('#citySearchInput')!
      input.value = 'Tokyo'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      document.querySelector<HTMLButtonElement>('.city-picker-item')!.click()

      expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ label: 'Tokyo', timezone: 'Asia/Tokyo' }))
      expect(document.querySelector<HTMLElement>('.modal-overlay')!.style.display).toBe('none')
      expect(input.value).toBe('')
    })

    it('filters by name and country and shows an empty state', () => {
      picker = new CityPickerModal({ onAdd: vi.fn() })
      picker.open()

      const input = document.querySelector<HTMLInputElement>('#citySearchInput')!
      input.value = 'Japan'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      expect(document.querySelectorAll('.city-picker-item').length).toBeGreaterThan(0)

      input.value = 'nowhere-xyz'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      expect(document.querySelector('.city-picker-empty')?.textContent).toContain('No matching cities')
    })
  })

  describe('manage dialog', () => {
    const clocks = () => [
      city('nyc', 'New York', 'America/New_York'),
      city('tokyo', 'Tokyo', 'Asia/Tokyo'),
      city('paris', 'Paris', 'Europe/Paris'),
    ]

    it('renders the saved list with DST-aware offsets and disabled boundaries', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(2026, 6, 1, 12, 0, 0))
      manage = new WorldClockModal({
        getClocks: clocks,
        onReorder: vi.fn(),
        onDelete: vi.fn(),
        onRestore: vi.fn(),
        onAdd: vi.fn(),
      })
      manage.open()

      const items = document.querySelectorAll('.wc-manage-item')
      expect(items).toHaveLength(3)
      expect(items[0].querySelector('.wc-manage-offset')?.textContent).toBe('UTC-4')
      expect(items[1].querySelector('.wc-manage-offset')?.textContent).toBe('UTC+9')

      const ups = document.querySelectorAll<HTMLButtonElement>('.wc-manage-btn[data-action="up"]')
      const downs = document.querySelectorAll<HTMLButtonElement>('.wc-manage-btn[data-action="down"]')
      expect(ups[0].disabled).toBe(true)
      expect(ups[1].disabled).toBe(false)
      expect(downs[0].disabled).toBe(false)
      expect(downs[2].disabled).toBe(true)
      expect(ups[1].getAttribute('aria-label')).toContain('Tokyo')
      expect(document.querySelectorAll('.wc-manage-remove')).toHaveLength(3)
    })

    it('reorders via the modal controls and keeps focus on the moved city', () => {
      const live = clocks()
      const onReorder = vi.fn()
      manage = new WorldClockModal({
        getClocks: () => live,
        onReorder: (next) => {
          onReorder(next)
          live.splice(0, live.length, ...next)
        },
        onDelete: vi.fn(),
        onRestore: vi.fn(),
        onAdd: vi.fn(),
      })
      manage.open()

      document.querySelectorAll<HTMLButtonElement>('.wc-manage-btn[data-action="down"]')[0].click()

      expect(onReorder).toHaveBeenCalledTimes(1)
      const labels = Array.from(document.querySelectorAll('.wc-manage-label')).map(el => el.textContent)
      expect(labels).toEqual(['Tokyo', 'New York', 'Paris'])
      expect(document.activeElement?.getAttribute('aria-label')).toContain('New York')
    })

    it('deletes a clock and offers undo restore', async () => {
      const live = clocks()
      const onDelete = vi.fn()
      const onRestore = vi.fn()
      let undo: (() => void | Promise<void>) | null = null
      const captureUndo = (e: Event) => { undo = (e as CustomEvent).detail.undo }
      document.addEventListener('lancer:undo-toast', captureUndo)

      try {
        manage = new WorldClockModal({
          getClocks: () => live,
          onReorder: vi.fn(),
          onDelete,
          onRestore,
          onAdd: vi.fn(),
        })
        manage.open()

        document.querySelectorAll<HTMLButtonElement>('.wc-manage-remove')[0].click()

        expect(onDelete).toHaveBeenCalledWith('nyc')
        expect(undo).not.toBeNull()
        await undo!()
        expect(onRestore).toHaveBeenCalledWith(live[0], 0)
      } finally {
        document.removeEventListener('lancer:undo-toast', captureUndo)
      }
    })

    it('adds a validated custom timezone', () => {
      const onAdd = vi.fn()
      manage = new WorldClockModal({
        getClocks: () => [],
        onReorder: vi.fn(),
        onDelete: vi.fn(),
        onRestore: vi.fn(),
        onAdd,
      })
      manage.open()

      document.querySelector<HTMLButtonElement>('#wcCustomToggle')!.click()
      const fields = document.querySelector<HTMLElement>('#wcCustomFields')!
      expect(fields.hidden).toBe(false)

      const label = document.querySelector<HTMLInputElement>('#wcCustomLabel')!
      const timezone = document.querySelector<HTMLInputElement>('#wcCustomTimezone')!
      const error = document.querySelector<HTMLElement>('#wcCustomError')!
      const form = document.querySelector<HTMLFormElement>('#wcCustomForm')!
      const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

      label.value = 'Kathmandu'
      timezone.value = 'Not/AZone'
      submit()
      expect(error.textContent).toContain('Invalid IANA timezone')
      expect(onAdd).not.toHaveBeenCalled()

      timezone.value = 'Asia/Kathmandu'
      submit()
      expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ label: 'Kathmandu', timezone: 'Asia/Kathmandu' }))
      expect(fields.hidden).toBe(true)
    })
  })

  it('does not render inline drag or delete controls in the world clock widget', () => {
    const widget = new WorldClockWidget({
      clocks: [city('nyc', 'New York', 'America/New_York')],
      viewMode: 'grid',
      onManage: vi.fn(),
    })
    widget.mount(document.body)

    expect(document.querySelector('#wcManageBtn')).not.toBeNull()
    expect(document.querySelector('.world-clock-drag-handle')).toBeNull()
    expect(document.querySelector('.world-clock-delete')).toBeNull()
    expect(document.querySelector('.world-clock-item')).not.toBeNull()

    widget.destroy()
  })
})
