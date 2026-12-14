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

for (const target of ['chrome', 'firefox']) {
  test(target + ' starts with no hosts or static page scripts and packages every selectable rule', () => {
    const dir = 'dist/' + target + '/'
    const json = name => JSON.parse(readFileSync(dir + name, 'utf8'))
    const manifest = json('manifest.json')
    assert.deepEqual(manifest.host_permissions ?? [], [])
    assert.deepEqual(manifest.content_scripts ?? [], [])
    assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting', 'storage'])
    assert.equal(manifest.options_ui.open_in_tab, true)
    assert.ok(readFileSync(dir + manifest.options_ui.page).length)
    for (const zone of json('zones.json')) {
      const rule = rules.registration('https://example.org/*', zone)
      assert.deepEqual(rule.matches, ['https://example.org/*'])
      assert.equal(rules.zoneOf(rule), zone)
      assert.ok(readFileSync(dir + rule.js[0]).length)
    }
  })
}
