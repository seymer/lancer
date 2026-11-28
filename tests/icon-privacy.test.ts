import { describe, expect, it } from 'vitest'
import { getFaviconUrl, isIntranetHost } from '../src/utils/icon'

describe('intranet host detection', () => {
  it('covers localhost subdomains, localdomain and CGNAT ranges', () => {
    expect(isIntranetHost('localhost')).toBe(true)
    expect(isIntranetHost('foo.localhost')).toBe(true)
    expect(isIntranetHost('api.foo.localhost')).toBe(true)
    expect(isIntranetHost('box.localdomain')).toBe(true)
    expect(isIntranetHost('host.corp.localdomain')).toBe(true)
    expect(isIntranetHost('100.64.0.1')).toBe(true)
    expect(isIntranetHost('100.100.20.4')).toBe(true)
    expect(isIntranetHost('100.127.255.255')).toBe(true)
    expect(isIntranetHost('100.63.0.1')).toBe(false)
    expect(isIntranetHost('100.128.0.1')).toBe(false)
    expect(isIntranetHost('example.com')).toBe(false)
  })

  it('covers IPv6 loopback, mapped and local forms', () => {
    expect(isIntranetHost('::1')).toBe(true)
    expect(isIntranetHost('[::1]')).toBe(true)
    expect(isIntranetHost('0:0:0:0:0:0:0:1')).toBe(true)
    expect(isIntranetHost('::ffff:127.0.0.1')).toBe(true)
    expect(isIntranetHost('[::ffff:127.0.0.1]')).toBe(true)
    expect(isIntranetHost('::ffff:7f00:1')).toBe(true)
    expect(isIntranetHost('::')).toBe(true)
    expect(isIntranetHost('[fe80::1]')).toBe(true)
    expect(isIntranetHost('[fd00::1]')).toBe(true)
    expect(isIntranetHost('2606:4700:4700::1111')).toBe(false)
  })
})

describe('favicon URL privacy', () => {
  it('never forwards a raw domain override to a third-party service', () => {
    expect(getFaviconUrl('https://example.com', 'google_www', 'evil.com"><script>alert(1)</script>')).toBeNull()
    expect(getFaviconUrl('https://example.com', 'google_www', 'https://user:pass@evil.com')).toBeNull()
    expect(getFaviconUrl('https://example.com', 'google_www', 'javascript:alert(1)')).toBeNull()
    expect(getFaviconUrl('https://example.com', 'google_www', 'https://evil.com/path')).toBeNull()
  })

  it('uses only validated hostnames for remote lookups', () => {
    expect(getFaviconUrl('https://example.com', 'google_www')).toBe(
      'https://www.google.com/s2/favicons?domain=example.com&sz=64',
    )
    expect(getFaviconUrl('https://example.com', 'google_www', 'icons.example.net')).toBe(
      'https://www.google.com/s2/favicons?domain=icons.example.net&sz=64',
    )
  })

  it('keeps intranet and malformed URLs away from favicon services', () => {
    expect(getFaviconUrl('http://foo.localhost:3000', 'iconhorse')).toBeNull()
    expect(getFaviconUrl('http://100.64.1.2', 'favicon_im')).toBeNull()
    expect(getFaviconUrl('http://[::1]:8080', 'google_s2')).toBeNull()
    expect(getFaviconUrl('not a url', 'google_www')).toBeNull()
    expect(getFaviconUrl('javascript:alert(1)', 'google_www')).toBeNull()
  })
})
