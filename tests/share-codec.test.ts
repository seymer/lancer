import { describe, expect, it } from 'vitest'
import { decodeReadLaterShare, encodeReadLaterShare } from '../src/utils/readLaterShare'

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

  it('rejects invalid or tampered share codes', () => {
    expect(decodeReadLaterShare('')).toBeNull()
    expect(decodeReadLaterShare('INVALID:xyz')).toBeNull()
    expect(decodeReadLaterShare('LRL1:not-base64!')).toBeNull()
    expect(decodeReadLaterShare('LRL1:' + btoa('{"v":2}'))).toBeNull()
  })

  it('filters out non-http(s) links like javascript: or file:', () => {
    // Manually build payload with dangerous URLs
    const dangerousPayload = {
      v: 1,
      i: [
        ['javascript:alert(1)', 'Malicious'],
        ['file:///etc/passwd', 'Local file'],
        ['https://safe.example.com', 'Safe link'],
      ],
    }
    const b64 = btoa(JSON.stringify(dangerousPayload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const decoded = decodeReadLaterShare('LRL1:' + b64)

    expect(decoded).not.toBeNull()
    expect(decoded?.items).toHaveLength(1)
    expect(decoded?.items[0].url).toBe('https://safe.example.com/')
  })
})
