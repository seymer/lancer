import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { initLocale } from '../src/i18n'
import { getQuickLinks, getCalendarNotes } from '../src/store/storage'
import { safeIconName } from '../src/validation'
import { WorldClockWidget } from '../src/components/WorldClockWidget'
import { renderQuickLinks } from '../src/components/QuickLinks'

const PAYLOAD = 'x"><img src=x id=pwn>'

describe('stored/imported data cannot inject markup', () => {
  beforeEach(async () => {
    localStorage.clear()
    document.body.innerHTML = ''
    await initLocale('en')
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('safeIconName rejects non-icon strings', () => {
    expect(safeIconName('github-fill')).toBe('github-fill')
    expect(safeIconName('ri-mail-line')).toBe('ri-mail-line')
    expect(safeIconName(PAYLOAD)).toBe('link-line')
    expect(safeIconName(42)).toBe('link-line')
  })

  it('normalizes malicious quick-link icons on load', async () => {
    localStorage.setItem('lancer_quick_links', JSON.stringify([
      { id: 'q1', name: 'A', url: 'https://a.example', icon: PAYLOAD, favorite: true },
    ]))
    const links = await getQuickLinks()
    expect(links[0].icon).toBe('link-line')
  })

  it('drops calendar notes with malformed dates on load', async () => {
    localStorage.setItem('lancer_calendar_notes', JSON.stringify([
      { id: 'c1', date: PAYLOAD, text: 'bad', createdAt: 1 },
      { id: 'c2', date: '2026-12-01', text: 'good', createdAt: 2 },
    ]))
    const notes = await getCalendarNotes()
    expect(notes.map(n => n.id)).toEqual(['c2'])
  })

  it('renders quick links without injected elements', async () => {
    localStorage.setItem('lancer_quick_links', JSON.stringify([
      { id: 'q1', name: PAYLOAD, url: 'https://a.example', icon: PAYLOAD, favorite: true },
    ]))
    const container = document.createElement('div')
    document.body.appendChild(container)
    await renderQuickLinks(container)
    expect(document.getElementById('pwn')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })

  it('escapes world clock ids when rendering', () => {
    const widget = new WorldClockWidget({
      clocks: [{ id: PAYLOAD, label: 'Tokyo', timezone: 'Asia/Tokyo' }],
      onDelete: () => {},
    } as never)
    widget.mount(document.body)
    expect(document.getElementById('pwn')).toBeNull()
    expect(document.querySelector('img')).toBeNull()
    widget.destroy()
  })
})
