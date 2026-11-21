import { describe, expect, it } from 'vitest'
import viteConfig from '../vite.config'

describe('development server CORS', () => {
  it('allows the unpacked extension origin but not arbitrary websites', () => {
    const cors = viteConfig.server?.cors
    expect(cors).toMatchObject({ origin: expect.any(RegExp) })
    if (!cors || typeof cors !== 'object' || !(cors.origin instanceof RegExp)) return

    expect(cors.origin.test('chrome-extension://abcdefghijklmnopabcdefghijklmnop')).toBe(true)
    expect(cors.origin.test('https://attacker.example')).toBe(false)
  })
})
