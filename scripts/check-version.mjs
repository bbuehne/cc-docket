// Fails when the three places a release's version is written disagree.
// Run before tagging: node scripts/check-version.mjs
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const manifest = JSON.parse(read('.claude-plugin/plugin.json')).version
const code = /VERSION = '([^']+)'/.exec(read('hooks/version.ts'))?.[1]
// An "Unreleased" heading may sit above the latest release: skip it.
const changelog = /^## (\d+\.\d+\.\d+)/m.exec(read('CHANGELOG.md'))?.[1]

const found = { 'plugin.json': manifest, 'hooks/version.ts': code, 'CHANGELOG.md': changelog }
const versions = new Set(Object.values(found))

if (versions.size !== 1 || versions.has(undefined)) {
  console.error('The version is not the same everywhere:')
  for (const [where, version] of Object.entries(found)) {
    console.error(`  ${where}: ${version ?? 'not found'}`)
  }
  process.exit(1)
}

console.log(`Version ${manifest} in plugin.json, hooks/version.ts and CHANGELOG.md.`)
