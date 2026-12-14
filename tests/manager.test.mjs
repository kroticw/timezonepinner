import test from 'node:test'
import assert from 'node:assert/strict'
import * as manager from '../.build/settings.js'
import { registration } from '../.build/rules.js'

const zones = ['UTC', 'Europe/Berlin', 'America/New_York']
const first = { pattern: 'https://example.org/*', zone: 'UTC', enabled: true, group: 'Work' }
const second = { ...first, pattern: 'https://shop.test/*', zone: 'America/New_York', enabled: false }
const sample = { version: 1, enabled: true, pausedGroups: [], rules: [first, second] }

test('a pasted list normalizes case, international names and wildcard scopes without granting HTTP by default', () => {
  const result = manager.parseSites('EXAMPLE.org\n\nhttps://Bücher.test/\n*.docs.test\nhttp://localhost:3000', false)
  assert.deepEqual(result, ['https://example.org/*', 'https://xn--bcher-kva.test/*', 'https://*.docs.test/*', 'http://localhost/*'])
  assert.deepEqual(manager.parseSites('example.org', true), ['https://*.example.org/*'])
})

test('malformed lines cannot broaden a request or retain credentials or paths', () => {
  for (const input of ['', '*', '*.com', '*://*/*', 'https://', 'file:///etc', 'abc?x=3', 'chrome://settings',
    'https://name@example.org', 'a..test', 'bad-.test', 'https://x.test/private', 'http:example.org', '127.1', 'a\\.com']) {
    assert.throws(() => manager.parseSites(input, false), /site|domain|line/i)
  }
  assert.throws(() => manager.parseSites('test.org\nbad name', false), /line 2/i)
})

test('duplicates and parent wildcards reject a batch before changing any existing rules', () => {
  const before = structuredClone(sample)
  for (const pattern of [first.pattern, 'https://*.example.org/*']) {
    assert.throws(() => manager.validate({ ...sample, rules: [...sample.rules, { ...first, pattern }] }, zones), /overlap|duplicate/i)
  }
  assert.deepEqual(sample, before)
})

test('a global or group pause preserves per-site state and does not change other groups', () => {
  const third = { ...first, pattern: 'http://example.org/*', group: '' }
  const state = { ...sample, rules: [...sample.rules, third] }
  assert.deepEqual(manager.activeRules({ ...state, enabled: false }), [])
  assert.deepEqual(manager.activeRules({ ...state, pausedGroups: ['Work'] }), [third])
  assert.deepEqual(manager.activeRules(state), [first, third])
  assert.ok(manager.matches(second, 'new york'))
  assert.ok(manager.matches(second, 'SHOP'))
  assert.ok(manager.matches(first, 'work'))
  assert.ok(!manager.matches(second, 'example.org'))
})

test('migration keeps the exact scope and selected zone of legacy registrations', () => {
  const legacy = registration('https://*.example.org/*', 'Europe/Berlin')
  const migrated = manager.fromRegistrations([legacy])
  assert.deepEqual(migrated, { ...sample, rules: [{ ...first, group: '', pattern: legacy.matches[0], zone: 'Europe/Berlin' }] })
})

test('JSON import round-trips disabled state and rejects unknown data and unbundled zones', () => {
  const paused = { ...sample, enabled: false, pausedGroups: ['Work'] }
  assert.deepEqual(manager.validate(JSON.parse(JSON.stringify(paused)), zones), paused)
  for (const invalid of [null, [], {}, { ...sample, version: 3 }, { ...sample, enabled: 'yes' },
    { ...sample, pausedGroups: ['Ghost'] }, { ...sample, other: 'data' },
    ...[{ zone: '../invalid' }, { zone: 'Asia/Tokyo' }, { pattern: '<all_urls>' }, { pattern: 'https://*/*' },
      { enabled: 1 }, { group: '\n' }, { group: {} }].map(change => ({ ...sample, rules: [{ ...first, ...change }] }))]) {
    assert.throws(() => manager.validate(invalid, zones))
  }
})

test('merge preserves current preferences, reports collisions, and leaves original data unchanged', () => {
  const incoming = { ...sample, enabled: false, rules: [{ ...second, pattern: 'https://new.test/*', group: 'Lab' }], pausedGroups: ['Lab'] }
  const combined = manager.merge(sample, incoming, zones)
  assert.equal(combined.enabled, true)
  assert.deepEqual(combined.pausedGroups, ['Lab'])
  assert.equal(combined.rules.length, 3)
  assert.equal(sample.rules.length, 2)
  assert.throws(() => manager.merge(sample, sample, zones), /duplicate|overlap/i)
})

test('moving or deleting the last member clears only the orphaned pause', () => {
  const other = { ...second, group: 'Lab' }
  const state = { ...sample, rules: [first, other], pausedGroups: ['Work', 'Lab'] }
  assert.deepEqual(manager.withRules(state, [other]).pausedGroups, ['Lab'])
  assert.deepEqual(manager.withRules(state, [{ ...first, group: '' }, other]).pausedGroups, ['Lab'])
  assert.deepEqual(state.pausedGroups, ['Work', 'Lab'])
})
