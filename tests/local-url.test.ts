import { describe, expect, it } from 'vitest'
import { isLocalOrPrivateUrl } from '../src/utils/localUrl'

describe('local and private URL detection', () => {
  it('flags local files, loopback and private ranges', () => {
    const local = [
      'file:///Users/mu/notes/index.html',
      'file:///C:/Users/mu/Desktop/a.html',
      'http://localhost:3000/',
      'https://localhost',
      'http://app.localhost:5173/',
      'http://127.0.0.1:8080/',
      'http://127.1.2.3/',
      'http://0.0.0.0:3000/',
      'http://[::1]:3000/',
      'http://192.168.1.10/',
      'http://10.0.0.5/',
      'http://172.16.4.2/',
      'http://172.31.255.1/',
      'http://169.254.10.1/',
      'http://100.64.0.1/',
      'http://100.127.255.254/',
      'http://[fc00::1]/',
      'http://[fd12:3456::1]/',
      'http://[fe80::1]/',
      'http://[febf:ffff::1]/',
      'http://nas.local/',
      'http://printer.local/',
      'http://localhost./',
      'http://nas.local./',
    ]
    for (const url of local) expect(isLocalOrPrivateUrl(url), url).toBe(true)
  })

  it('leaves public addresses alone', () => {
    const publicUrls = [
      'https://example.com',
      'https://topinspo.design/vocabulary',
      'http://172.32.0.1/', // just outside the private 172.16/12 block
      'http://8.8.8.8/',
      'http://100.63.255.255/', // just below the 100.64/10 CGNAT block
      'http://100.128.0.1/', // just above it
      'http://[2001:db8::1]/',
      'http://fc.example.com/', // a real domain that starts with an IPv6 prefix
      'http://localhost.example.com/', // a real domain that starts with localhost
      'http://192.169.0.1/',
      'mailto:someone@example.com',
      'chrome://settings',
      'not a url',
      '',
    ]
    for (const url of publicUrls) expect(isLocalOrPrivateUrl(url), url).toBe(false)
  })
})
