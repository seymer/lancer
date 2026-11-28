import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings, NavGroup, NoteItem } from '../src/types'
import { createGroupBlock, destroyGroupSortables } from '../src/components/GroupBlock'
import { NoteWidget } from '../src/components/NoteWidget'
import { getWorkspaces, loadData, loadNotes, loadWorkspaceData } from '../src/store/storage'
import { initLocale } from '../src/i18n'
import { AddCardModal } from '../src/components/AddCardModal'
import { CountdownModal } from '../src/components/CountdownModal'
import { GroupModal } from '../src/components/GroupModal'
import { isIntranetHost } from '../src/utils/icon'

describe('keyboard-accessible widget controls', () => {
  let noteWidget: NoteWidget | null = null

  beforeEach(async () => {
    localStorage.clear()
    await initLocale('en')
  })
  afterEach(() => {
    noteWidget?.destroy()
    noteWidget = null
    destroyGroupSortables()
    document.body.innerHTML = ''
  })

  it('renders note completion as a labeled, stateful native button', async () => {
    const note: NoteItem = { id: 'n1', text: 'Pay rent', done: false, createdAt: 1 }
    noteWidget = new NoteWidget([note])
    noteWidget.mount(document.body)

    const checkbox = document.querySelector<HTMLButtonElement>('.note-checkbox')
    expect(checkbox?.tagName).toBe('BUTTON')
    expect(checkbox?.getAttribute('aria-pressed')).toBe('false')
    expect(checkbox?.getAttribute('aria-label')).toContain('Pay rent')

    checkbox?.click()
    const toggled = document.querySelector<HTMLButtonElement>('.note-checkbox')
    expect(toggled?.getAttribute('aria-pressed')).toBe('true')
    await vi.waitFor(() => {
      expect(JSON.parse(localStorage.getItem('lancer_notes') ?? '[]')[0].done).toBe(true)
    })
  })

  it('gives note deletion a native button and an accessible name', () => {
    noteWidget = new NoteWidget([{ id: 'n1', text: 'Pay rent', done: false, createdAt: 1 }])
    noteWidget.mount(document.body)

    const deleteButton = document.querySelector<HTMLButtonElement>('.note-del')
    expect(deleteButton?.tagName).toBe('BUTTON')
    expect(deleteButton?.getAttribute('aria-label')).toContain('Pay rent')
  })

  it('exposes group collapse as a labeled button with expanded state', () => {
    const group: NavGroup = { id: 'g1', name: 'Work', collapsed: false, order: 0, items: [] }
    const onToggleCollapse = vi.fn()
    const block = createGroupBlock(group, {} as AppSettings, {
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      onAddCard: vi.fn(),
      onToggleCollapse,
    })

    const button = block.querySelector<HTMLButtonElement>('.group-collapse-btn')
    expect(button?.tagName).toBe('BUTTON')
    expect(button?.getAttribute('aria-expanded')).toBe('true')
    expect(button?.getAttribute('aria-label')).toContain('Work')
    button?.click()
    expect(onToggleCollapse).toHaveBeenCalledWith('g1')
  })
})

describe('stored data validation', () => {
  beforeEach(() => localStorage.clear())

  it('ignores non-array and malformed note records', async () => {
    localStorage.setItem('lancer_notes', JSON.stringify({ text: 'not an array' }))
    expect(await loadNotes()).toEqual([])

    localStorage.setItem('lancer_notes', JSON.stringify([
      { id: 'good', text: 'Keep', done: false, createdAt: 1 },
      { id: 'bad', text: 42, done: false, createdAt: 1 },
    ]))
    expect(await loadNotes()).toEqual([{ id: 'good', text: 'Keep', done: false, createdAt: 1 }])
  })

  it('falls back to empty workspace collections when stored shapes are invalid', async () => {
    localStorage.setItem('lancer_workspaces', JSON.stringify({ name: 'not a list' }))
    localStorage.setItem('lancer_workspace_data_g1', JSON.stringify({ groups: 'invalid' }))
    expect(await getWorkspaces()).toEqual([])
    expect(await loadWorkspaceData('g1')).toEqual({ groups: [] })
  })

  it('rejects invalid group collections when loading app data', async () => {
    localStorage.setItem('lancer_data', JSON.stringify({ version: '1.0.8', groups: null, settings: {} }))
    expect((await loadData()).groups).toEqual([])
    localStorage.setItem('lancer_data', JSON.stringify({ version: '1.0.8', groups: 'invalid', settings: {} }))
    expect((await loadData()).groups).toEqual([])
  })
})

describe('external favicon privacy', () => {
  const requestedUrls: string[] = []

  class TrackingImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    style = { width: '', height: '', objectFit: '' }
    set src(value: string) {
      if (value) requestedUrls.push(value)
    }
  }

  beforeEach(async () => {
    requestedUrls.length = 0
    document.body.innerHTML = ''
    await initLocale('en')
    vi.useFakeTimers()
    vi.stubGlobal('Image', TrackingImage)
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('does not send a hostname to a favicon service by default', () => {
    new AddCardModal(() => ({ iconStyle: 'line' } as AppSettings))
    const url = document.querySelector<HTMLInputElement>('#cardUrlInput')!
    url.value = 'https://example.com'
    url.dispatchEvent(new Event('input', { bubbles: true }))
    expect(requestedUrls).toEqual([])
  })

  it('fetches the favicon only after the explicit remote option is enabled', () => {
    new AddCardModal(() => ({ iconStyle: 'line' } as AppSettings))
    const url = document.querySelector<HTMLInputElement>('#cardUrlInput')!
    url.value = 'https://example.com'
    url.dispatchEvent(new Event('input', { bubbles: true }))
    const remoteOption = document.querySelector<HTMLInputElement>('#remoteFaviconToggle')
    expect(remoteOption).not.toBeNull()
    remoteOption!.checked = true
    remoteOption!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(requestedUrls.some(request => request.includes('example.com'))).toBe(true)
  })

  it('detects loopback and private intranet hosts', () => {
    expect(isIntranetHost('localhost')).toBe(true)
    expect(isIntranetHost('127.0.0.1')).toBe(true)
    expect(isIntranetHost('127.0.0.2')).toBe(true)
    expect(isIntranetHost('::1')).toBe(true)
    expect(isIntranetHost('0.0.0.0')).toBe(true)
    expect(isIntranetHost('192.168.1.1')).toBe(true)
    expect(isIntranetHost('10.0.0.5')).toBe(true)
    expect(isIntranetHost('172.20.0.1')).toBe(true)
    expect(isIntranetHost('my-nas.lan')).toBe(true)
    expect(isIntranetHost('service.local')).toBe(true)
    expect(isIntranetHost('corp.internal')).toBe(true)
    expect(isIntranetHost('google.com')).toBe(false)
    expect(isIntranetHost('github.com')).toBe(false)
  })
})

describe('modal dialog keyboard accessibility', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    await initLocale('en')
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('closes CountdownModal on Escape key and restores focus', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    const modal = new CountdownModal({ onSave: vi.fn() })
    modal.open()
    const overlay = document.querySelector('.modal-overlay')
    expect(overlay?.classList.contains('visible')).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(overlay?.classList.contains('visible')).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it('closes GroupModal on Escape key and restores focus', async () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()

    const modal = new GroupModal()
    const promise = modal.open('add')
    const overlay = document.querySelector('.group-modal-overlay')
    expect(overlay?.classList.contains('visible')).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    const result = await promise
    expect(result).toBeNull()
    expect(overlay?.classList.contains('visible')).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })
})
