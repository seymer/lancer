import { afterEach, describe, expect, it, vi } from 'vitest'
import { focusExistingTab, normalizeLinkForMatch, openLinkByMode } from '../src/utils/openLink'

type Tab = { id: number; url?: string; active?: boolean; windowId: number }

function install(tabs: Tab[], currentWindowId = 1) {
  const update = vi.fn(async (_id: number, _props: { active: boolean }) => ({}) as chrome.tabs.Tab)
  const updateWindow = vi.fn(async (_id: number, _props: { focused: boolean }) => ({}) as chrome.windows.Window)
  const create = vi.fn(async (_props: { url: string }) => ({}) as chrome.tabs.Tab)
  ;(globalThis as any).chrome = {
    tabs: {
      query: vi.fn(async () => tabs),
      update,
      create,
    },
    windows: {
      getCurrent: vi.fn(async () => ({ id: currentWindowId })),
      update: updateWindow,
    },
  }
  return { update, updateWindow, create }
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as any).chrome
})

describe('focus existing tab', () => {
  it('ignores URL fragments when matching', () => {
    expect(normalizeLinkForMatch('https://example.com/page#section'))
      .toBe('https://example.com/page')
  })

  it('activates a matching tab in the current window without switching windows', async () => {
    const { update, updateWindow } = install([
      { id: 1, url: 'https://example.com/a', windowId: 1 },
      { id: 2, url: 'https://example.com/b', active: true, windowId: 1 },
    ])
    expect(await focusExistingTab('https://example.com/a#top')).toBe(true)
    expect(update).toHaveBeenCalledWith(1, { active: true })
    expect(updateWindow).not.toHaveBeenCalled()
  })

  it('focuses the window when the match is in another window', async () => {
    const { update, updateWindow } = install([
      { id: 1, url: 'https://example.com/a', windowId: 9 },
    ])
    expect(await focusExistingTab('https://example.com/a')).toBe(true)
    expect(update).toHaveBeenCalledWith(1, { active: true })
    expect(updateWindow).toHaveBeenCalledWith(9, { focused: true })
  })

  it('returns false when nothing matches', async () => {
    const { update } = install([{ id: 1, url: 'https://example.com/a', windowId: 1 }])
    expect(await focusExistingTab('https://example.com/b')).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it('falls back to a new tab in focusTab mode when no match exists', async () => {
    const { create, update } = install([])
    expect(await openLinkByMode('https://example.com/new', 'focusTab')).toBe(true)
    expect(update).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledWith({ url: 'https://example.com/new' })
  })
})
