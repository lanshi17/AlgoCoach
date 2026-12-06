import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assetForRelease, compareVersions } from '../updates.mjs'

test('compares dotted release versions numerically', () => {
  assert.equal(compareVersions('0.2.7', '0.2.8') < 0, true)
  assert.equal(compareVersions('0.2.8', '0.2.8'), 0)
  assert.equal(compareVersions('0.2.10', '0.2.9') > 0, true)
  assert.equal(compareVersions('1.0.0', '0.2.99') > 0, true)
})

test('selects the platform-appropriate release asset', () => {
  const release = {
    assets: [
      { name: 'AlgoCoach-0.2.8-arm64.dmg' },
      { name: 'AlgoCoach-0.2.8-arm64.zip' },
      { name: 'AlgoCoach-0.2.8-x86_64.AppImage' },
      { name: 'AlgoCoach-0.2.8-amd64.deb' },
    ],
  }
  assert.equal(assetForRelease(release, 'darwin', 'arm64').name, 'AlgoCoach-0.2.8-arm64.dmg')
  assert.equal(assetForRelease(release, 'linux', 'x64').name, 'AlgoCoach-0.2.8-x86_64.AppImage')
  assert.equal(assetForRelease({ assets: [] }, 'darwin', 'arm64'), undefined)
})
