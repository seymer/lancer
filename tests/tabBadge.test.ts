import { afterEach, describe, expect, it, vi } from 'vitest'
import { badgeColor, isRealWebTab, updateTabBadge } from '../src/utils/tabBadge'

function install(urls: string[], fail = false) {
  const setText = vi.fn(async (_p: { text: string }) => {
    if (fail) throw new Error('badge unavailable')
  })
  const setColor = vi.fn(async (_p: { color: string }) => {})
  ;(globalThis as any).chrome = {
    tabs: { query: vi.fn(async () => urls.map((url, i) => ({ id: i, url }))) },
    action: { setBadgeText: setText, setBadgeBackgroundColor: setColor },
  }
  return { setText, setColor }
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as any).chrome
})

describe('tab badge', () => {
  it('counts only real web pages', () => {
    expect(isRealWebTab('https://example.com')).toBe(true)
    expect(isRealWebTab('file:///Users/me/page.html')).toBe(true)
    expect(isRealWebTab('chrome://extensions')).toBe(false)
    expect(isRealWebTab('chrome-extension://abc/index.html')).toBe(false)
    expect(isRealWebTab('about:blank')).toBe(false)
    expect(isRealWebTab(undefined)).toBe(false)
  })

  it('uses green / amber / red thresholds', () => {
    expect(badgeColor(1)).toBe('#3d7a4a')
    expect(badgeColor(10)).toBe('#3d7a4a')
    expect(badgeColor(11)).toBe('#b8892e')
    expect(badgeColor(20)).toBe('#b8892e')
    expect(badgeColor(21)).toBe('#b35a5a')
  })

  it('sets count text and colour', async () => {
    const { setText, setColor } = install([
      'https://a.com', 'https://b.com', 'chrome://newtab', 'chrome-extension://x/index.html',
    ])
    await updateTabBadge()
    expect(setText).toHaveBeenCalledWith({ text: '2' })
    expect(setColor).toHaveBeenCalledWith({ color: '#3d7a4a' })
  })

  it('clears the badge when there is nothing to count', async () => {
    const { setText, setColor } = install(['about:blank'])
    await updateTabBadge()
    expect(setText).toHaveBeenCalledWith({ text: '' })
    expect(setColor).not.toHaveBeenCalled()
  })

  it('caps the displayed count at 99+', async () => {
    const { setText } = install(Array.from({ length: 120 }, () => 'https://example.com'))
    await updateTabBadge()
    expect(setText).toHaveBeenCalledWith({ text: '99+' })
  })

  it('clears a stale badge when the update fails', async () => {
    const { setText } = install(['https://example.com'], true)
    await updateTabBadge()
    expect(setText).toHaveBeenCalledWith({ text: '' })
  })
})
