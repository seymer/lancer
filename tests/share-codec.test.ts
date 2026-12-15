import { describe, expect, it } from 'vitest'
import {
  decodeReadLaterShare,
  encodeReadLaterShare,
  formatReadableShare,
  parseReadLaterShare,
} from '../src/utils/readLaterShare'

const b64 = (text: string) => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

describe('read later share codec', () => {
  it('encodes and decodes share payloads correctly', () => {
    const original = {
      name: 'Tech Reading',
      items: [
        { url: 'https://example.com/article1', title: 'Article 1' },
        { url: 'https://github.com/trending', title: 'Trending' },
      ],
    }
    const code = encodeReadLaterShare(original)
    expect(code.startsWith('LRL1:')).toBe(true)

    const decoded = decodeReadLaterShare(code)
    expect(decoded).toEqual(original)
  })

  it('keeps local file links so a share code round-trips without data loss', () => {
    const items = [
      { url: 'file:///Users/me/notes/index.html', title: 'Local notes' },
      { url: 'https://example.com/', title: 'Example' },
    ]
    const decoded = decodeReadLaterShare(encodeReadLaterShare({ items }))
    expect(decoded?.items).toEqual(items)
  })

  it('rejects invalid or tampered share codes', () => {
    expect(decodeReadLaterShare('')).toBeNull()
    expect(decodeReadLaterShare('INVALID:xyz')).toBeNull()
    expect(decodeReadLaterShare('LRL1:not-base64!')).toBeNull()
    expect(decodeReadLaterShare('LRL1:' + btoa('{"v":2}'))).toBeNull()
  })

  it('still drops dangerous or non-openable schemes', () => {
    const dangerousPayload = {
      v: 1,
      i: [
        ['javascript:alert(1)', 'Malicious'],
        ['data:text/html,<script>alert(1)</script>', 'Data URL'],
        ['chrome://settings', 'Internal page'],
        ['file://server/share/doc.html', 'Network share'],
        ['https://safe.example.com', 'Safe link'],
      ],
    }
    const decoded = decodeReadLaterShare('LRL1:' + b64(JSON.stringify(dangerousPayload)))

    expect(decoded).not.toBeNull()
    expect(decoded?.items).toHaveLength(1)
    expect(decoded?.items[0].url).toBe('https://safe.example.com/')
  })
})

describe('read later import accepts both share formats', () => {
  it('parses the readable "title — URL" list we hand out', () => {
    const text = 'Docs — https://example.com/docs\nRepo — https://github.com/o/r'
    expect(parseReadLaterShare(text)).toEqual({
      items: [
        { url: 'https://example.com/docs', title: 'Docs' },
        { url: 'https://github.com/o/r', title: 'Repo' },
      ],
    })
  })

  it('splits on the last separator so dashes inside titles survive', () => {
    const parsed = parseReadLaterShare('2024 — 2025 review — https://example.com/a')
    expect(parsed?.items[0]).toEqual({ url: 'https://example.com/a', title: '2024 — 2025 review' })
  })

  it('accepts bare URLs, bullets and blank lines', () => {
    const text = '\n- https://a.example.com\n\n• https://b.example.com\n2. https://c.example.com\n'
    expect(parseReadLaterShare(text)?.items.map(item => item.url)).toEqual([
      'https://a.example.com/',
      'https://b.example.com/',
      'https://c.example.com/',
    ])
  })

  it('drops duplicates and ignores unparseable lines', () => {
    const text = 'https://a.example.com\nA again — https://a.example.com\nnot a link'
    const parsed = parseReadLaterShare(text)
    expect(parsed?.items).toHaveLength(1)
  })

  it('routes LRL1 codes to the codec and rejects empty input', () => {
    const code = encodeReadLaterShare({ items: [{ url: 'https://example.com', title: 'Ex' }] })
    expect(parseReadLaterShare(code)?.items).toHaveLength(1)
    expect(parseReadLaterShare('LRL1:broken!')).toBeNull()
    expect(parseReadLaterShare('   ')).toBeNull()
  })

  it('prints a bare URL instead of "url — url" for untitled links', () => {
    expect(formatReadableShare([{ url: 'https://example.com', title: '' }])).toBe('https://example.com')
    expect(formatReadableShare([{ url: 'https://example.com', title: 'https://example.com' }]))
      .toBe('https://example.com')
  })
})
