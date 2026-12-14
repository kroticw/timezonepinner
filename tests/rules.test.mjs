import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import * as rules from '../.build/rules.js'

test('drops path, query and port without broadening the hostname', () => {
  assert.equal(rules.sitePattern('https://Example.org:8443/path?q=1', false), 'https://example.org/*')
  assert.equal(rules.sitePattern('https://Example.org', true), 'https://*.example.org/*')
  assert.equal(rules.sitePattern('http://localhost:8101', false), 'http://localhost/*')
})

test('rejects privileged URLs, glob hosts, and invalid wildcard scopes', () => {
  for (const url of ['about:config', 'chrome://settings', 'file:///tmp/test', 'https://*.example.org/']) {
    assert.equal(rules.sitePattern(url, false), null)
  }
  assert.equal(rules.sitePattern('https://127.0.0.1/', true), null)
  assert.equal(rules.sitePattern('https://localhost/', true), null)
})

test('conflicts use host boundaries and scheme, including the root domain', () => {
  const pattern = 'https://*.example.org/*'
  for (const host of ['example.org', 'a.example.org', '*.lab.example.org']) {
    assert.equal(rules.overlap(pattern, 'https://' + host + '/*'), true)
  }
  assert.equal(rules.overlap(pattern, 'https://notexample.org/*'), false)
  assert.equal(rules.overlap(pattern, 'http://a.example.org/*'), false)
  assert.equal(rules.overlap('https://example.org/*', 'https://a.example.org/*'), false)
})

for (const target of ['chrome', 'firefox', 'safari']) {
  test(target + ' starts with no hosts or static page scripts and packages every selectable rule', () => {
    const dir = 'dist/' + target + '/'
    const json = name => JSON.parse(readFileSync(dir + name, 'utf8'))
    const manifest = json('manifest.json')
    assert.deepEqual(manifest.host_permissions ?? [], [])
    assert.deepEqual(manifest.content_scripts ?? [], [])
    assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting', 'storage'])
    assert.equal(manifest.options_ui.open_in_tab, target === 'safari' ? undefined : true)
    assert.equal(manifest.version, JSON.parse(readFileSync('package.json', 'utf8')).version)
    assert.deepEqual(manifest.optional_host_permissions, ['https://*/*', 'http://*/*'])
    assert.ok(readFileSync(dir + manifest.action.default_popup).length)
    assert.ok(readFileSync(dir + manifest.options_ui.page).length)
    for (const zone of json('zones.json')) {
      const rule = rules.registration('https://example.org/*', zone)
      assert.deepEqual(rule.matches, ['https://example.org/*'])
      assert.equal(rules.zoneOf(rule), zone)
      assert.ok(readFileSync(dir + rule.js[0]).length)
    }
  })
}

test('Safari packages a native icon and shares the tested rule manager and formatters', () => {
  const dir = 'dist/safari/'
  const manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'))
  assert.equal(manifest.minimum_chrome_version, undefined)
  assert.equal(manifest.browser_specific_settings, undefined)
  const icon = readFileSync(dir + manifest.icons[1024])
  assert.equal(icon.readUInt32BE(16), 1024)
  assert.equal(icon.readUInt32BE(20), 1024)
  assert.equal(icon[25], 2, 'The iOS app icon must be opaque RGB')
  assert.ok(readFileSync(dir + manifest.action.default_icon).length)
  for (const file of ['popup.js', 'options.js', 'store.js', 'rules.js', 'settings.js', 'zones.json', 'zones/UTC.js']) {
    assert.deepEqual(readFileSync(dir + file), readFileSync('dist/chrome/' + file))
  }
})
