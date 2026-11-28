import { afterEach, describe, expect, it, vi } from 'vitest'
import { CountdownModal } from '../src/components/CountdownModal'

describe('CountdownModal validation', () => {
  let modal: CountdownModal | null = null

  afterEach(() => {
    modal?.destroy()
    modal = null
    document.body.innerHTML = ''
  })

  it('rejects a date that the storage normalizer would silently drop', () => {
    const onSave = vi.fn()
    modal = new CountdownModal({ onSave })
    modal.open()

    document.querySelector<HTMLInputElement>('#cdNameInput')!.value = 'Launch'
    const dateInput = document.querySelector<HTMLInputElement>('#cdDateInput')!
    dateInput.value = '2026-13-99'
    document.querySelector('#cdModalSave')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(onSave).not.toHaveBeenCalled()
    expect(dateInput.getAttribute('aria-invalid')).toBe('true')
    expect(document.querySelector('#cdDateHint')!.textContent).toContain('countdownDateInvalid')
  })

  it('clears the error when the date is corrected and saves normalized values', () => {
    const onSave = vi.fn()
    modal = new CountdownModal({ onSave })
    modal.open()

    document.querySelector<HTMLInputElement>('#cdNameInput')!.value = '  Launch  '
    const dateInput = document.querySelector<HTMLInputElement>('#cdDateInput')!
    dateInput.value = '2026-13-99'
    document.querySelector('#cdModalSave')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    dateInput.value = '2026-11-28'
    dateInput.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#cdModalSave')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(dateInput.getAttribute('aria-invalid')).toBeNull()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Launch', date: '2026-11-28' }))
  })

  it('round-trips the yearly flag through the edit dialog', () => {
    const onSave = vi.fn()
    modal = new CountdownModal({ onSave })
    modal.open({ id: 'birthday', name: 'Birthday', date: '2020-05-01', recurring: 'yearly' })
    expect(document.querySelector<HTMLInputElement>('#cdRecurring')!.checked).toBe(true)
    document.querySelector('#cdModalSave')!.click()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'birthday', recurring: 'yearly' }))

    onSave.mockClear()
    modal.open()
    expect(document.querySelector<HTMLInputElement>('#cdRecurring')!.checked).toBe(false)
    document.querySelector<HTMLInputElement>('#cdNameInput')!.value = 'Trip'
    document.querySelector<HTMLInputElement>('#cdDateInput')!.value = '2026-12-01'
    document.querySelector('#cdModalSave')!.click()
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('recurring')
  })

  it('removes its overlay and key listener on destroy', () => {
    modal = new CountdownModal({ onSave: vi.fn() })
    modal.open()
    modal.destroy()

    expect(document.querySelector('.countdown-modal-box')).toBeNull()
    expect(document.querySelector('.modal-overlay')).toBeNull()
  })
})
