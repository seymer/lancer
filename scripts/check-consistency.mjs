/**
 * Lightweight release guard: version numbers and locale keys must stay in sync.
 * Runs in CI so a forgotten version bump or untranslated key blocks the build.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const failures = []

const pkg = readJson('package.json')
const manifest = readJson('manifest.json')

if (pkg.version !== manifest.version) {
  failures.push(`version mismatch: package.json=${pkg.version}, manifest.json=${manifest.version}`)
}

const expectedVersion = process.env.EXPECTED_VERSION?.replace(/^v/, '')
if (expectedVersion && expectedVersion !== pkg.version) {
  failures.push(`tag mismatch: tag=${expectedVersion}, package.json=${pkg.version}`)
}

const localeDir = join(root, 'src', 'locales')
const localeFiles = readdirSync(localeDir).filter((name) => name.endsWith('.json')).sort()
const keySets = new Map()
for (const file of localeFiles) {
  const messages = readJson(`src/locales/${file}`)
  keySets.set(file, new Set(Object.keys(messages)))
}

const reference = keySets.get('zh-CN.json') ?? keySets.values().next().value
if (reference) {
  for (const [file, keys] of keySets) {
    const missing = [...reference].filter((key) => !keys.has(key))
    const extra = [...keys].filter((key) => !reference.has(key))
    if (missing.length > 0 || extra.length > 0) {
      failures.push(
        `${file}: ${missing.length} missing keys (${missing.slice(0, 5).join(', ')}), ` +
        `${extra.length} extra keys (${extra.slice(0, 5).join(', ')})`,
      )
    }
  }
}

if (failures.length > 0) {
  console.error('Consistency check failed:')
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log(`Consistency check passed: v${pkg.version}, ${localeFiles.length} locales with ${reference?.size ?? 0} keys each.`)
