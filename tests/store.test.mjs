import test from 'node:test'
import assert from 'node:assert/strict'
import { registration } from '../.build/rules.js'
import { fromRegistrations } from '../.build/settings.js'
import * as store from '../.build/store.js'

// Node 22 lacks the Web Locks API available on extension pages.
if (!navigator.locks) Object.defineProperty(navigator, 'locks', { value: { request: (_, fn) => fn() } })

const a = registration('https://a.test/*', 'UTC')
const b = registration('https://b.test/*', 'Europe/Berlin')
const zones = ['UTC', 'Europe/Berlin']
const before = fromRegistrations([a])
const after = fromRegistrations([a, b])

// Stateful boundary for WebExtension APIs that are unavailable in Node.
function fixture() {
  const registered = new Map([[a.id, a]])
  const granted = new Set(a.matches)
  const data = {}
  const api = {
    storage: { local: { get: async () => structuredClone(data), set: async item => Object.assign(data, item) } },
    permissions: {
      request: async ({ origins }) => { origins.forEach(item => granted.add(item)); return true },
      remove: async ({ origins }) => { origins.forEach(item => granted.delete(item)); return true }
    },
    scripting: {
      getRegisteredContentScripts: async () => [...registered.values()],
      unregisterContentScripts: async ({ ids }) => ids.forEach(id => registered.delete(id)),
      registerContentScripts: async rules => rules.forEach(rule => registered.set(rule.id, rule)),
      updateContentScripts: async rules => rules.forEach(rule => registered.set(rule.id, rule))
    }
  }
  return { api, granted, registered }
}

test('migration, batch add, pause, reopen and resume keep the same rules', async () => {
  const { api, registered } = fixture()
  assert.deepEqual(await store.load(api, zones), before)
  await store.save(api, zones, before, after)
  assert.deepEqual([...registered.values()], [a, b])
  const paused = { ...after, enabled: false }
  await store.save(api, zones, after, paused)
  assert.equal(registered.size, 0)
  assert.deepEqual(await store.load(api, zones), paused)
  await store.save(api, zones, paused, after)
  assert.deepEqual([...registered.values()], [a, b])
})

test('declining optional host access leaves the previous configuration intact', async () => {
  const { api, registered } = fixture()
  api.permissions.request = async () => false
  await assert.rejects(store.save(api, zones, before, after), /declined/i)
  assert.deepEqual(await store.load(api, zones), before)
  assert.deepEqual([...registered.values()], [a])
})

test('a failed storage write restores edited scripts and revokes newly granted access', async () => {
  const { api, registered, granted } = fixture()
  api.storage.local.set = async () => { throw Error('disk full') }
  const changed = fromRegistrations([registration(a.matches[0], 'Europe/Berlin'), b])
  await assert.rejects(store.save(api, zones, before, changed), /disk full/)
  assert.deepEqual([...registered.values()], [a])
  assert.deepEqual([...granted], a.matches)
})

test('removing a rule releases its site without dropping another, stale tabs cannot overwrite it', async () => {
  const { api, registered, granted } = fixture()
  await store.save(api, zones, before, after)
  await assert.rejects(store.save(api, zones, before, { ...before, enabled: false }), /reload/i)
  await store.save(api, zones, after, before)
  assert.deepEqual([...registered.values()], [a])
  assert.deepEqual([...granted], a.matches)
})

test('a stale add releases its unused permission but keeps sites saved by another tab', async () => {
  const { api, granted } = fixture()
  await store.save(api, zones, before, after)
  const c = registration('https://c.test/*', 'UTC')
  await assert.rejects(store.save(api, zones, before, fromRegistrations([a, b, c])), /reload/i)
  assert.deepEqual([...granted], [...a.matches, ...b.matches])
})

test('paused rules only request access on activation and invalid batches never ask', async () => {
  const { api } = fixture()
  const requests = []
  api.permissions.request = async ({ origins }) => { requests.push(origins); return true }
  await assert.rejects(store.save(api, zones, before, fromRegistrations([a, b, b])), /duplicate/i)
  const paused = { ...after, enabled: false }
  await store.save(api, zones, before, paused)
  assert.deepEqual(requests, [])
  await store.save(api, zones, paused, after)
  assert.deepEqual(requests, [[...a.matches, ...b.matches]])
})
