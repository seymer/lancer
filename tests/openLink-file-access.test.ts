import { afterEach, describe, expect, it, vi } from 'vitest'
import { filterOpenableUrls, getOpenableUrl, openLinkByMode } from '../src/utils/openLink'

function install(fileAccessAllowed: boolean) {
  const create = vi.fn(async (_props: { url: string }) => ({ id: 1 }) as chrome.tabs.Tab)
  const update = vi.fn(async (_props: { url: string }) => ({ id: 1 }) as chrome.tabs.Tab)
  ;(globalThis as any).chrome = {
    tabs: { create, update },
    extension: { isAllowedFileSchemeAccess: (cb: (allowed: boolean) => void) => cb(fileAccessAllowed) },
  }
  return { create, update }
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as any).chrome
})

describe('centralized file-access checks', () => {
  it('blocks blocked file URLs in programmatic and bulk paths', async () => {
    const { create, update } = install(false)

    expect(await getOpenableUrl('file:///etc/passwd')).toBeNull()
    expect(await filterOpenableUrls(['https://example.com', 'file:///etc/passwd'])).toEqual(['https://example.com'])
    expect(await openLinkByMode('file:///etc/passwd', 'newTab')).toBe(false)
    expect(await openLinkByMode('file:///etc/passwd', 'currentTab')).toBe(false)

    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('allows file URLs when access is granted and leaves http(s) untouched', async () => {
    const { create } = install(true)

    expect(await openLinkByMode('file:///tmp/page.html', 'newTab')).toBe(true)
    expect(create).toHaveBeenCalledWith({ url: 'file:///tmp/page.html' })

    expect(await openLinkByMode('https://example.com', 'newTab')).toBe(true)
    expect(create).toHaveBeenLastCalledWith({ url: 'https://example.com' })
  })
})
