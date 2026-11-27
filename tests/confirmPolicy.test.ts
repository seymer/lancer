import { describe, expect, it } from 'vitest'
import { getConfirmPolicy, setConfirmPolicy, shouldConfirm } from '../src/utils/confirmPolicy'

describe('confirm policy', () => {
  it('defaults to essential', () => {
    setConfirmPolicy('essential')
    expect(getConfirmPolicy()).toBe('essential')
    expect(shouldConfirm(true)).toBe(true)
    expect(shouldConfirm(false)).toBe(false)
  })

  it('shows every dialog under all', () => {
    setConfirmPolicy('all')
    expect(shouldConfirm(false)).toBe(true)
    expect(shouldConfirm(true)).toBe(true)
  })

  it('shows nothing under none', () => {
    setConfirmPolicy('none')
    expect(shouldConfirm(true)).toBe(false)
    expect(shouldConfirm(false)).toBe(false)
  })
})
