import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registration } from '../.build/rules.js'
import * as rules from '../.build/rules.js'

const site = (pattern, zone) => ({ pattern, zone, group: '', enabled: true })
const pattern = 'https://example.org/*'

test('a rule can be edited in place, but a broader rule conflicts', () => {
  const saved = [site(pattern, 'UTC')]
  assert.equal(rules.conflict(pattern, saved), null)
  assert.equal(rules.conflict('https://*.example.org/*', saved), pattern)
  assert.equal(rules.conflict('http://*.example.org/*', saved), null)
})

test('an active subdomain shows the parent rule, not a second default', () => {
  const wildcard = site('https://*.example.org/*', 'Pacific/Auckland')
  const saved = [site('https://other.example/*', 'UTC'), wildcard]
  assert.equal(rules.currentRule('https://www.example.org/page', saved), wildcard)
  assert.equal(rules.currentRule('https://example.org', saved), wildcard)
  assert.equal(rules.currentRule('https://elsewhere.test', saved), null)
})

test('zone paths cannot escape the formatter directory', () => {
  assert.throws(() => registration(pattern, '../popup'))
})
